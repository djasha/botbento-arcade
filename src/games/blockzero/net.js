import { isBattle, defaultCount, readRotation, rotationPacket } from "./rules.js";
import * as wire from "../../../worker/fps-protocol.js";
import { FINAL, MAX_ATTEMPTS, createLineMonitor, createPulse, createRtt, giveUp, onWake, retryDelay } from "./netlink.js";
import { FpsRoom, maps, weapons, movePlayer, hitDistance, wallDistance, coverBox } from "../../../worker/fps-room.js";

const DT=1000/wire.TICK_RATE, INTERPOLATION=80, HISTORY=16, PENDING=128;
const MAX_SPEED=42/1000, DISTANT_INTERVAL=6*DT; // metres per ms and ms
const noop=()=>{};
const clock=()=>performance.now();
const localRooms=new Map();
const tokenPattern=/^[a-zA-Z0-9_-]{1,64}$/;
export function privateRoomCode() { return crypto.randomUUID().replaceAll("-",""); }
export function fpsInvite(room,watch=false) {
  if (!tokenPattern.test(room)) throw new TypeError("Invalid room key");
  return (watch?"#watch=":"#fps=")+room;
}
export function fpsDestination(hash="",room="quick",spectate=false) {
  const fragment=new URLSearchParams(hash.slice(1));
  const watch=fragment.get("watch"), play=fragment.get("fps");
  const key=watch||play||room;
  if (!tokenPattern.test(key)) throw new TypeError("Invalid room key");
  return {room:key,spectate:!!watch||spectate};
}
function endpoint(url,path,websocket) {
  const target=new URL(url);
  target.pathname=path; target.search=target.hash="";
  if (!["http:","https:","ws:","wss:"].includes(target.protocol)) throw new TypeError("Invalid FPS URL");
  const secure=["https:","wss:"].includes(target.protocol);
  target.protocol=websocket?(secure?"wss:":"ws:"):(secure?"https:":"http:");
  return target.href;
}

// The local bridge goes through the same packet handlers as a live connection.
// Multiple clients in one tab can share a room. Stop its clock on last close.
function localSocket(path,options) {
  let entry=localRooms.get(path);
  if (!entry) {
    const room=new FpsRoom(options);
    entry={room,timer:setInterval(()=>room.tick(),DT)};
    localRooms.set(path,entry);
  }
  const {room}=entry;
  let closed=false;
  function close(code=1000,reason="") {
    if (closed) return;
    closed=true;
    room.disconnect(peer,1000,"",code===1000 && reason==="Leave match");
    if (!room.clients.size) {
      clearInterval(entry.timer);
      localRooms.delete(path);
    }
    queueMicrotask(()=>socket.onclose?.({code,reason}));
  }
  const socket={close,send:data=>{ if (!closed) room.receive(peer,data); }};
  const peer={close,send:data=>{
    // send() consumes a reusable server view synchronously, just like WebSocket.
    const copy=data instanceof ArrayBuffer?data.slice(0):data.slice().buffer;
    queueMicrotask(()=>socket.onmessage?.({data:copy}));
  }};
  room.connect(peer);
  queueMicrotask(()=>{ if (!closed) socket.onopen?.(); });
  return socket;
}

