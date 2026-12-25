import { localForm } from "../../local-form.js";
import { CHAT, VOICE, cleanChat } from "../../../worker/fps-protocol.js";
export { CHAT, VOICE };

// Versioned, team-only quick callout. The room supplies the identity and
// routes the message. No client-provided player id, label, HTML or lifetime.
const prefix = "BZ1/";
const isPingCall = text => typeof text === "string" && text.startsWith(prefix);
const validPoint = p => ["move","vehicle","danger"].includes(p.kind) &&
  [p.x,p.y,p.z].every(n => Number.isFinite(n) && Math.abs(n) <= 512);

export function pingRelay(link, match, viewer, receive) {
  if (!link?.subscribeComms || !link.sendChat || !match.rules.teams || (match.br && match.squadSize === 1)) return;
  const unsubscribe = link.subscribeComms({ onChat({ channel, senderId, text }) {
    if (channel !== CHAT.TEAM || !isPingCall(text) || senderId === viewer || match.finished) return;
    const sender = match.byId(senderId), me = match.byId(viewer);
    if (!sender || !me || sender.team !== me.team) return;
    if (text === prefix+"clear") return receive(senderId, null);
    const parts = /^BZ1\/(move|vehicle|danger)\/(-?\d{1,4})\/(-?\d{1,4})\/(-?\d{1,4})$/.exec(text);
    if (!parts) return;
    const [,kind,x,y,z] = parts, point = {kind,x:x/10,y:y/10,z:z/10};
    if (validPoint(point)) receive(senderId, point);
  } });
  return {
    send(p) {
      if (p === null) return link.sendChat(prefix+"clear", CHAT.TEAM);
      if (!validPoint(p)) return false;
      return link.sendChat(prefix+p.kind+"/"+[p.x,p.y,p.z].map(n=>Math.round(n*10)).join("/"), CHAT.TEAM);
    },
    dispose: unsubscribe,
  };
}

const noop=()=>{};
const CALLOUTS=[["Enemy Spotted","threat"],["Need Backup","threat"],["Push","advance"],["Fall Back","tactical"],["Hold","tactical"],["Roger","ack"]];
const stopTracks=stream=>stream?.getTracks().forEach(track=>track.stop());

export async function fetchFpsIce(url="/v1/fps/ice",fetchImpl=globalThis.fetch) {
  try {
    const response=await fetchImpl(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4000)});
    if (response.ok) {
      const {iceServers}=await response.json();
      if (Array.isArray(iceServers) && iceServers.length) return iceServers;
    }
  } catch { /* Direct peers remain available. */ }
  return [{urls:"stun:stun.cloudflare.com:3478"}];
}

export function handoffFpsCall(win,{roomCode,mapId,mode},channel) {
  if (!win?.parent || win.parent===win || !roomCode) return false;
  win.parent.postMessage({type:"botbento.arcade.call.v1",game:"blockzero",
    roomId:roomCode,map:mapId,mode,voiceMode:channel===VOICE.ALL?"all":"team"},"https://app.botbento.com");
  return true;
}

