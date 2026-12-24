import { readVehicles, writeVehicles, VEHICLE_BYTES } from "../src/games/blockzero/vehicle-wire.js";
export { writeVehicles, VEHICLE_BYTES };
import { playlists, isBattle } from "../src/games/blockzero/rules.js";
export { playlists as FPS_MODES };
export { arenas as FPS_MAPS } from "../src/games/blockzero/maps/catalog.js";
// Little endian. Reuse DataViews and pass an output object to decodePacket in
// hot paths. Only cold paths use variable text. Comms use a type byte + UTF-8 JSON.
export const MSG_C2S_HELLO = 1, MSG_C2S_INPUT = 2, MSG_C2S_SHOT = 3,
  MSG_C2S_RESUME = 4, MSG_C2S_PING = 5, MSG_C2S_LOADOUT = 6,
  MSG_C2S_CHAT = 7, MSG_C2S_VOICE_STATE = 8, MSG_C2S_VOICE_SIGNAL = 9, MSG_C2S_VOICE_MUTE = 10, MSG_C2S_ABILITY = 11,
  MSG_S2C_CHAT = 20, MSG_S2C_VOICE_STATE = 21, MSG_S2C_VOICE_SIGNAL = 22,
  MSG_S2C_WELCOME = 16, MSG_S2C_SNAPSHOT = 17, MSG_S2C_EVENT = 18, MSG_S2C_PONG = 19;
export const EVENTS = { HIT_CONFIRM:1, HEADSHOT:2, KILL:3, FRAG_EXPLODE:4,
  KILLSTREAK:5, MATCH_END:6, ROSTER_UPDATE:7, LOOT:8, LOADOUT:9, ZONES:10,
  FLASH_DETONATE:11, SMOKE_DEPLOY:12, ABILITY_EVENT:13, RELOAD:14, PROJECTILE:15,
  ASSIST:16, SQUAD_WIPE:17, REDEPLOY_CUT:18, RESURGENCE_DISABLED:19, ARMOR:20,
  SUPPLY_INBOUND:21, SUPPLY_LANDED:22, SUPPLY_CLAIMED:23 };
// What burst, or what is in the air. FRAG_EXPLODE and PROJECTILE carry it as target.
export const BLAST = {frag:0, flash:1, smoke:2, gl40:3, vehicle:4};
// A hit from a blast has no shot to confirm. Its sequence number names the blast instead.
const BLAST_SEQ = 0xffffff00;
export const blastSeq = kind => (BLAST_SEQ | kind)>>>0;
// Bit 7 of the event byte distinguishes grazes without changing the damage
// value, kill headshot boolean, sequence number or frame length.
export const HIT_ZONE = { HEAD:1, TORSO:2, LIMB:4 };
export const hitZoneName = zone => zone===true || zone===HIT_ZONE.HEAD ? "head" : zone===HIT_ZONE.LIMB ? "lower" : "upper";
const LIMB_FLAG = 0x80;
export const KNIFE = 15, GL40 = 16, KESTREL77 = 17, PULSE99 = 18;
export const OPERATORS = [
  {name:"Vex",ability:"Stim Shot",cooldown:18,duration:3},
  {name:"Kira",ability:"Pulse Scan",cooldown:20,duration:4},
  {name:"Brig",ability:"Deployable Cover",cooldown:22,duration:12},
  {name:"Nova",ability:"Blink Dash",cooldown:12,duration:0},
  {name:"Ash",ability:"Cluster Charge",cooldown:20,duration:3},
  {name:"Fang",ability:"Blink Dash",cooldown:12,duration:0,variant:3},
  {name:"Crimson",ability:"Stim Shot",cooldown:18,duration:3,variant:0},
  {name:"Ace",ability:"Pulse Scan",cooldown:20,duration:4,variant:1},
  {name:"Zara",ability:"Pulse Scan",cooldown:20,duration:4,variant:1},
  {name:"Kade",ability:"Blink Dash",cooldown:12,duration:0,variant:3},
  {name:"Nyx",ability:"Stim Shot",cooldown:18,duration:3,variant:0},
  {name:"Riot",ability:"Cluster Charge",cooldown:20,duration:3,variant:4},
  {name:"Tariq",ability:"Deployable Cover",cooldown:22,duration:12,variant:2},
  {name:"Valk",ability:"Pulse Scan",cooldown:20,duration:4,variant:1},
  {name:"Layla",ability:"Pulse Scan",cooldown:20,duration:4,variant:1},
  {name:"Ghost",ability:"Blink Dash",cooldown:12,duration:0,variant:3},
  {name:"Karim",ability:"Deployable Cover",cooldown:22,duration:12,variant:2},
  {name:"Sora",ability:"Stim Shot",cooldown:18,duration:3,variant:0},
  {name:"Dante",ability:"Stim Shot",cooldown:18,duration:3,variant:0},
  {name:"Maya",ability:"Pulse Scan",cooldown:20,duration:4,variant:1},
];
// Seven is coprime to twenty. A full rotation visits every look exactly once.
export const botLook = id => (id * 7 + 1) % OPERATORS.length;
export const validOperator = id => Number.isInteger(id) && id>=0 && id<OPERATORS.length;
export const UTILITY = {frag:0, flash:1, smoke:2};
export const CHAT = {ALL:0, TEAM:1}, VOICE = {TEAM:0, ALL:1};
export const BUTTONS = { fire:1, ads:2, jump:4, sprint:8, crouch:16, reload:32, frag:64, melee:128 };
export const FLAGS = { alive:1, isBot:2, crouch:4, slide:8, ads:16, firing:32, uav:64, stim:128 };
export const TICK_RATE = 30, INPUT_BYTES = 18, SHOT_BYTES = 34, HEADER_BYTES = 18,
  ENTITY_BYTES = 28, MAX_PLAYERS = 100, MAX_FRAME = 4096;
