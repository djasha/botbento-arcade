// The id is the place in `pads`, three bits wide, which tells both ends what stands there.
// Shared trailer for the 30 Hz snapshots and 60 Hz live frames. The count
// travels in unused header bits. Empty fleets cost nothing on other maps.
export const VEHICLE_BYTES=18, MAX_VEHICLES=6;
export function writeVehicles(view,at,list) {
  for (const v of list) {
    view.setUint8(at++,v.id | (v.kind==="heli"?8:0) | (v.boost?16:0));
    for (const n of [v.x,v.y,v.z,v.yaw*100]) { view.setInt16(at,Math.round(n*100),true); at+=2; }
    view.setInt8(at++,Math.round(v.pitch*100)); view.setInt8(at++,Math.round(v.roll*100));
    view.setInt8(at++,Math.round(v.speed*4));
    view.setUint16(at,v.hp,true); at+=2;
    for (const id of v.seats) view.setUint8(at++,id??255);
  }
  return at;
}
export function readVehicles(view,at,count) {
  if (count>MAX_VEHICLES || at+count*VEHICLE_BYTES>view.byteLength) return null;
  const list=[],used=new Set();
  for (let i=1;i<=count;i++) {
    const flags=view.getUint8(at++),id=flags&7,air=!!(flags&8),hp=view.getUint16(at+11,true);
    if (id!==i || flags>31 || hp>(air?420:500)) return null;
    const seats=[];
    for (let k=0;k<4;k++) {
      const n=view.getUint8(at+13+k);
      if (n===255) seats.push(null);
      else {
        if (!hp || n>100 || used.has(n)) return null;
        seats.push(n); used.add(n);
      }
    }
    list.push({id,kind:air?"heli":"rover",boost:!!(flags&16),hp,seats,
      x:view.getInt16(at,true)/100,y:view.getInt16(at+2,true)/100,z:view.getInt16(at+4,true)/100,
      yaw:view.getInt16(at+6,true)/10000,pitch:view.getInt8(at+8)/100,roll:view.getInt8(at+9)/100,speed:view.getInt8(at+10)/4});
    at+=17;
  }
  return list;
}
