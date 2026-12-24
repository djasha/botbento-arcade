// Seconds in both fixed-step controllers (120 Hz simulation, 30 Hz directory).
export const COYOTE=.095, BUFFER=.11, SLIDE_TIME=.8, SLIDE_COOLDOWN=1.18;
export const slideDrag=(phase,dt)=>Math.exp(-(.34+3.1*phase*phase)*dt);

// Turn carried momentum toward the stick without letting diagonal input add
// speed. Opposite input brakes normally, releasing the stick coasts.
export function steerAir(p,tx,tz,dt,carry) {
  const speed=Math.hypot(p.vx,p.vz), target=Math.hypot(tx,tz);
  const along=p.vx*tx+p.vz*tz;
  if (carry && speed>target && along>=0) {
    const angle=target ? Math.atan2(p.vx*tz-p.vz*tx,along) : 0;
    const turn=Math.max(-2.45*dt,Math.min(2.45*dt,angle));
    const c=Math.cos(turn), s=Math.sin(turn), drag=Math.max(target,speed-1.65*dt)/speed;
    const x=p.vx*c-p.vz*s;
    p.vz=(p.vz*c+p.vx*s)*drag; p.vx=x*drag;
    return;
  }
  const dx=tx-p.vx, dz=tz-p.vz;
  const fraction=Math.min(1,(along<0?24:target?22:12)*dt/(Math.hypot(dx,dz)||1));
  p.vx+=dx*fraction; p.vz+=dz*fraction;
}