const encoder = new TextEncoder(), decoder = new TextDecoder("utf-8", { fatal:true });
const angle = a => Math.round(Math.atan2(Math.sin(a),Math.cos(a))*10000);
const axis = a => Math.round(Math.max(-1,Math.min(1,a || 0))*127);
export const validToken = s => typeof s === "string" && /^[a-f0-9]{32}$/.test(s);
// Matches Gunsmith packBuild: three bits each for optic, muzzle, underbarrel,
// magazine. Muzzle 4, the heavy barrel, fits only the launcher. Wire slot 4 always selects the equipped secondary (ID 4, 5 or 8).
export function validAttachments(id,bits) {
  if (!Number.isInteger(bits) || bits<0 || bits>0xfff) return false;
  const optic=bits&7, muzzle=bits>>3&7, grip=bits>>6&7, mag=bits>>9;
  if (optic>4 || muzzle>3+(id===GL40) || grip>3 || mag>2) return false;
  switch (id) {
    case 0: case 1: case 6: case 9: case 10: case 11: case PULSE99: return true;
    case 12: return muzzle===0;
    case KNIFE: return bits===0;
    case GL40: return optic<3 && (muzzle===0 || muzzle===4) && mag!==1;
    case 2: case 13: return optic<2 && muzzle!==2;
    case 3: case 7: case 14: case KESTREL77: return grip!==3;
    case 4: case 8: return optic<2 && (grip===0 || grip===3);
    case 5: return optic<3;
    default: return false;
  }
}
const primarySlot = id => Number.isInteger(id) && ((id>=0 && id<=3) || id===6 || id===7 || (id>=9 && id<=PULSE99));
const weaponSlot = id => primarySlot(id) || id===4;
export function validBuild(primary,secondary,attachments,secondaryAttachments=0) {
  return primarySlot(primary) && (secondary===4 || secondary===5 || secondary===8) &&
    validAttachments(primary,attachments) && validAttachments(secondary,secondaryAttachments);
}
export function writeInput(v,p) {
  v.setUint8(0,MSG_C2S_INPUT);
  v.setUint32(1,p.seq,true); v.setUint32(5,p.clientTick,true);
  v.setInt8(9,axis(p.moveX)); v.setInt8(10,axis(p.moveZ));
  v.setInt16(11,angle(p.yaw),true); v.setInt16(13,angle(p.pitch),true);
  v.setUint8(15,p.buttons); v.setUint8(16,p.weaponSlot); v.setUint8(17,(p.utility??0) | (p.vehicle<<2));
  return INPUT_BYTES;
}
export function writeShot(v,p) {
  v.setUint8(0,MSG_C2S_SHOT);
  v.setUint32(1,p.seq,true); v.setUint32(5,p.renderTick,true);
  v.setFloat32(9,p.ox,true); v.setFloat32(13,p.oy,true); v.setFloat32(17,p.oz,true);
  v.setFloat32(21,p.dx,true); v.setFloat32(25,p.dy,true); v.setFloat32(29,p.dz,true);
  v.setUint8(33,p.weaponSlot);
  return SHOT_BYTES;
}
export function writeHeader(v,p,ackSeq,count) {
  v.setUint8(0,MSG_S2C_SNAPSHOT);
  v.setUint32(1,p.serverTick,true); v.setUint32(5,ackSeq,true);
  v.setUint16(9,p.timeLeftSec,true); v.setUint16(11,p.alphaScore,true);
  v.setUint16(13,p.bravoScore,true); v.setUint8(15,p.hardpointIdx);
  v.setUint8(16,p.hardpointOwner | (p.vehicles?.length<<4)); v.setUint8(17,count);
}
// Byte 26 packs loot tier (bits 0–1) and operator (bits 2–4). Byte 27 is ammo.
export function writeEntity(v,i,p) {
  v.setUint8(i,p.id); v.setUint8(i+1,p.team); v.setUint8(i+2,p.flags); v.setUint8(i+3,p.weapon);
  v.setUint8(i+4,p.hp);
  v.setFloat32(i+5,p.x,true); v.setFloat32(i+9,p.y,true); v.setFloat32(i+13,p.z,true);
  v.setInt16(i+17,angle(p.yaw),true); v.setInt16(i+19,angle(p.pitch),true);
  v.setUint16(i+21,p.kills,true); v.setUint16(i+23,p.deaths,true);
  v.setUint8(i+25,p.streak); v.setUint8(i+26,p.tier | (p.operatorId<<2)); v.setUint8(i+27,p.ammo);
}
// Legacy BR frames have just XYZ. The extension keeps global counts and
// private redeploy/award state accurate even on interest-culled frames.
export const RING_BYTES=24;
// Optional BR suffix before the vehicle block. The server's reachable ground
// nodes have integral X/Z. Locations use centimetres, ages use server ticks.
// A status byte of 0 means falling, 255 ready, otherwise the claiming seat.
const DROP_BYTES=10;
export const MAX_DROP_BYTES=1+3*DROP_BYTES;
export function writeDrops(v,i,drops,p,t) {
  if (!drops?.length) return i;
  const field=p?.boostEnd>t ? p.fieldDrop.id | (p.shieldEnd>t?8:0) | (p.grenade<<4) :
    p?.ring?.fieldId ? p.ring.fieldId | (p.ring.shield?8:0) | (p.ring.grenades<<4) : 0;
  v.setUint8(i++,field);
  for (let j=0;j<drops.length;j++,i+=DROP_BYTES) {
    const d=drops[j];
    v.setUint8(i,d.id);
    v.setUint8(i+1,d.owner??(d.state==="ready"?255:0));
    v.setInt16(i+2,Math.round(d.x*100),true);
    v.setInt16(i+4,Math.round(d.groundY*100),true);
    v.setInt16(i+6,Math.round(d.z*100),true);
    v.setUint16(i+8,Math.round(d.age*TICK_RATE),true);
  }
  return i;
}
function readDrops(v,i,n,r) {
  const count=(n-i-1)/DROP_BYTES;
  if (!Number.isInteger(count) || count<1 || count>3) return false;
  const flags=v.getUint8(i++);
  if (flags>47 || flags && !(flags&7)) return false;
  r.fieldId=flags&7; r.shield=!!(flags&8); r.grenades=flags>>4;
  const drops=r.drops??=[];
  drops.length=count;
  let ids=0;
  for (let j=0;j<count;j++,i+=DROP_BYTES) {
    const d=drops[j]??={}, id=v.getUint8(i), status=v.getUint8(i+1);
    if (!id || id>4 || ids&(1<<id) || status>MAX_PLAYERS && status!==255 ||
        id===r.fieldId && (!status || status===255)) return false;
    ids|=1<<id;
    d.id=id; d.state=!status?"falling":status===255?"ready":"claimed";
    d.owner=d.state==="claimed"?status:null;
    d.x=v.getInt16(i+2,true)/100; d.groundY=v.getInt16(i+4,true)/100; d.z=v.getInt16(i+6,true)/100;
    d.age=v.getUint16(i+8,true)/TICK_RATE;
    d.y=d.groundY+(status?0:Math.max(0,55-9.5*d.age));
  }
  return !r.fieldId || !!(ids&(1<<r.fieldId));
}
// The two team scores of the header mean nothing in a battle. There they carry what
// older clients cannot know, below a marker bit: the true phase (their byte stops
// at four), whether the gas is closing, seconds until it does or, in the warmup,
// the number of seats. Then warmup and drop shield in tenths of a second.
const STAGED=0x8000;
export function writeRing(v,i,ring,p,t=0) {
  v.setFloat32(i,ring.x,true); v.setFloat32(i+4,ring.z,true); v.setFloat32(i+8,ring.radius,true);
  if (!ring.phase) return 12;
  if (ring.hold!==undefined) {
    const more=ring.warmup>0?ring.capacity??0:ring.hold;
    v.setUint16(11,STAGED | Math.min(2047,more)<<4 | (ring.closing?8:0) | ring.phase,true);
    v.setUint8(13,Math.min(255,Math.ceil((ring.warmup||0)*10)));
    v.setUint8(14,Math.min(255,Math.ceil((p ? Math.max(0,(p.dropEnd||0)-t)/TICK_RATE : ring.dropShield||0)*10)));
  }
  v.setUint8(i+12,Math.min(4,ring.phase)); v.setUint8(i+13,Number(ring.active));
  v.setUint8(i+14,ring.alive); v.setUint8(i+15,ring.squads);
  v.setUint16(i+16,ring.left,true);
  v.setUint16(i+18,p ? Math.max(0,p.redeployAt-t) : ring.waitTicks,true);
  v.setUint16(i+20,p?.score??ring.score,true);
  v.setUint8(i+22,p?.assists??ring.assists); v.setUint8(i+23,ring.squadSize);
  return RING_BYTES;
}
export function writeEvent(v,p) {
  v.setUint8(0,MSG_S2C_EVENT); v.setUint8(1,p.event | (p.zone===HIT_ZONE.LIMB ? LIMB_FLAG : 0));
  v.setUint8(2,p.actor); v.setUint8(3,p.target);
  v.setUint16(4,p.value,true); v.setUint32(6,p.seq,true);
  if (!positionEvent(p.event)) return 10;
  v.setFloat32(10,p.x,true); v.setFloat32(14,p.y,true); v.setFloat32(18,p.z,true);
  if (p.event===EVENTS.ABILITY_EVENT) {
    const id=p.operatorId??0;
    v.setUint8(3,id); v.setUint16(4,OPERATORS[id]?.cooldown,true);
    v.setFloat32(22,p.yaw??0,true); v.setFloat32(26,p.duration??OPERATORS[id]?.duration,true);
    return 30;
  }
  if (p.event===EVENTS.PROJECTILE) {
    v.setFloat32(22,p.vx||0,true); v.setFloat32(26,p.vy||0,true); v.setFloat32(30,p.vz||0,true);
    return 34;
  }
  if (p.event!==EVENTS.SMOKE_DEPLOY) return 22;
  v.setFloat32(22,p.radius??5.2,true); v.setFloat32(26,p.duration??14,true);
  return 30;
}