// Each entity has its own history because distant entities arrive at 5 Hz.
// The returned array and objects are borrowed until the next sample().
export function createRemoteBuffer(collision) {
  const tracks=new Map(), result=[];
  const lagAt=(track,time)=>track.delay-Math.max(0,time-track.nearSince)*.3;
  let frame=0;
  function push(snapshot,ms,self) {
    frame++;
    for (const p of snapshot.combatants) {
      if (p.id===self) continue;
      let track=tracks.get(p.id);
      if (!track) {
        track={samples:Array.from({length:HISTORY},()=>({})),count:0,output:{},frame,delay:0,nearSince:Infinity};
        tracks.set(p.id,track);
      }
      const prev=track.samples[(track.count-1)&(HISTORY-1)];
      if (track.count) {
        const dt=ms-prev.ms, reach=Math.max(6,Math.min(28,dt*MAX_SPEED));
        if (prev.deaths!==p.deaths || (prev.flags^p.flags)&3 ||
            (prev.x-p.x)**2+(prev.z-p.z)**2>reach*reach) {
          track.count=track.delay=0;
        } else if (frame>track.frame+1) {
          // Intermediate snapshots without this actor mean interest culling.
          // Buffer a full distant interval, then ease back to the near clock.
          track.delay=Math.min(DISTANT_INTERVAL,Math.max(dt,lagAt(track,ms)));
          track.nearSince=Infinity;
        } else if (track.nearSince===Infinity) track.nearSince=ms;
      }
      track.frame=frame;
      const slot=track.samples[track.count++&(HISTORY-1)];
      Object.assign(slot,p); slot.ms=ms;
    }
  }
  function sample(time,delay=INTERPOLATION) {
    let size=0;
    for (const track of tracks.values()) {
      const {samples,count,output}=track;
      let b=samples[(count-1)&(HISTORY-1)], a=b;
      // Once a partial frame omits a near actor, stop at its last position
      // instead of coasting forward and reversing on the next full frame.
      const target=time-Math.max(delay,lagAt(track,time)), held=track.frame<frame && target>b.ms;
      const at=held?b.ms:target;
      for (let i=count-2;i>=Math.max(count-HISTORY,0);i--) {
        a=samples[i&(HISTORY-1)];
        if (a.ms<=at) break;
        b=a;
      }
      const duration=b.ms-a.ms, dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z;
      // Integrate a quadratic falloff in velocity from 30 to 65 ms. Both
      // position and speed are continuous at the ends of the coast.
      const late=at-b.ms, fade=Math.max(0,Math.min(1,(65-late)/35));
      let extra=late<=30?late:30+35*(1-fade**3)/3;
      const squared=dx*dx+dy*dy+dz*dz, moving=!held && duration>0 && squared>0 && squared<=(duration*MAX_SPEED)**2;
      let rate=moving ? 1000/duration*fade*fade : 0;
      if (extra>0 && !moving) extra=0;
      if (extra>0 && collision) {
        const distance=Math.sqrt(squared), limit=distance*extra/duration+.32;
        const wall=wallDistance(collision,b.x,b.y+.8,b.z,dx/distance,dy/distance,dz/distance,limit);
        if (wall<limit) { extra=Math.max(0,wall-.32)*duration/distance; rate=0; }
      }
      const t=duration>0?Math.max(0,extra+duration)/duration:1;
      Object.assign(output,t<1?a:b);
      output.x=a.x+dx*t; output.y=a.y+dy*t; output.z=a.z+dz*t;
      output.vx=dx*rate; output.vy=dy*rate; output.vz=dz*rate;
      output.reset=count===1;
      const turn=b.yaw-a.yaw;
      output.yaw=a.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t;
      output.pitch=a.pitch+(b.pitch-a.pitch)*t;
      result[size++]=output;
    }
    result.length=size;
    return result;
  }
  return {push,sample,clear:()=>tracks.clear(),remove:id=>tracks.delete(id)};
}