// One audio transceiver per authorized pair. The room assigns a fresh version
// on scope changes so late offers, answers and ICE cannot reopen a former link.
export function createVoiceController({net,rtcConfig={},fetchImpl,onChange=noop}) {
  const peers=new Map(), muted=new Set(), speakers=new Map();
  let stream,context,source,meter,timer,epoch=0,self=0,channel=VOICE.TEAM;
  let config,statsTimer,restore=false;
  if (net.voiceMode==="all") channel=VOICE.ALL;
  let pending=false,enabled=false,deafened=false,openMic=false,pressed=false,speaking=false;
  let error="",destroyed=false,listenOnly=false;
  const volumes=new Map();
  let level=0,mutedSelf=false;
  const active=()=>enabled && !deafened;
  const publish=()=>net.setVoiceState({enabled:active(),channel,speaking});
  function drop(id) {
    const link=peers.get(id);
    speakers.delete(id);
    if (!link) return;
    peers.delete(id);
    const {pc,audio}=link;
    clearTimeout(link.restart);
    pc.ontrack=pc.onicecandidate=pc.onconnectionstatechange=pc.oniceconnectionstatechange=null;
    pc.close();
    if (audio) { audio.pause(); audio.srcObject=null; }
  }
  function clearPeers() {
    for (const id of peers.keys()) drop(id);
    speakers.clear();
  }
  function fail(id,link) {
    if (peers.get(id)!==link) return;
    drop(id); error="Voice connection failed"; onChange();
  }
  function queue(id,link,task) {
    link.work=link.work.then(()=>peers.get(id)===link && task()).catch(()=>fail(id,link));
  }
  async function describe(id,link,description) {
    const {pc,version}=link;
    await pc.setLocalDescription(description);
    if (peers.get(id)===link && !net.sendVoiceSignal(id,description.type,pc.localDescription,version))
      fail(id,link);
  }
  function recover(id,link) {
    const {pc}=link;
    if (peers.get(id)!==link) return;
    const state=pc.iceConnectionState || pc.connectionState;
    if (state==="closed") return fail(id,link);
    if (["failed","disconnected"].includes(state) || pc.connectionState==="failed") {
      if (link.restart) return;
      link.restart=setTimeout(()=>{
        link.restart=null;
        if (peers.get(id)!==link) return;
        if (++link.attempts>2) return fail(id,link);
        // Only the original offerer restarts. A stranded answerer requests
        // a fresh authorized pair by cycling its presence after a grace period.
        if (!link.offerer || pc.signalingState!=="stable") {
          net.setVoiceState({enabled:false,channel,speaking:false});
          clearPeers(); publish(); return;
        }
        queue(id,link,async()=>{
          pc.restartIce?.();
          await describe(id,link,await pc.createOffer({iceRestart:true}));
        });
        recover(id,link);
      },link.offerer?(link.attempts?6000:state==="failed"?0:2000):9000);
    } else if (state==="connected" || state==="completed") {
      clearTimeout(link.restart); link.restart=null; link.attempts=0;
    }
    onChange();
  }
  async function measure(link) {
    if (!link.pc.getStats || link.measuring) return;
    link.measuring=true;
    try {
      const stats=await link.pc.getStats();
      for (const row of stats.values()) {
        if (row.type==="transport" && row.selectedCandidatePairId) {
          const pair=stats.get(row.selectedCandidatePairId);
          if (pair) link.relay=[pair.localCandidateId,pair.remoteCandidateId].some(id=>stats.get(id)?.candidateType==="relay");
        }
        if (row.type==="inbound-rtp" && Number.isFinite(row.packetsLost)) {
          const lost=Math.max(0,row.packetsLost), total=lost+row.packetsReceived;
          if (total>link.total) link.loss=Math.max(0,lost-link.lost)/(total-link.total);
          link.total=total; link.lost=lost;
        }
      }
    } catch { /* The pair may already have closed. */ }
    finally { link.measuring=false; }
  }
  function quality() {
    const links=[...peers.values()];
    const turn=config?.iceServers?.some(s=>[].concat(s.urls).some(u=>/^turns?:/.test(u)));
    const nat=!enabled?"off":links.some(l=>l.restart)?"reconnecting":links.some(l=>l.relay)?"relayed":
      links.some(l=>l.relay===false)?"direct":turn?"TURN ready":"STUN only";
    const losses=links.map(l=>l.loss).filter(Number.isFinite);
    return {nat,loss:losses.length?Math.max(...losses):null};
  }
  function attach(id,state) {
    const {canSend,canReceive,version}=state;
    if (canSend && (!stream || listenOnly || (channel===VOICE.TEAM &&
        (!net.welcome.team || net.welcome.team!==state.senderTeam)))) return;
    const pc=new RTCPeerConnection(config);
    const link={pc,version,work:Promise.resolve(),ice:[],attempts:0,total:0,lost:0};
    peers.set(id,link);
    pc.onicecandidate=({candidate})=>{
      if (candidate && peers.get(id)===link) net.sendVoiceSignal(id,"ice",candidate,version);
    };
    pc.onconnectionstatechange=pc.oniceconnectionstatechange=()=>recover(id,link);
    if (canReceive) pc.ontrack=({track})=>{
      if (peers.get(id)!==link || track.kind!=="audio") return;
      const audio=link.audio??=new Audio();
      audio.volume=volumes.get(id)??1;
      audio.srcObject=new MediaStream([track]);
      audio.play().catch(()=>{ if (peers.get(id)===link) { error="Tap to hear voice"; onChange(); } });
    };
    const direction=canSend?(canReceive?"sendrecv":"sendonly"):"recvonly";
    // Only the eligible sender offers. Break ties by seat to avoid glare.
    link.offerer=canSend && (!canReceive || self<id);
    if (link.offerer) {
      pc.addTransceiver(stream.getAudioTracks()[0],{direction});
      queue(id,link,async()=>describe(id,link,await pc.createOffer()));
    } else {
      link.direction=direction;
    }
  }
  function onVoiceState(state) {
    const id=state.senderId;
    if (!active()) return;
    if (state.self) { self=id; return; }
    if (muted.has(id)) return;
    if (!state.enabled || peers.get(id)?.version!==state.version) {
      drop(id);
      if (state.enabled) {
        try { attach(id,state); } catch { fail(id,peers.get(id)); }
      }
    }
    if (state.speaking && state.canReceive && peers.has(id)) speakers.set(id,state.senderTeam);
    else speakers.delete(id);
    onChange();
  }
  function onVoiceSignal({senderId:id,kind,payload,version}) {
    const link=peers.get(id);
    if (!link || link.version!==version) return;
    const {pc}=link;
    queue(id,link,async()=>{
      if (kind==="ice") {
        if (!pc.remoteDescription) {
          if (link.ice.length<64) link.ice.push(payload);
        }
        else if (!payload.usernameFragment || pc.remoteDescription.sdp.includes("a=ice-ufrag:"+payload.usernameFragment))
          await pc.addIceCandidate(payload);
        return;
      }
      if ((kind==="offer")===!!link.offerer) return;
      if (pc.signalingState && pc.signalingState!==(kind==="offer"?"stable":"have-local-offer")) return;
      await pc.setRemoteDescription(payload);
      if (peers.get(id)!==link) return;
      if (kind==="offer") {
        const audio=pc.getTransceivers()[0];
        audio.direction=link.direction;
        if (link.direction==="sendrecv") await audio.sender.replaceTrack(stream.getAudioTracks()[0]);
        await describe(id,link,await pc.createAnswer());
      }
      for (const ice of link.ice.splice(0)) await pc.addIceCandidate(ice);
    });
  }
  function indicate(value) {
    if (speaking===value) return;
    speaking=value; publish(); onChange();
  }
  function gate() {
    const sending=active() && !mutedSelf && (openMic || pressed);
    for (const track of stream?.getAudioTracks()??[]) track.enabled=sending;
    if (!sending) {level=0;indicate(false);}
  }
  function releaseMic() {
    clearInterval(timer);
    source?.disconnect(); meter?.disconnect();
    context?.close().catch(noop);
    stopTracks(stream);
    stream=context=source=meter=null;
    level=0; speaking=pressed=false;
  }
  function disable() {
    epoch++; pending=false; enabled=false; clearInterval(statsTimer);
    clearPeers(); releaseMic(); publish(); onChange();
  }
  async function enableVoice(value=true) {
    if (!value) { restore=false; disable(); return false; }
    if (net.voiceMode==="off" || destroyed || enabled || pending || !net.welcome ||
        !["connected","spectating"].includes(net.status.state)) return enabled;
    const request=++epoch;
    pending=true; error=""; onChange();
    listenOnly=!net.welcome.playerId || net.status.state==="spectating";
    try {
      if (!globalThis.RTCPeerConnection) throw new Error();
      const ice=rtcConfig.iceServers??fetchFpsIce(net.iceUrl??undefined,fetchImpl);
      if (!listenOnly) {
        const media=await navigator.mediaDevices.getUserMedia({audio:{
          echoCancellation:true,noiseSuppression:true,autoGainControl:true
        }});
        if (request!==epoch) { stopTracks(media); return false; }
        stream=media;
        const track=stream.getAudioTracks()[0];
        track.enabled=false;
        track.onended=()=>{ if (request===epoch) { error="Mic disconnected"; disable(); } };
        context=new AudioContext();
        context.resume().catch(noop);
        source=context.createMediaStreamSource(stream); meter=context.createAnalyser();
        meter.fftSize=512; source.connect(meter);
        const samples=new Float32Array(meter.fftSize);
        let hold=0;
        timer=setInterval(()=>{
          if (!track.enabled) { hold=0; return; }
          meter.getFloatTimeDomainData(samples);
          let energy=0;
          for (const v of samples) energy+=v*v;
          level=Math.min(1,Math.sqrt(energy/samples.length)*6);
          if (level>.15) hold=4;
          indicate(hold>0);
          if (hold) hold--;
        },60);
      }
      const iceServers=await ice;
      if (request!==epoch) return false;
      config={...rtcConfig,iceServers};
      statsTimer=setInterval(async()=>{
        await Promise.all([...peers.values()].map(measure));
        if (request===epoch) onChange();
      },2500);
      enabled=true; pending=false; gate();
      if (!publish()) throw new Error();
      onChange(); return true;
    } catch {
      if (request===epoch) {
        error=listenOnly?"Voice unavailable":"Mic unavailable · check permissions";
        disable();
      }
      return false;
    }
  }
  function setChannel(value) {
    if (net.voiceMode==="team" || channel===value || (value!==VOICE.TEAM && value!==VOICE.ALL)) return;
    clearPeers(); channel=value;
    if (active()) publish();
    onChange();
  }
  function setDeafened(value) {
    deafened=!!value; pressed=false;
    if (deafened) clearPeers();
    gate(); publish(); onChange();
  }
  function toggleMute(id) {
    if (!Number.isInteger(id) || id<=0 || id===net.welcome?.playerId) return false;
    if (muted.has(id)) muted.delete(id);
    else { muted.add(id); drop(id); }
    net.muteVoice(id,muted.has(id)); onChange();
    return muted.has(id);
  }
  function resumeAudio() {
    if (context?.state==="suspended") context.resume().catch(noop);
    for (const {audio} of peers.values()) if (audio?.paused) audio.play().then(()=>{
      if (error==="Tap to hear voice") { error=""; onChange(); }
    }).catch(noop);
  }
  const unsubscribe=net.subscribeComms({onVoiceState,onVoiceSignal,onWelcome() {
    for (const id of muted) net.muteVoice(id,true);
    if (restore) { restore=false; void enableVoice(); }
  },onStatus({state}) {
    if (state==="spectating" && !listenOnly) {
      listenOnly=true; releaseMic(); clearPeers();
      if (pending) disable();
      else if (enabled) { publish(); onChange(); }
    } else if (state!=="connected" && state!=="spectating") {
      if (state==="reconnecting") restore ||= enabled;
      else { restore=false; muted.clear(); }
      disable();
    }
  }});
  return {
    enableVoice,setChannel,setDeafened,toggleMute,resumeAudio,
    get level(){return level;}, get selfMuted(){return mutedSelf;},
    /** True while the microphone is really sending, whether anyone is talking or not. */
    get live(){return !!stream && enabled && !deafened && !mutedSelf && (openMic || pressed);},
    setSelfMuted(value){mutedSelf=!!value; pressed=false; gate();onChange();},
    volume(id){return volumes.get(id)??1;},
    setVolume(id,v){if (!Number.isFinite(v)) return; v=Math.min(1,Math.max(0,v)); volumes.set(id,v);
      const audio=peers.get(id)?.audio; if (audio) audio.volume=v;},
    setPushToTalk(value) {
      const next=!!value && active(), changed=next!==pressed;
      pressed=next; gate();
      if (changed) onChange();
    },
    setOpenMic(value) { openMic=!!value; gate(); onChange(); },
    isMuted:id=>muted.has(id),
    isSpeaking:id=>id===self?speaking:speakers.has(id),
    get speakers(){return speakers;},
    get enabled(){return enabled;},
    get participants(){return new Set([...peers.keys(),...muted]);},
    get quality(){return quality();},
    get state(){return {enabled,pending,channel,openMic,deafened,speaking,listenOnly,error};},
    destroy() {
      if (destroyed) return;
      destroyed=true; unsubscribe(); disable();
      for (const id of muted) net.muteVoice(id,false);
      muted.clear();
    }
  };
}