const positionEvent = event => event===EVENTS.FRAG_EXPLODE || event===EVENTS.FLASH_DETONATE ||
  event===EVENTS.SMOKE_DEPLOY || event===EVENTS.ABILITY_EVENT || event===EVENTS.PROJECTILE;
const bit = n => n===0 || n===1;
const peerId = n => Number.isInteger(n) && n>0 && n<=MAX_PLAYERS+16;
export function cleanChat(text) {
  if (typeof text!=="string") return "";
  return Array.from(text.replace(/[<>\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069]/gu,"").trim()).slice(0,180).join("");
}
// Project onto known fields. Never forward client-supplied identities or reuse
// a previous input's properties when decoding the cold, variable-size messages.
function commsPacket(type,v) {
  const data=JSON.parse(decoder.decode(new Uint8Array(v.buffer,v.byteOffset+1,v.byteLength-1)));
  if (!data || typeof data!=="object" || Array.isArray(data)) return null;
  const {channel,enabled,speaking,senderId,senderTeam,targetId,kind,payload,version}=data;
  switch (type) {
    case MSG_C2S_CHAT: case MSG_S2C_CHAT: {
      if (!bit(channel) || typeof data.text!=="string") return null;
      const text=cleanChat(data.text);
      if (type===MSG_C2S_CHAT) return {type,channel,text};
      if (!peerId(senderId) || !(Number.isInteger(senderTeam) && senderTeam>=0 && senderTeam<=MAX_PLAYERS) || !Number.isSafeInteger(data.ts)) return null;
      return {type,channel,text,senderId,senderTeam,senderName:cleanChat(data.senderName),ts:data.ts};
    }
    case MSG_C2S_VOICE_STATE: case MSG_S2C_VOICE_STATE: {
      if (!bit(enabled) || !bit(channel) || !bit(speaking) || speaking>enabled) return null;
      if (type===MSG_C2S_VOICE_STATE) return {type,enabled,channel,speaking};
      const {canSend,canReceive,self}=data;
      if (!peerId(senderId) || !bit(canSend) || !bit(canReceive) || !bit(self) || !Number.isSafeInteger(version)) return null;
      return {type,enabled,channel,speaking,senderId,senderTeam,canSend,canReceive,self,version};
    }
    case MSG_C2S_VOICE_MUTE:
      return peerId(targetId) && bit(data.muted) ? {type,targetId,muted:data.muted} : null;
    case MSG_C2S_VOICE_SIGNAL: case MSG_S2C_VOICE_SIGNAL: {
      const outgoing=type===MSG_C2S_VOICE_SIGNAL;
      if (!peerId(outgoing?targetId:senderId) || !payload || typeof payload!=="object" ||
          (version!==undefined && !Number.isSafeInteger(version))) return null;
      const packet=outgoing?{type,targetId,kind}:{type,senderId,kind};
      if (version!==undefined) packet.version=version;
      if (kind==="ice") {
        const {candidate,sdpMid,sdpMLineIndex,usernameFragment}=payload;
        if (typeof candidate!=="string" || candidate.length>1024 ||
            (sdpMid!=null && typeof sdpMid!=="string") ||
            (sdpMLineIndex!=null && !Number.isInteger(sdpMLineIndex)) ||
            (usernameFragment!=null && typeof usernameFragment!=="string")) return null;
        packet.payload={candidate,sdpMid,sdpMLineIndex,usernameFragment};
      } else {
        if ((kind!=="offer" && kind!=="answer") || payload.type!==kind ||
            typeof payload.sdp!=="string" || !payload.sdp || /\0/.test(payload.sdp)) return null;
        packet.payload={type:kind,sdp:payload.sdp};
      }
      return packet;
    }
    default: return null;
  }
}

