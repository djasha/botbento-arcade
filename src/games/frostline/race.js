export const length = 3000;
export const gates = Array.from({length: 30}, (_, i) => ({
  d: 44 + i * 100, x: [0,-6,4,7,-5,2,-7,5,-3,6][i%10],
  jump: i%4 === 2,
}));
export const radius = difficulty => ({ relaxed: 4.4, standard: 3.35, expert: 2.5 })[difficulty];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function createRace({difficulty="standard", sound=()=>{}, finish=()=>{}}={}) {
  let s;
  function reset() {
    s = {d:0, x:0, vx:0, speed:30, height:0, vy:0, ticks:0, charge:55, combo:0,
      next:0, hits:0, air:0, bonus:0, boosting:false, drifting:false, ended:false};
  }
  reset();
  const score = () => Math.floor(s.d) + s.bonus + s.air*5;
  const seconds = () => Math.ceil((6000-s.ticks)/60);
  function update(dt, input={}) {
    if (s.ended) return;
    s.ticks++;
    s.drifting = !!(input.alt || input.y < 0) && !s.height;
    const tuck = !!input.action && s.charge>0 && !s.drifting;
    if (tuck && !s.boosting) sound("boost");
    s.boosting = tuck;
    if (tuck) s.charge = Math.max(0,s.charge-24*dt);
    const target = s.drifting ? 12 : tuck ? 74 : input.y>0 ? 54 : 36;
    s.speed += (target-s.speed)*dt*(s.drifting ? 4 : 1.7);
    const carve = (input.x||0)*(s.drifting ? 30 : 21);
    s.vx += (carve-s.vx)*dt*(s.height ? 3 : s.drifting ? 13 : 8);
    s.x = clamp(s.x+s.vx*dt,-11,11);
    if (Math.abs(s.x)===11) {
      if (s.vx && Math.abs(s.vx)>5) sound("hit");
      s.vx=0;
      s.speed=Math.min(s.speed,25);
    }
    s.d = Math.min(length,s.d+s.speed*dt);
    if (s.height || s.vy>0) {
      s.vy -= 19*dt;
      s.height = Math.max(0,s.height+s.vy*dt);
      if (s.height) s.air++;
      else { s.vy=0; sound("land"); }
    }
    const gate = gates[s.next];
    if (gate && s.d>=gate.d) {
      s.next++;
      if (Math.abs(s.x-gate.x)<=radius(difficulty)) {
        s.combo=Math.min(5,s.combo+1);
        s.hits++;
        s.bonus+=200*s.combo;
        s.charge=Math.min(100,s.charge+26);
        s.speed+=5;
        sound("coin");
        if (gate.jump) { s.height=1; s.vy=6+s.speed*.105; sound("jump"); }
      } else s.combo=0;
    }
    if (s.d===length || s.ticks>=6000) {
      s.ended=true;
      const won=s.d===length;
      if (won) s.bonus+=50*Math.floor((6000-s.ticks)/60);
      sound(won?"win":"lose");
      finish({score:score(),title:won?"Glacier conquered":"Time’s up",
        detail:Math.floor(s.d)+" m · "+s.hits+"/30 gates · "+(s.air/60).toFixed(1)+" s in air"});
    }
  }
  function status() {
    const gate=gates[s.next];
    const hint=gate?.jump ? "Yellow ramp" : s.combo ? s.combo+"× streak" : "Orange gates";
    return {score:score(), progress:s.d/length, primary:Math.round(s.speed*3.6)+" km/h",
      secondary:Math.ceil(s.charge)+"%", hint:seconds()+"s · "+(s.height?"Airborne":gate?hint:"Finish")};
  }
  return {reset, update, status, inspect:()=>({...s, target:gates[s.next]?.x??0})};
}