// Mount in the positioned game HUD. projectPlayer(id) returns head coordinates
// in HUD CSS pixels, or null when occluded/offscreen. No renderer dependency.
export function createFpsComms({net,canvas,root=canvas.parentElement,projectPlayer,onTypingChange=noop,
  rtcConfig,onGroupCall,bindAbility=true,active=()=>true}) {
  const host=document.createElement("div");
  const ui=host.attachShadow({mode:"open"});
  root.append(host);
  ui.innerHTML=`
    <style>
      :host{position:absolute;inset:0;z-index:20;pointer-events:none;color:white;
        font:600 13px/1.4 system-ui,sans-serif;text-shadow:0 1px 3px #000}
      [hidden]{display:none!important}
      section{position:absolute;left:max(12px,env(safe-area-inset-left));bottom:20%;
        width:min(410px,92%);display:grid;grid-template-columns:minmax(0,1fr);gap:5px;justify-items:start}
      #feed,#speakers,#players{display:grid;grid-template-columns:minmax(0,1fr);gap:3px;justify-items:start;max-width:100%}
      #feed div,#speakers .pill,#error{background:#09131de6;border-left:2px solid var(--ink,#bce8ff);
        padding:4px 8px;overflow-wrap:anywhere;border-radius:2px}
      #feed div{animation:fade 10s forwards}
      section.typing #feed div{animation:none}
      @keyframes fade{0%,78%{opacity:1}100%{opacity:0;visibility:hidden}}
      b,#speakers .pill{color:var(--ink,#bce8ff)}
      #speakers:empty{display:none}
      #speakers .pill{display:flex;align-items:center;gap:7px;max-width:100%;border:1px solid var(--ink,#bce8ff);border-left-width:3px}
      .who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .wave{display:flex;flex:none;align-items:flex-end;gap:2px;height:11px}
      .wave span{width:3px;height:100%;background:currentColor;transform-origin:bottom;animation:wave .9s ease-in-out infinite}
      .wave span:nth-child(2){animation-delay:-.6s}.wave span:nth-child(3){animation-delay:-.3s}
      @keyframes wave{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}
      #quality{justify-self:start;color:#dbe6ee}
      #quality[data-grade=good]{color:#4fe9da}
      #quality[data-grade=fair]{color:#ffcf6b}
      #quality[data-grade=poor]{color:#ff7b6b}
      form,nav,#controls{display:flex;flex-wrap:wrap;gap:3px;pointer-events:auto}
      #bar{display:grid;grid-template-columns:minmax(0,1fr);gap:3px;width:100%}
      #calls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;pointer-events:auto}
      #calls button{min-height:36px;padding:4px;line-height:1.15;border-bottom:2px solid var(--role)}
      [data-role=threat]{--role:#ff7b6b}[data-role=advance]{--role:#4fe9da}
      [data-role=tactical]{--role:#ffb84a}[data-role=ack]{--role:#c3d2dc}
      #dock{display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:100%}
      #mic{display:flex;align-items:center;gap:6px;padding:4px 9px;border:1px solid #8eb3cd88;border-radius:99px;
        background:#09131df2;font-size:11px;letter-spacing:.08em;white-space:nowrap}
      #mic::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
      #mic[data-state=live]{background:#4fe9da;border-color:#4fe9da;color:#05201d;text-shadow:none}
      #mic[data-state=live]::before{animation:beat 1s ease-in-out infinite}
      #mic[data-state=muted]{border-color:#ffcf6b;color:#ffcf6b}
      #mic[data-state=deafened]{border-color:#ff7b6b;color:#ff7b6b}
      @keyframes beat{50%{opacity:.3}}
      form{width:100%;flex-wrap:nowrap}
      input,button{border:1px solid #8eb3cd55;border-radius:3px;background:#0b1422ed;
        color:white;font:inherit;padding:6px 9px;min-height:32px}
      input{flex:1;min-width:0;user-select:text}
      button{cursor:pointer;touch-action:none;text-transform:uppercase;font-size:11px;letter-spacing:.04em}
      button:hover,button[aria-pressed=true]{background:#176356;color:white;border-color:#57f6c6}
      button:focus-visible,input:focus{outline:2px solid #aaf7df}
      #players{max-height:22vh;overflow:auto;pointer-events:auto}
      #players button{touch-action:pan-y}
      #error{color:#ffcb85}
      i{position:absolute;transform:translate(-50%,-110%);background:#0b332ce6;
        padding:2px 5px;border-radius:6px;color:#8bffcf;font-style:normal}
      @media(pointer:coarse){button,input,#calls button{min-height:40px}input{font-size:16px}section{bottom:25%}}
      @media(prefers-reduced-motion:reduce){
        .wave span,#mic[data-state=live]::before{animation:none}
        .wave span:nth-child(1){transform:scaleY(.55)}.wave span:nth-child(3){transform:scaleY(.75)}
      }
    </style>
    <section>
      <small id="quality"></small>
      <div id="speakers"></div><div id="feed" role="log" aria-live="polite"></div>
      <div id="bar" hidden>
        <div id="calls" role="group" aria-label="Quick callouts" hidden>${CALLOUTS.map(([text,role],i)=>
          `<button type="button" data-call="${i}" data-role="${role}">${text}</button>`).join("")}</div>
        <form hidden><button type="button" id="channel"></button>
          <input aria-label="Chat message" autocomplete="off" placeholder="Message" maxlength="360">
          <button type="submit">Send</button><button type="button" id="cancel" aria-label="Cancel chat">×</button></form>
      </div>
      <div id="error" role="status" hidden></div>
      <div id="players" hidden></div>
      <div id="controls" hidden>
        <button id="scope"></button><button id="mode"></button>
        <button id="deafen">Deafen</button><button id="list">Players</button>
      </div>
      <div id="dock"><nav><button id="all">All · T</button><button id="team">Team · Y</button>
        <button id="callouts" aria-controls="calls" aria-expanded="false">Callouts</button>
        <button id="call">BotBento call</button><button id="voice">Voice off</button><button id="ptt" hidden>Hold mic · V</button></nav>
        <span id="mic" hidden></span></div>
    </section>`;
  const $=selector=>ui.querySelector(selector), panel=$("section"), field=$("input"), form=$("form");
  const feed=$("#feed"), pills=$("#speakers"), players=$("#players"), icons=new Map();
  const bar=$("#bar"), calls=$("#calls"), toggle=$("#callouts"), chips=new Map();
  const abort=new AbortController();
  const listen=(element,event,fn,capture=false)=>element.addEventListener(event,fn,{capture,signal:abort.signal});
  const teamColor=team=>["#f5dd97","#77d5ff","#ff9485"][team];
  const name=id=>net.welcome?.roster.find(p=>p.id===id)?.name??"Listener";
  let typing=false,channel=CHAT.ALL,keyboard=false,touch=false,pad=false,frame,disposed=false;
  let strip=false,painted;
  const voice=createVoiceController({net,rtcConfig,onChange:render});
  function showChat(msg) {
    const line=document.createElement("div"), badge=document.createElement("b");
    line.style.setProperty("--ink",teamColor(msg.senderTeam));
    badge.textContent=(msg.channel===CHAT.TEAM?"[TEAM] ":"[ALL] ")+msg.senderName+"  ";
    line.append(badge,document.createTextNode(msg.text));
    feed.append(line);
    if (feed.childElementCount>6) feed.firstChild.remove();
  }
  const speaks=()=>!!net.welcome?.playerId && net.status.state==="connected";
  function paintCalls() {
    if (!speaks()) strip=false;
    calls.hidden=!speaks() || !(typing || strip);
    bar.hidden=calls.hidden && form.hidden;
    toggle.hidden=!net.welcome?.playerId;
    toggle.setAttribute("aria-expanded",String(strip));
  }
  function showCalls(value) { strip=value; paintCalls(); }
  function callout(text) {
    if (disposed || !speaks()) return;
    // A free-for-all has no squad to tell.
    net.sendChat(text,net.welcome.team && net.welcome.mode!=="ffa"?CHAT.TEAM:CHAT.ALL);
    if (typing) closeChat(false);
    else showCalls(false);
  }
  function select(value) {
    channel=value;
    $("#channel").textContent=value===CHAT.TEAM?"Team":"All";
    field.focus();
  }
  function openChat(value=CHAT.ALL) {
    if (disposed || !active() || !net.welcome?.playerId || net.status.state!=="connected") return;
    if (value===CHAT.TEAM && !net.welcome.team) return;
    keyboard=touch=pad=false; voice.setPushToTalk(false);
    typing=true; net.setTyping(true); onTypingChange(true);
    panel.classList.add("typing"); form.hidden=false; $("nav").hidden=true;
    players.hidden=$("#controls").hidden=true;
    strip=false; paintCalls();
    field.value=""; select(value);
  }
  function closeChat(send=false,focus=true) {
    if (!typing) return;
    if (send) net.sendChat(field.value,channel);
    field.value=""; typing=false; net.setTyping(false); onTypingChange(false);
    panel.classList.remove("typing"); form.hidden=true; $("nav").hidden=false;
    strip=false; render();
    if (focus) {
      if (!canvas.hasAttribute("tabindex")) canvas.tabIndex=-1;
      canvas.focus({preventScroll:true});
    }
  }
  function renderPlayers() {
    players.replaceChildren();
    if (players.hidden) return;
    for (const id of voice.participants) {
      if (id>100) continue;
      const button=document.createElement("button");
      button.textContent=(voice.isMuted(id)?"Unmute ":"Mute ")+name(id);
      button.onclick=()=>voice.toggleMute(id);
      players.append(button);
    }
  }
  function render() {
    if (disposed) return;
    const {enabled,pending,openMic,deafened,channel,listenOnly,speaking,error}=voice.state;
    const spectator=!net.welcome?.playerId || net.status.state==="spectating";
    $("#all").hidden=spectator; $("#team").hidden=$("#channel").disabled=!net.welcome?.team;
    paintQuality(); paintMic(); paintCalls();
    $("#voice").hidden=net.voiceMode==="off";
    $("#call").hidden=!net.welcome || net.voiceMode==="off" || (!onGroupCall && window.parent===window);
    $("#voice").textContent=pending?"Cancel":enabled?"Voice on":spectator?"Listen":"Voice off";
    $("#voice").setAttribute("aria-pressed",String(enabled));
    $("#controls").hidden=typing || !enabled;
    $("#ptt").hidden=!enabled || openMic || deafened || listenOnly;
    $("#ptt").setAttribute("aria-pressed",String(speaking));
    $("#mode").hidden=listenOnly;
    $("#scope").hidden=listenOnly || net.voiceMode==="team";
    $("#mode").textContent=openMic?"Open mic":"Push to talk";
    $("#scope").textContent=channel===VOICE.ALL?"All voice":"Team voice";
    $("#deafen").setAttribute("aria-pressed",String(deafened));
    $("#error").hidden=!error; $("#error").textContent=error;
    if (!enabled) players.hidden=true;
    renderPlayers();
    paintSpeakers(speaking);
  }
  function paintQuality() {
    const {nat,loss}=voice.quality, {rttMs,dropRate,state}=net.status;
    const severity=Math.max(dropRate||0,loss||0);
    const joined=state==="connected" || state==="spectating";
    const grade=!joined || rttMs==null?state:rttMs>160 || severity>.05?"Poor":rttMs>85 || severity>.02?"Fair":"Good";
    let text=grade+" · "+(joined?rttMs??"—":"—")+" ms";
    // A healthy line needs two facts. Trouble, or a voice link, earns the rest.
    if (grade!=="Good" || voice.state.enabled)
      text+=" · "+(loss===null?((dropRate||0)*100).toFixed(1)+"% snapshot gaps":(loss*100).toFixed(1)+"% voice loss")+" · NAT "+nat;
    const badge=$("#quality");
    if (badge.textContent!==text) badge.textContent=text;
    badge.dataset.grade=grade==="Good"?"good":grade==="Poor" || state==="disconnected" || state==="closed" || state==="rejected"?"poor":"fair";
  }
  function paintMic() {
    const {enabled,deafened,listenOnly}=voice.state, badge=$("#mic");
    badge.hidden=!enabled;
    const [mood,text]=deafened?["deafened","DEAFENED"]:listenOnly?["listen","LISTEN ONLY"]:voice.selfMuted?["muted","MUTED"]:
      voice.state.openMic || voice.live?["live","MIC LIVE"]:
      // A touch screen holds the button on screen, not a key.
      ["ptt",globalThis.matchMedia?.("(pointer:coarse)").matches?"HOLD MIC · PTT":"HOLD V · PTT"];
    badge.dataset.state=mood;
    if (badge.textContent!==text) badge.textContent=text;
  }
  /** Pills are kept from one paint to the next, so their bars do not restart. */
  function paintSpeakers(speaking) {
    const talking=new Map(speaking?[[0,net.welcome.team]]:[]);
    for (const [id,team] of voice.speakers) talking.set(id,team);
    for (const [id,chip] of chips) if (!talking.has(id)) { chip.remove(); chips.delete(id); }
    for (const [id,icon] of icons) if (!voice.speakers.has(id)) { icon.remove(); icons.delete(id); }
    for (const [id,team] of talking) {
      let chip=chips.get(id);
      if (!chip) {
        chip=document.createElement("div"); chip.className="pill";
        chip.innerHTML='<span class="wave" aria-hidden="true"><span></span><span></span><span></span></span><span class="who"></span>';
        chips.set(id,chip); pills.append(chip);
      }
      chip.style.setProperty("--ink",teamColor(team)??"#bce8ff");
      const who=chip.lastElementChild, text=id?name(id):"You";
      if (who.textContent!==text) who.textContent=text;
      if (id && projectPlayer && team && team===net.welcome.team && !icons.has(id)) {
        const icon=document.createElement("i");
        icon.textContent="🎙"; icon.hidden=true; icons.set(id,icon); ui.append(icon);
      }
    }
  }
  function press() { voice.setPushToTalk(!typing && (keyboard || touch || pad)); }
  let bumper=false;
  function update(now) {
    // The round trip changes without an event to announce it.
    if (!(now-painted<1000)) { painted=now; paintQuality(); }
    let held=false,ability=false;
    if ((voice.enabled || bindAbility) && !typing && active() && document.hasFocus()) {
      try {
        for (const p of navigator.getGamepads?.()??[]) {
          if (p?.buttons[12]?.pressed) held=true;
          if (p?.buttons[4]?.pressed) ability=true;
        }
      } catch { /* Gamepad access may be blocked in an embedded game. */ }
    }
    if (bindAbility && ability && !bumper) net.useAbility();
    bumper=ability;
    if (pad!==held) { pad=held; press(); }
    for (const [id,icon] of icons) {
      const point=projectPlayer(id);
      icon.hidden=!point;
      if (point) { icon.style.left=point.x+"px"; icon.style.top=point.y+"px"; }
    }
    frame=requestAnimationFrame(update);
  }
  function keydown(e) {
    const onCall=e.composedPath?.()[0]?.dataset?.call!==undefined && (e.key==="Enter" || e.code==="Space");
    if (typing) {
      e.stopImmediatePropagation();
      if (onCall) return;   // the focused callout takes its own key
      if (!e.isComposing && (e.key==="Escape" || e.key==="Enter")) {
        e.preventDefault(); closeChat(e.key==="Enter");
      }
      return;
    }
    if (!active() || e.altKey || e.ctrlKey || e.metaKey || e.isComposing ||
        e.target?.closest?.("input,textarea,select,[contenteditable=true]")) return;
    if (onCall) { e.stopImmediatePropagation(); return; }
    if (strip && e.code==="Escape") {
      showCalls(false);
    } else if (bindAbility && e.code==="KeyE") {
      if (!e.repeat) net.useAbility();
    } else if (e.code==="KeyV" && voice.enabled) {
      keyboard=true; press();
    } else if (["KeyT","KeyY","Enter","NumpadEnter"].includes(e.code)) {
      if (!e.repeat) openChat(e.code==="KeyY"?CHAT.TEAM:CHAT.ALL);
      if (!typing) return;
    } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }
  listen(window,"keydown",keydown,true);
  listen(window,"keyup",e=>{
    if (e.code==="KeyV") { keyboard=false; press(); }
    // Let releases for keys held before opening chat reach the game.
    if (typing && !["KeyW","KeyA","KeyS","KeyD","ShiftLeft","Space","ControlLeft"].includes(e.code))
      e.stopImmediatePropagation();
  },true);
  listen(window,"blur",()=>{ keyboard=touch=pad=false; press(); closeChat(false,false); showCalls(false); });
  listen(window,"pointerdown",voice.resumeAudio,true);
  for (const type of ["pointerdown","pointerup","mousedown","mouseup","click","touchstart","touchend","wheel"])
    listen(panel,type,e=>e.stopPropagation());
  localForm(form,()=>closeChat(true));
  listen(window,"pointerdown",e=>{
    if (typing && !e.composedPath().includes(bar)) closeChat(false,false);
  },true);
  listen(field,"input",()=>{ if (Array.from(field.value).length>180) field.value=cleanChat(field.value); });
  $("#all").onclick=()=>openChat(CHAT.ALL);
  $("#team").onclick=()=>openChat(CHAT.TEAM);
  $("#cancel").onclick=()=>closeChat();
  toggle.onclick=()=>{ if (active()) showCalls(!strip); };
  // A tap on a callout must not take the focus from the game or the message.
  for (const button of [toggle,...calls.querySelectorAll("button")]) button.onpointerdown=e=>e.preventDefault();
  for (const button of calls.querySelectorAll("button")) button.onclick=()=>callout(CALLOUTS[button.dataset.call][0]);
  $("#channel").onclick=()=>select(1-channel);
  $("#call").onclick=()=>{
    const channel=voice.state.channel;
    voice.enableVoice(false);
    const {roomCode,mapId,mode}=net.welcome;
    if (onGroupCall) onGroupCall({roomCode,mapId,mode},channel);
    else handoffFpsCall(window,{roomCode,mapId,mode},channel);
  };
  $("#voice").onclick=()=>voice.enableVoice(!voice.state.enabled && !voice.state.pending);
  $("#mode").onclick=()=>voice.setOpenMic(!voice.state.openMic);
  $("#scope").onclick=()=>voice.setChannel(1-voice.state.channel);
  $("#deafen").onclick=()=>voice.setDeafened(!voice.state.deafened);
  $("#list").onclick=()=>{ players.hidden=!players.hidden; renderPlayers(); };
  const mic=$("#ptt");
  listen(mic,"pointerdown",e=>{ mic.setPointerCapture(e.pointerId); touch=true; press(); });
  for (const type of ["pointerup","pointercancel","lostpointercapture"])
    listen(mic,type,()=>{ touch=false; press(); });
  const unsubscribe=net.subscribeComms({onChat:showChat,onWelcome:render,onRoster:render,
    onStatus({state}) { if (state!=="connected") closeChat(false,false); render(); }});
  render(); update();
  return {
    voice,openChat,closeChat,toggleMute:voice.toggleMute,isSpeaking:voice.isSpeaking,
    get typing(){return typing;},
    destroy() {
      if (disposed) return;
      disposed=true; abort.abort(); cancelAnimationFrame(frame); unsubscribe();
      closeChat(false,false); voice.destroy(); host.remove();
    }
  };
}