// Convenience allocator for cold messages, tests and tools.
export function encodePacket(p) {
  if ((p.type>=MSG_C2S_CHAT && p.type<=MSG_C2S_VOICE_MUTE) ||
      (p.type>=MSG_S2C_CHAT && p.type<=MSG_S2C_VOICE_SIGNAL)) {
    const {type,...body}=p;
    const bytes=encoder.encode(JSON.stringify(body));
    if (bytes.length>=MAX_FRAME) throw new RangeError("Comms packet too large");
    const frame=new Uint8Array(bytes.length+1);
    frame[0]=type; frame.set(bytes,1);
    return frame.buffer;
  }
  const buf = new ArrayBuffer(MAX_FRAME), v = new DataView(buf);
  let i = 1;
  function str(s,max) {
    const dest = new Uint8Array(buf,i+1,max);
    const {written} = encoder.encodeInto(String(s ?? ""),dest);
    v.setUint8(i,written); i += written+1;
  }
  function roster() {
    v.setUint8(i++,p.roster.length);
    for (const entry of p.roster) { v.setUint8(i++,entry.id); str(entry.name,20); }
  }
  v.setUint8(0,p.type);
  switch (p.type) {
    case MSG_C2S_ABILITY: break;
    case MSG_C2S_INPUT: i = writeInput(v,p); break;
    case MSG_C2S_SHOT: i = writeShot(v,p); break;
    case MSG_C2S_RESUME: str(p.resumeToken,32); break;
    case MSG_C2S_PING: case MSG_S2C_PONG: v.setUint32(1,p.timestamp,true); i=5; break;
    case MSG_C2S_HELLO: case MSG_C2S_LOADOUT:
      v.setUint8(i++,p.primary ?? (primarySlot(p.weaponSlot) ? p.weaponSlot : 0));
      v.setUint8(i++,p.secondary ?? 4); v.setUint16(i,p.attachments ?? 0,true); i+=2;
      v.setUint16(i,p.secondaryAttachments ?? 0,true); i+=2;
      if (p.type === MSG_C2S_HELLO) {
        v.setUint8(i++,p.team); v.setUint8(i++,p.weaponSlot??p.primary??0); v.setUint8(i++,Number(p.spectate));
        str(p.name || "Player",20);
      }
      // Missing trailing operator on legacy packets means Vex.
      if (p.operatorId!==undefined || p.squadSize!==undefined) v.setUint8(i++,p.operatorId??0);
      if (p.type===MSG_C2S_HELLO && p.squadSize!==undefined) {
        v.setUint8(i++,255); v.setUint8(i++,p.squadSize); v.setUint8(i++,p.combatants);
      }
      // New directory clients always send the operator. Legacy clients keep
      // their original ring length unless they advertise support on entry.
      if (p.type===MSG_C2S_HELLO && p.operatorId!==undefined && p.supplies!==false) str("SD",2);
      break;
    case MSG_S2C_WELCOME:
      v.setUint8(1,p.playerId); v.setUint8(2,p.team); v.setUint32(3,p.serverTick,true);
      v.setUint8(7,TICK_RATE); i=8;
      str(p.mapId,16); str(p.mode,12); str(p.roomCode,64); str(p.resumeToken,32); roster();
      break;
    case MSG_S2C_SNAPSHOT:
      writeHeader(v,p,p.ackSeq,p.combatants.length); i=HEADER_BYTES;
      for (const c of p.combatants) { writeEntity(v,i,c); i+=ENTITY_BYTES; }
      if (p.ring) {
        i+=writeRing(v,i,p.ring);
        i=writeDrops(v,i,p.ring.drops,p,p.serverTick);
      }
      if (p.vehicles) i=writeVehicles(v,i,p.vehicles);
      break;
    case MSG_S2C_EVENT:
      i=writeEvent(v,p);
      if (p.event === EVENTS.ROSTER_UPDATE) roster();
      break;
    default: throw new TypeError("Unknown FPS packet");
  }
  return buf.slice(0,i);
}