export function createPredictor(map, interpolateView=false) {
  const pending=Array.from({length:PENDING},()=>({})), replay={};
  let start=0,end=0,ack=0;
  const motion=["vx","vy","vz","grounded","previousButtons","slide","slideCooldown","grace","buffer","crouch"];
  function remember(item,state) {
    for (const key of motion) item[key]=state[key];
  }
  function predict(state,input,step=true) {
    const item=pending[end++&(PENDING-1)];
    item.seq=input.seq; item.moveX=input.moveX; item.moveZ=input.moveZ;
    item.weaponSlot=input.weaponSlot; item.buttons=input.buttons; item.step=step;
    if (end-start>PENDING) start++;
    if (state) {
      if (step) movePlayer(state,item,map);
      remember(item,state);
    }
  }
  function reconcile(local,ackSeq,server) {
    if (ackSeq<ack) return local;
    ack=ackSeq;
    while (start<end && pending[start&(PENDING-1)].seq<=ackSeq) start++;
    replay.x=server.x; replay.y=server.y; replay.z=server.z;
    // Replay from the acknowledged jump/slide state, not the end of the queue.
    const base=start?pending[(start-1)&(PENDING-1)]:local;
    remember(replay,base);
    replay.vy=server.vy??base.vy??0;
    replay.grounded=server.grounded??(server.y===0 || base.grounded);
    replay.stim=local.stim=!!(server.flags&wire.FLAGS.stim);
    replay.crouch=!!(server.flags&wire.FLAGS.crouch);
    replay.slide=server.slide ?? (server.flags&wire.FLAGS.slide ? base.slide||1 : 0);
    for (let i=start;i<end;i++) {
      const cmd=pending[i&(PENDING-1)];
      if (cmd.step) movePlayer(replay,cmd,map);
      remember(cmd,replay);
    }
    remember(local,replay);
    const dx=replay.x-local.x, dy=replay.y-local.y, dz=replay.z-local.z;
    // The directory view interpolates separately. Never feed a blended
    // position back into its next physics tick (it can be inside a wall).
    const weight=interpolateView || dx*dx+dy*dy+dz*dz>2.25?1:.28;
    local.x+=dx*weight; local.y+=dy*weight; local.z+=dz*weight;
    return local;
  }
  return {predict,reconcile,reset(){start=end=ack=0;},get pending(){return end-start;}};
}