function strings(v,p,i) {
  function str(max) {
    const n=v.getUint8(i++);
    if (n>max || i+n>v.byteLength) throw new RangeError();
    const s=decoder.decode(new Uint8Array(v.buffer,v.byteOffset+i,n));
    i+=n;
    if (/[\x00-\x1f\x7f]/.test(s)) throw new TypeError();
    return s;
  }
  if (p.type===MSG_C2S_HELLO) {
    p.name=str(20);
    p.operatorId=i<v.byteLength?v.getUint8(i++):0;
    if (!p.name.trim() || !validOperator(p.operatorId)) return null;
    if (i<v.byteLength && v.getUint8(i)===255) {
      i++; p.squadSize=v.getUint8(i++); p.combatants=v.getUint8(i++);
      if (p.squadSize<1 || p.squadSize>4 || p.combatants<40 || p.combatants>100) return null;
    }
    // Recognize the supply capability and discard the optional legacy handle.
    p.supplies=i<v.byteLength && str(48)==="SD";
    if (p.supplies && i<v.byteLength) str(48);
  } else if (p.type===MSG_C2S_RESUME) {
    p.resumeToken=str(32);
    if (!validToken(p.resumeToken)) return null;
  } else {
    if (p.type===MSG_S2C_WELCOME) {
      p.mapId=str(16); p.mode=str(12); p.roomCode=str(64); p.resumeToken=str(32);
      if (!p.mapId || !playlists.includes(p.mode) || p.team>(isBattle(p.mode)?MAX_PLAYERS:2) || !p.roomCode || (p.playerId ? !validToken(p.resumeToken) : p.resumeToken)) return null;
    }
    const count=v.getUint8(i++);
    if (count>MAX_PLAYERS) return null;
    p.roster=[];
    const ids=new Set();
    for (let j=0;j<count;j++) {
      const id=v.getUint8(i++), name=str(20);
      if (!id || id>MAX_PLAYERS || ids.has(id) || !name) return null;
      ids.add(id); p.roster.push({id,name});
    }
  }
  return i===v.byteLength ? p : null;
}
const validXYZ = (x,y,z) => Math.abs(x)<=10000 && Math.abs(y)<=10000 && Math.abs(z)<=10000;
function snapshot(v,p,n) {
  if (n<HEADER_BYTES) return null;
  const count=v.getUint8(17), end=HEADER_BYTES+ENTITY_BYTES*count;
  const fleet=v.getUint8(16)>>4;
  if (fleet) {
    n-=fleet*VEHICLE_BYTES;
    if (n<end || !(p.vehicles=readVehicles(v,n,fleet))) return null;
  } else if (p.vehicles) delete p.vehicles;
  if (count>MAX_PLAYERS || (n!==end && n!==end+12 && n<end+RING_BYTES)) return null;
  p.serverTick=v.getUint32(1,true); p.ackSeq=v.getUint32(5,true);
  p.timeLeftSec=v.getUint16(9,true); p.alphaScore=v.getUint16(11,true); p.bravoScore=v.getUint16(13,true);
  p.hardpointIdx=v.getUint8(15); p.hardpointOwner=v.getUint8(16)&15;
  if (p.hardpointOwner>2 || p.hardpointIdx>4) return null;
  p.combatants ??= [];
  p.combatants.length=count;
  let a=0,b=0,c=0,d=0;
  for (let j=0,i=HEADER_BYTES;j<count;j++,i+=ENTITY_BYTES) {
    const e=p.combatants[j] ??= {};
    e.id=v.getUint8(i); e.team=v.getUint8(i+1); e.flags=v.getUint8(i+2); e.weapon=v.getUint8(i+3);
    e.hp=v.getUint8(i+4); e.x=v.getFloat32(i+5,true); e.y=v.getFloat32(i+9,true); e.z=v.getFloat32(i+13,true);
    e.yaw=v.getInt16(i+17,true)/10000; e.pitch=v.getInt16(i+19,true)/10000;
    e.kills=v.getUint16(i+21,true); e.deaths=v.getUint16(i+23,true);
    e.streak=v.getUint8(i+25); e.tier=v.getUint8(i+26)&3; e.operatorId=v.getUint8(i+26)>>2; e.ammo=v.getUint8(i+27);
    if (!e.id || e.id>MAX_PLAYERS || e.team>(n>end?MAX_PLAYERS:2) || !weaponSlot(e.weapon) || e.hp>150 ||
        !validOperator(e.operatorId) || Math.abs(e.yaw)>3.1416 || Math.abs(e.pitch)>1.5708 || !validXYZ(e.x,e.y,e.z)) return null;
    const mask=1<<e.id, group=e.id>>5;
    if ((group===0?a:group===1?b:group===2?c:d)&mask) return null;
    if (!group) a|=mask; else if (group===1) b|=mask; else if (group===2) c|=mask; else d|=mask;
  }
  if (n>end) {
    const r=p.ring ??= {};
    r.x=v.getFloat32(end,true); r.z=v.getFloat32(end+4,true); r.radius=v.getFloat32(end+8,true);
    if (!validXYZ(r.x,r.radius,r.z) || r.radius<0) return null;
    if (n>=end+RING_BYTES) {
      if (n>end+RING_BYTES) {
        if (!readDrops(v,end+RING_BYTES,n,r)) return null;
      } else if (r.drops) { delete r.drops; delete r.fieldId; delete r.shield; delete r.grenades; }
      r.phase=v.getUint8(end+12); r.active=!!v.getUint8(end+13);
      r.alive=v.getUint8(end+14); r.squads=v.getUint8(end+15);
      r.left=v.getUint16(end+16,true); r.waitTicks=v.getUint16(end+18,true);
      r.score=v.getUint16(end+20,true); r.assists=v.getUint8(end+22); r.squadSize=v.getUint8(end+23);
      if (r.phase<1 || r.phase>4 || r.active && r.phase===4 || r.alive>MAX_PLAYERS ||
          r.squads>r.alive || r.waitTicks>20*TICK_RATE || r.squadSize<1 || r.squadSize>4) return null;
      if (p.alphaScore&STAGED) {
        const phase=p.alphaScore&7, more=p.alphaScore>>4&2047;
        if (Math.min(4,phase)!==r.phase) return null;
        r.phase=phase; r.closing=!!(p.alphaScore&8);
        r.warmup=(p.bravoScore&255)/10; r.dropShield=(p.bravoScore>>8)/10;
        r.hold=r.warmup?0:more; r.capacity=r.warmup?more:0;
        p.alphaScore=p.bravoScore=0;
      } else if (r.hold!==undefined) delete r.hold, delete r.closing, delete r.warmup, delete r.dropShield, delete r.capacity;
    } else if (r.phase) p.ring={x:r.x,z:r.z,radius:r.radius};
  } else p.ring=null;
  return p;
}
export function decodePacket(data,p={}) {
  try {
    const v=data instanceof DataView ? data : data instanceof ArrayBuffer ? new DataView(data) :
      ArrayBuffer.isView(data) ? new DataView(data.buffer,data.byteOffset,data.byteLength) : null;
    if (!v || !v.byteLength || v.byteLength>MAX_FRAME) return null;
    const n=v.byteLength;
    p.type=v.getUint8(0);
    switch (p.type) {
      case MSG_C2S_CHAT: case MSG_S2C_CHAT: case MSG_C2S_VOICE_STATE: case MSG_S2C_VOICE_STATE:
      case MSG_C2S_VOICE_SIGNAL: case MSG_S2C_VOICE_SIGNAL: case MSG_C2S_VOICE_MUTE:
        return commsPacket(p.type,v);
      case MSG_C2S_ABILITY: return n===1?p:null;
      case MSG_C2S_INPUT:
        if (n!==INPUT_BYTES) return null;
        const mode=v.getUint8(17);
        // High bit requests a supply. Never combine it with a seat change.
        if ((mode&3)>UTILITY.smoke || (mode>>2>6 && (mode&252)!==128)) return null;
        if (mode>>2) p.vehicle=mode>>2;
        else if (p.vehicle) delete p.vehicle;
        if (mode&3) p.utility=mode&3;
        else if (p.utility) delete p.utility;
        p.seq=v.getUint32(1,true); p.clientTick=v.getUint32(5,true);
        p.moveX=v.getInt8(9)/127; p.moveZ=v.getInt8(10)/127;
        p.yaw=v.getInt16(11,true)/10000; p.pitch=v.getInt16(13,true)/10000;
        p.buttons=v.getUint8(15); p.weaponSlot=v.getUint8(16);
        return p.moveX>=-1 && p.moveZ>=-1 && Math.abs(p.yaw)<=3.1416 &&
          Math.abs(p.pitch)<=1.5708 && weaponSlot(p.weaponSlot) ? p : null;
      case MSG_C2S_SHOT:
        if (n!==SHOT_BYTES) return null;
        p.seq=v.getUint32(1,true); p.renderTick=v.getUint32(5,true);
        p.ox=v.getFloat32(9,true); p.oy=v.getFloat32(13,true); p.oz=v.getFloat32(17,true);
        p.dx=v.getFloat32(21,true); p.dy=v.getFloat32(25,true); p.dz=v.getFloat32(29,true);
        p.weaponSlot=v.getUint8(33);
        return weaponSlot(p.weaponSlot) && validXYZ(p.ox,p.oy,p.oz) &&
          Math.abs(p.dx*p.dx+p.dy*p.dy+p.dz*p.dz-1)<.005 ? p : null;
      case MSG_C2S_RESUME: return strings(v,p,1);
      case MSG_C2S_PING: case MSG_S2C_PONG:
        if (n!==5) return null;
        p.timestamp=v.getUint32(1,true); return p;
      case MSG_C2S_HELLO: case MSG_C2S_LOADOUT:
        if (n<7) return null;
        p.primary=v.getUint8(1); p.secondary=v.getUint8(2); p.attachments=v.getUint16(3,true);
        p.secondaryAttachments=v.getUint16(5,true);
        if (!validBuild(p.primary,p.secondary,p.attachments,p.secondaryAttachments)) return null;
        if (p.type===MSG_C2S_LOADOUT) {
          p.operatorId=n===8?v.getUint8(7):0;
          return n<=8 && validOperator(p.operatorId)?p:null;
        }
        if (n<11) return null;
        p.team=v.getUint8(7); p.weaponSlot=v.getUint8(8); p.spectate=v.getUint8(9);
        return p.team<=2 && p.spectate<=1 && (p.weaponSlot===p.primary || p.weaponSlot===4) ? strings(v,p,10) : null;
      case MSG_S2C_WELCOME:
        if (n<8) return null;
        p.playerId=v.getUint8(1); p.team=v.getUint8(2); p.serverTick=v.getUint32(3,true); p.tickRate=v.getUint8(7);
        return p.playerId<=100 && p.tickRate===TICK_RATE ? strings(v,p,8) : null;
      case MSG_S2C_SNAPSHOT: return snapshot(v,p,n);
      case MSG_S2C_EVENT:
        if (n<10) return null;
        p.event=v.getUint8(1); p.actor=v.getUint8(2); p.target=v.getUint8(3);
        p.value=v.getUint16(4,true); p.seq=v.getUint32(6,true);
        const limb=(p.event & LIMB_FLAG)!==0;
        p.event&=~LIMB_FLAG;
        if (limb && p.event!==EVENTS.HIT_CONFIRM && p.event!==EVENTS.KILL) return null;
        if (p.event===EVENTS.KILL) {
          p.first=!!(p.value&2); p.slide=!!(p.value&4); p.long=!!(p.value&8); p.air=!!(p.value&16);
          p.streak=p.value>>>5; p.value&=1;
        }
        if (p.event===EVENTS.HIT_CONFIRM || p.event===EVENTS.HEADSHOT || p.event===EVENTS.KILL) {
          const head=p.event===EVENTS.HEADSHOT || (p.event===EVENTS.KILL && p.value);
          if (limb && head) return null;
          p.zone=limb?HIT_ZONE.LIMB:head?HIT_ZONE.HEAD:HIT_ZONE.TORSO;
          if (p.seq>=BLAST_SEQ) p.blast=p.seq&255; else delete p.blast;
        } else { if (p.zone) delete p.zone; delete p.blast; }
        if (p.event<1 || p.event>EVENTS.SUPPLY_CLAIMED || p.actor>100 || p.target>100) return null;
        if (p.event===EVENTS.ROSTER_UPDATE) return strings(v,p,10);
        if (p.event===EVENTS.LOADOUT) {
          p.operatorId=p.seq>>>20;
          if (!validOperator(p.operatorId)) return null;
        }
        if (!positionEvent(p.event)) return n===10?p:null;
        if (p.event===EVENTS.ABILITY_EVENT) {
          if (n!==30 || !validOperator(p.target)) return null;
          p.operatorId=p.target; p.cooldown=p.value; p.yaw=v.getFloat32(22,true); p.duration=v.getFloat32(26,true);
          if (!(Math.abs(p.yaw)<=3.1417 && p.duration>=0 && p.duration<=12)) return null;
        } else if (p.event===EVENTS.SMOKE_DEPLOY) {
          if (n!==30) return null;
          p.radius=v.getFloat32(22,true); p.duration=v.getFloat32(26,true);
          if (!(p.radius>0 && p.radius<=100 && p.duration>0 && p.duration<=60)) return null;
        } else if (p.event===EVENTS.PROJECTILE) {
          if (n!==34 || p.target>BLAST.gl40) return null;
          p.vx=v.getFloat32(22,true); p.vy=v.getFloat32(26,true); p.vz=v.getFloat32(30,true);
          if (!(Math.hypot(p.vx,p.vy,p.vz)<=200)) return null;
        } else if (n!==22) return null;
        p.x=v.getFloat32(10,true); p.y=v.getFloat32(14,true); p.z=v.getFloat32(18,true);
        return validXYZ(p.x,p.y,p.z)?p:null;
      default: return null;
    }
  } catch { return null; } // Invalid UTF-8, truncated strings or detached buffers.
}