export function createFpsNetClient({
  url,ticket,access,voiceMode,map="testsite",mode="tdm",room="quick",playerName="Operator",spectate=false,team=0,
  operatorId=0,primary=0,secondary=4,attachments=0,secondaryAttachments=0,hash=globalThis.location?.hash||"",
  onChat=noop,onVoiceState=noop,onVoiceSignal=noop,
  onWelcome=noop,onSnapshot=noop,onEvent=noop,onStatus=noop,onConnection=noop,onPredictedHit=noop,random=Math.random,
  WebSocketImpl=globalThis.WebSocket,now=clock,targetPlayers,maxPlayers,rules,squadSize=rules?.squadSize,manualTicks=false
}={}) {
  ({room,spectate}=fpsDestination(hash,room,spectate));
  if (!Object.hasOwn(maps,map) || !wire.FPS_MODES.includes(mode))
    throw new TypeError("Invalid map or mode");
  let path="/v1/fps/"+map+"/"+mode+"/"+room, rotation=null;
  if (!wire.validOperator(operatorId)) throw new TypeError("Invalid operator");
  const collision={...maps[map],boxes:maps[map].boxes.slice()}, covers=[];
  const remotes=createRemoteBuffer(collision), prediction=createPredictor(collision,manualTicks);
  const input={seq:0,clientTick:0,moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,weaponSlot:primary};
  const inputView=new DataView(new ArrayBuffer(wire.INPUT_BYTES)), shotView=new DataView(new ArrayBuffer(wire.SHOT_BYTES));
  const status={state:"connecting",connection:"connecting",rttMs:0,received:0,dropped:0,dropRate:0,retries:0,attempt:0,maxAttempts:MAX_ATTEMPTS,nextRetryMs:0};
  const line=createLineMonitor({tickMs:DT,status});
  const rtt=createRtt(now,status);
  let socket,retryTimer=0,inputTimer,pulse=null,since=0,stopped=false,ready=false;
  let welcome=null,local=null,token="",lastTick=-1,lastTime=0,renderTick=0,lastDeath=-1;
  const listeners=new Set();
  let typing=false,abilityReadyTick=0,waitingBuild=null,sentBuild=null;
  function notify(name,data) {
    for (const listener of listeners) listener[name]?.(data);
  }
  // state has every detail; connection is only connecting, connected,
  // reconnecting or disconnected.
  function state(name,code) {
    const {connection,attempt}=status;
    status.state=name;
    status.connection=name==="connected" || name==="spectating"?"connected":name==="connecting" || name==="reconnecting"?(welcome?"reconnecting":"connecting"):"disconnected";
    if (name!=="reconnecting") status.attempt=status.nextRetryMs=0;
    if (status.connection!==connection || name==="reconnecting") onConnection({state:status.connection,attempt:name==="connected"?attempt:status.attempt,
      maxAttempts:MAX_ATTEMPTS,nextRetryMs:status.nextRetryMs,code});
    notify("onStatus",{...status}); onStatus({...status});
  }
  function sendComms(packet) {
    if (!ready || socket.bufferedAmount>65536) return false;
    try {
      const bytes=wire.encodePacket(packet);
      if (!wire.decodePacket(bytes)) return false;
      socket.send(bytes); return true;
    } catch { return false; }
  }
  function setTyping(value) {
    typing=!!value;
    if (typing) {
      input.moveX=input.moveZ=input.buttons=0;
      transmit(false);
    }
  }
  function stopTimers() { clearInterval(inputTimer); pulse?.stop(); }
  // Waiting makes no sense once the network or the player is back, and earlier
  // failures no longer count. An open line only has to show that it still works.
  const unwake=onWake(()=>{
    if (stopped) return;
    if (retryTimer) { clearTimeout(retryTimer); status.retries=0; connect(); }
    else if (socket && !(socket.readyState>1)) pulse?.wake();
  });
  function watch(current) {
    pulse?.stop();
    pulse=createPulse({now,ping,limit:()=>ready || welcome?5500:8000,dead() {
      // A dead line never finishes the closing handshake. Do not wait for it.
      socket=null;
      try { current.close(4010,"No packets"); } catch {}
      retry(4010);
    }});
  }
  function transmit(step) {
    if (!ready || socket.readyState>1 || spectate || socket.bufferedAmount>65536) return 0;
    input.seq++;
    if (step) input.clientTick++;
    wire.writeInput(inputView,input);
    // Predict the same signed bytes the room receives.
    input.moveX=inputView.getInt8(9)/127; input.moveZ=inputView.getInt8(10)/127;
    input.vehicle=0;
    if (!local?.mounted) prediction.predict(local,input,step);
    socket.send(inputView.buffer);
    return input.seq;
  }
  function updateInput(next,localState,step=false) {
    if (typing) { if (step) transmit(true); return; }
    const utility=typeof next.utility==="string"?wire.UTILITY[next.utility]:next.utility;
    if (Number.isInteger(utility) && utility>=0 && utility<=2) input.utility=utility;
    input.vehicle=next.vehicle||0;
    const edge=input.vehicle || (next.buttons!=null && next.buttons!==input.buttons) ||
      (next.weaponSlot!=null && next.weaponSlot!==input.weaponSlot);
    for (const key of ["moveX","moveZ","yaw","pitch","buttons","weaponSlot"])
      if (Number.isFinite(next[key])) input[key]=next[key];
    if (localState) local=localState;
    if (step || edge) transmit(step);
  }
  // Lane A commands use positive local forward and gun indices 0 / 1.
  const worldInput={};
  function updateCommand(cmd,localState,step=false) {
    const sn=Math.sin(cmd.yaw), cs=Math.cos(cmd.yaw);
    const x=cmd.moveX||0, z=cmd.moveZ||0, length=Math.max(1,Math.hypot(x,z));
    worldInput.moveX=(cs*x-sn*z)/length;
    worldInput.moveZ=(-sn*x-cs*z)/length;
    worldInput.vehicle=cmd.vehicle;
    worldInput.utility=cmd.utility;
    worldInput.yaw=cmd.yaw; worldInput.pitch=cmd.pitch; worldInput.buttons=cmd.buttons;
    worldInput.weaponSlot=cmd.slot===2?wire.KNIFE:cmd.slot===1?4:cmd.slot===0?primary:input.weaponSlot;
    updateInput(worldInput,localState,step);
  }
  function shoot(ray) {
    if (typing) return 0;
    const seq=transmit(false);
    if (!seq) return 0;
    const shot={ox:ray.ox??ray.x,oy:ray.oy??ray.y,oz:ray.oz??ray.z,
      dx:ray.dx,dy:ray.dy,dz:ray.dz,seq,weaponSlot:input.weaponSlot,renderTick:ray.renderTick??renderTick};
    wire.writeShot(shotView,shot);
    socket.send(shotView.buffer);
    // A launched round takes its time. Only the room knows whom it meets.
    if (weapons[shot.weaponSlot]?.launcher) return seq;
    const {ox,oy,oz,dx,dy,dz}=shot;
    let best=wallDistance(collision,ox,oy,oz,dx,dy,dz),target,head;
    const hit={};
    for (const p of remotes.sample(now(),line.delayMs)) {
      if (!p.hp || (welcome.team && p.team===welcome.team)) continue;
      const d=hitDistance(ox-p.x,oy-p.y,oz-p.z,dx,dy,dz,p.flags&4,hit);
      if (d<best) { target=p; best=d; head=hit.head; }
    }
    if (target) onPredictedHit({seq,target:target.id,head});
    return seq;
  }
  function ping() { if (ready && !(socket.readyState>1)) socket.send(wire.encodePacket({type:wire.MSG_C2S_PING,timestamp:rtt.probe()})); }
  function receive(data) {
    if (!data?.byteLength) return;
    pulse.heard();
    const next=readRotation(data);
    if (next) { rotation=next; return; }
    const msg=wire.decodePacket(data);
    if (!msg) return;
    if (msg.type===wire.MSG_S2C_WELCOME) {
      if (!Object.hasOwn(maps,msg.mapId)) { socket.close(4000,"Unknown arena"); return; }
      map=msg.mapId;
      welcome=msg; token=msg.resumeToken; ready=true; lastTick=-1; renderTick=msg.serverTick;
      clearInterval(inputTimer); status.retries=0; prediction.reset(); remotes.clear();
      rotation=null; mode=msg.mode; spectate=!msg.playerId;
      team=isBattle(mode)?0:msg.team;
      line.restart(); rtt.reset(); pulse.start();
      // The directory knows a managed room by its current map. Any other room
      // keeps the address it was opened with.
      if (/^bz_/.test(room)) path="/v1/fps/"+map+"/"+mode+"/"+room;
      covers.length=0; Object.assign(collision,maps[map],{boxes:maps[map].boxes.slice()});
      lastDeath=-1; abilityReadyTick=0;
      input.moveX=input.moveZ=input.buttons=0;
      if (!spectate && !manualTicks) inputTimer=setInterval(()=>transmit(true),DT);
      state("connected"); notify("onWelcome",msg); onWelcome(msg);
      if (waitingBuild) { const build=waitingBuild; waitingBuild=null; loadout(build); }
    } else if (msg.type===wire.MSG_S2C_CHAT) {
      notify("onChat",msg); onChat(msg);
    } else if (msg.type===wire.MSG_S2C_VOICE_STATE) {
      notify("onVoiceState",msg); onVoiceState(msg);
    } else if (msg.type===wire.MSG_S2C_VOICE_SIGNAL) {
      notify("onVoiceSignal",msg); onVoiceSignal(msg);
    } else if (msg.type===wire.MSG_S2C_PONG) {
      if (ready && rtt.pong(msg.timestamp)) state(status.state);
    } else if (msg.type===wire.MSG_S2C_SNAPSHOT && welcome && msg.serverTick>lastTick) {
      const time=now();
      line.arrive(msg.serverTick,time);
      status.received++;
      if (lastTick>=0) status.dropped+=msg.serverTick-lastTick-1;
      status.dropRate=status.dropped/(status.dropped+status.received);
      // Keep the interpolation timeline on server cadence through burst arrivals.
      const expected=lastTime+(msg.serverTick-lastTick)*DT;
      lastTime=lastTick<0 || Math.abs(time-expected)>200?time:expected+(time-expected)*.1;
      lastTick=msg.serverTick;
      while (covers.length && covers[0].end<=lastTick) {
        const {box}=covers.shift();
        collision.boxes.splice(collision.boxes.indexOf(box),1);
      }
      renderTick=Math.max(0,Math.round(lastTick-line.delayMs/DT));
      remotes.push(msg,lastTime,welcome.playerId);
      const self=msg.combatants.find(p=>p.id===welcome.playerId);
      if (self) operatorId=self.operatorId;
      if (self) {
        const mounted=msg.vehicles?.some(v=>v.seats.includes(self.id));
        if (lastDeath!==self.deaths || !self.hp || mounted || local?.mounted) {
          if (!self.hp) input.moveX=input.moveZ=input.buttons=0;
          prediction.reset();
          if (local) Object.assign(local,{x:self.x,y:self.y,z:self.z,vx:0,vy:0,vz:0,buffer:0,grace:0,slide:0,slideCooldown:0,previousButtons:0,mounted:!!mounted});
        } else if (local) prediction.reconcile(local,msg.ackSeq,self);
        lastDeath=self.deaths;
      }
      if (self && !self.hp && isBattle(mode) && !msg.ring?.waitTicks && !spectate) { spectate=true; clearInterval(inputTimer); state("spectating"); }
      onSnapshot(msg);
    } else if (msg.type===wire.MSG_S2C_EVENT) {
      if (msg.event===wire.EVENTS.ROSTER_UPDATE && welcome) {
        for (const p of welcome.roster) if (!msg.roster.some(q=>q.id===p.id && q.name===p.name)) remotes.remove(p.id);
        welcome.roster=msg.roster; notify("onRoster",msg.roster);
      }
      if (msg.event===wire.EVENTS.LOADOUT && msg.actor===welcome?.playerId) {
        primary=input.weaponSlot=msg.target; attachments=msg.value;
        if (sentBuild?.primary===msg.target) sentBuild=null;
        secondary=msg.seq&255; secondaryAttachments=(msg.seq>>>8)&0xfff; operatorId=msg.operatorId;
      }
      if (msg.event===wire.EVENTS.ABILITY_EVENT) {
        if (msg.actor===welcome?.playerId) abilityReadyTick=msg.seq+msg.cooldown*wire.TICK_RATE;
        const {variant=msg.operatorId,duration}=wire.OPERATORS[msg.operatorId];
        if (variant===2) {
          const box=coverBox(msg);
          collision.boxes.push(box);
          covers.push({box,end:msg.seq+duration*wire.TICK_RATE});
        }
      }
      onEvent(msg);
    }
  }
  function retry(code) {
    if (ready || !since) since=now();
    socket=null; ready=false; stopTimers(); input.buttons=input.moveX=input.moveZ=0;
    if (stopped) return;
    // The room may never have seen a choice made just before the line broke.
    waitingBuild??=sentBuild; sentBuild=null;
    if (code===4004 || FINAL.has(code)) { unwake(); state(code===4004?"ended":"rejected",code); return; }
    if (code===4001 && token) {
      // The room answered, but the place is gone: ask for a new one at once.
      token=""; lastDeath=-1; abilityReadyTick=0;
      retryTimer=setTimeout(connect,0); return;
    }
    if (giveUp(status.retries,since,now())) { unwake(); state("rejected",code); return; }
    status.attempt=status.retries=Math.min(MAX_ATTEMPTS,status.retries+1); status.nextRetryMs=retryDelay(status.attempt,random);
    state("reconnecting",code); retryTimer=setTimeout(connect,status.nextRetryMs);
  }
  function connect() {
    retryTimer=0;
    if (stopped) return;
    try {
      if (url) {
        const address=endpoint(url,path,true);
        const protocols=["bz1"];
        if (ticket) protocols.push("ticket."+ticket);
        if (access) protocols.push("access."+access);
        socket=protocols.length>1?new WebSocketImpl(address,protocols):new WebSocketImpl(address);
      } else socket=localSocket(path,{map,mode,room,targetPlayers,maxPlayers,voiceMode,rules,squadSize});
    } catch { retry(); return; }
    const current=socket;
    socket.binaryType="arraybuffer";
    socket.onopen=()=>{
      if (stopped || current!==socket) return;
      pulse.renew();
      socket.send(wire.encodePacket(token?{type:wire.MSG_C2S_RESUME,resumeToken:token}:
        {type:wire.MSG_C2S_HELLO,name:playerName,team,operatorId,weaponSlot:primary,primary,secondary,attachments,secondaryAttachments,spectate,
          ...(isBattle(mode) && squadSize && {squadSize,combatants:targetPlayers??(Number(rules?.botCount)+1||maxPlayers||defaultCount(mode))})}));
    };
    socket.onmessage=e=>{ if (current===socket && !stopped) receive(e.data); };
    socket.onclose=e=>{ if (current===socket) retry(e.code); };
    watch(current);
  }
  function close() {
    if (stopped) return;
    stopped=true; ready=false; stopTimers(); clearTimeout(retryTimer); retryTimer=0; unwake();
    try { socket?.close(1000,"Leave match"); } catch {}
    remotes.clear(); state("closed");
  }
  function loadout(build) {
    if (spectate || !wire.validOperator(build.operatorId??operatorId) ||
        !wire.validBuild(build.primary,build.secondary,build.attachments,build.secondaryAttachments)) return false;
    // A choice made while the line is down goes out with the next welcome.
    if (!ready || socket.readyState>1) { waitingBuild={...build}; return false; }
    sentBuild={...build};
    socket.send(wire.encodePacket({...build,operatorId:build.operatorId??operatorId,type:wire.MSG_C2S_LOADOUT})); return true;
  }
  connect();
  return {telemetry:line.telemetry,iceUrl:url?endpoint(url,"/v1/fps/ice",false):null,voiceMode,updateInput,updateCommand,shoot,close,reconcile:prediction.reconcile,setTyping,
    resetPrediction(body) { prediction.reset(); local=body; },
    get rotation(){return rotation;},
    nextMatch(next,now){if (ready) socket.send(rotationPacket(next,now));},
    useAbility() {
      if (typing || !ready || spectate || socket.bufferedAmount>65536) return false;
      socket.send(wire.encodePacket({type:wire.MSG_C2S_ABILITY})); return true;
    },
    get operatorId(){return operatorId;}, get abilityReadyTick(){return abilityReadyTick;},
    collisionMap:collision,
    subscribeComms(listener) {
      listeners.add(listener);
      if (ready) listener.onWelcome?.(welcome);
      return ()=>listeners.delete(listener);
    },
    sendChat(text,channel=wire.CHAT.ALL) {
      text=wire.cleanChat(text);
      return !spectate && !!text && sendComms({type:wire.MSG_C2S_CHAT,channel,text});
    },
    setVoiceState({enabled,channel=wire.VOICE.TEAM,speaking=false}) {
      return sendComms({type:wire.MSG_C2S_VOICE_STATE,enabled:+enabled,channel,speaking:+speaking});
    },
    sendVoiceSignal(targetId,kind,payload,version) {
      return sendComms({type:wire.MSG_C2S_VOICE_SIGNAL,targetId,kind,payload,version});
    },
    muteVoice(targetId,muted) {
      return sendComms({type:wire.MSG_C2S_VOICE_MUTE,targetId,muted:+muted});
    },
    sampleRemoteCombatants(time=now()) {
      if (lastTick>=0) renderTick=Math.max(0,Math.min(lastTick,Math.round(lastTick+(time-lastTime-line.delayMs)/DT)));
      return remotes.sample(time,line.delayMs);
    },
    loadout,
    get welcome(){return welcome;},get status(){return {...status};},get renderTick(){return renderTick;},
    invite:(watch=false)=>fpsInvite(room,watch)};
}

export function createFpsProfileClient({url,accountToken,deviceKey,storage,fetchImpl=globalThis.fetch}) {
  if (!accountToken && !deviceKey) {
    try { storage??=globalThis.localStorage; deviceKey=storage?.getItem("blockzero.device.v1"); } catch {}
    if (!/^[0-9a-f]{48}$/.test(deviceKey)) {
      deviceKey=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,"0")).join("");
      try { storage?.setItem("blockzero.device.v1",deviceKey); } catch {}
    }
  }
  const target=endpoint(url,"/v1/fps/profile",false);
  const authorization=accountToken?"Bearer "+accountToken:"Device "+deviceKey;
  async function request(patch) {
    const response=await fetchImpl(target,{method:patch?"PATCH":"GET",redirect:"error",
      headers:{Authorization:authorization,"Content-Type":"application/json"},
      body:patch?JSON.stringify(patch):undefined});
    if (!response.ok) throw new Error("Profile sync failed ("+response.status+")");
    return response.json();
  }
  return {load:()=>request(),save:patch=>request(patch),authorize:()=>({Authorization:authorization})};
}
