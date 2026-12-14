import course from "./course.json" with { type: "json" };

export const LENGTH = 6000;
export const WIDTH = 22;
export const CUES = ["Skim the mirror, hold gold", "Thread the red towers", "Cross under the rings"];
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const gates = course.gates.map(([d, blue, gold]) => ({d, blue, gold}));
export const courses = course.sectors;

const levels = {
  relaxed: { blue: 7.3, gold: 4.95, cruise: 82, drain: 12, pace: 83 },
  standard: { blue: 6.3, gold: 3.95, cruise: 92, drain: 16, pace: 96 },
  expert: { blue: 5.15, gold: 3.05, cruise: 99, drain: 19, pace: 110 },
};

// Drift across the salt channels. Competitors race to the line even when the
// player is braking. Vehicles in a private room never steer another player's craft.
function newOpponent(index) {
  return { index, x: [-8.5, 8, -2][index], d: [8, 17, 38][index], speed: 69 + index * 3, pass: false, end: false };
}

export function createIonRace({difficulty, finish = () => {}, sound = () => {}} = {}) {
  const level = levels[difficulty] ?? levels.standard;
  const s = {};
  const points = () => Math.floor(s.d) + s.bonus;
  function reset() {
    Object.assign(s, {
      d:0, x:0, vx:0, time:0, speed:67, charge:62, chain:0, lastGold:0, next:0, gold:0, hits:0,
      bonus:0, rank:4, done:false, boosting:false, beam:0, flash:0, bump:0, miss:0,
      callout:"", show:0, sector:0, drafting:false, rivals:[0,1,2].map(newOpponent),
    });
  }
  reset();
  function announce(text,event,duration=1.2) {
    s.callout=text;s.show=duration;sound(event);
  }
  function through(gate,x) {
    s.next++;
    if (Math.abs(x - gate.gold) <= level.gold) {
      const side = Math.sign(gate.gold);
      const swap = s.chain>0 && side!==s.lastGold;
      s.chain=Math.min(5,s.chain+1);s.lastGold=side;
      const gain=400*s.chain*(swap?2:1);
      s.bonus+=gain;s.gold++;s.hits++;
      s.charge=Math.min(100,s.charge+18);
      s.beam=1;s.flash=.42;
      announce((swap?"Crossover":"Gold")+" ×"+s.chain+"  +"+gain,"coin");
    } else {
      s.chain=0;s.lastGold=0;
      if (Math.abs(x - gate.blue) <= level.blue) {
        s.hits++;s.bonus+=250;s.beam=-1;s.flash=.36;
        s.charge=Math.min(100,s.charge+33);
        announce("Blue  +250  ·  Charge up","chime");
      } else {
        s.miss=.35;
        announce("Missed  ·  Take the next gate","land",.85);
      }
    }
  }
  function update(dt,input={}) {
    if(s.done||!(dt>0))return;
    const startX=s.x,startD=s.d;
    s.time+=dt;
    for(const key of ["show","bump","flash","miss"])s[key]=Math.max(0,s[key]-dt);
    s.drafting=s.rivals.some(r=>r.d>s.d+6 && r.d<s.d+38 && Math.abs(r.x-s.x)<3.8 && !r.end);
    const brake=input.alt||input.y<0;
    const old=s.boosting;
    s.boosting=!brake && !!input.action && s.charge>(old ? .01 : 4);
    if(s.boosting&&!old)sound("boost");
    s.charge=clamp(s.charge+dt*(s.boosting?-level.drain:s.drafting?10:1.6),0,100);
    const target=brake?50:s.boosting?142:input.y>0?111:level.cruise;
    s.speed+=(target-s.speed)*Math.min(1,dt*(brake?5.6:2.7));
    s.vx+=((input.x||0)*27-s.vx)*Math.min(1,dt*7.5);
    s.x+=s.vx*dt;
    if(Math.abs(s.x)>WIDTH) {
      const side=Math.sign(s.x);
      s.x=side*(WIDTH-.35);s.vx=-side*10;
      if(!s.bump){
        s.bump=.68;s.chain=0;s.lastGold=0;s.speed=Math.max(45,s.speed*.69);
        announce("Bank scrape  ·  Steer inside","hit",.9);
      }
    }
    const travel=s.speed*dt;
    s.d=Math.min(LENGTH,startD+travel);
    s.sector=Math.min(2,Math.floor(s.d/2000));
    while(s.next<gates.length && gates[s.next].d<=s.d){
      const gate=gates[s.next];
      const fraction=clamp((gate.d-startD)/travel,0,1);
      through(gate,startX+(s.x-startX)*fraction);
    }
    // Compare crossings within this tick. A photo finish can be closer
    // than two metres, which is less than one boosted frame of travel.
    const finishTick=s.d===LENGTH?(LENGTH-startD)/travel:Infinity;
    let ahead=0;
    for(const r of s.rivals){
      if(r.end){ahead++;continue;}
      const i=r.index;
      const goal=level.pace+(i-1)*7.5 + 8*Math.sin(s.time*.73+i*2) + 3*Math.sin(s.time*2.1+i);
      r.speed+=(goal-r.speed)*dt*1.7;
      const rivalTick=(LENGTH-r.d)/(r.speed*dt);
      r.d+=r.speed*dt;
      if(s.d===LENGTH?rivalTick<finishTick:r.d>s.d)ahead++;
      r.x=[-10,10,0][i]+3.8*Math.sin(r.d*.006+i*4)+1.1*Math.cos(r.d*.017+i*3);
      // The packs pass on the inside. A rider moving into an occupied line
      // is nudged away from the hull. Avoid score farming on repeated passes.
      const dz=s.d-r.d,dx=s.x-r.x;
      if(Math.abs(dz)<4.7&&Math.abs(dx)<3.85&&!s.bump){
        const side=dx===0?(r.x<0?1:-1):Math.sign(dx);
        s.x=clamp(r.x+side*3.88,-WIDTH,WIDTH);s.vx=side*10;
        s.speed=Math.max(46,s.speed*.86);s.bump=.5;
        announce("Wake turbulence","hit",.73);
      }
      if(dz>5 && !r.pass){
        r.pass=true;s.bonus+=350;
        if(s.show<.18)announce("Clean pass  +350","chime",.82);
      }
      if(r.d>=LENGTH)r.end=true;
    }
    s.rank=1+ahead;
    if(s.d>=LENGTH){
      s.time-=(1-finishTick)*dt;
      s.done=true;
      s.bonus+=1200*(4-s.rank)+Math.max(0,Math.floor((85-s.time)*90));
      const place=["First","Second","Third","Fourth"][s.rank-1];
      sound("win");
      finish({score:points(),title:place+" across the salt",detail:s.time.toFixed(2)+" s · "+s.hits+"/24 gates · "+s.gold+" gold"});
    }
  }
  function status(){
    const intro=s.d-s.sector*2000<170;
    const rank=["1st","2nd","3rd","4th"][s.rank-1];
    const next=gates[s.next];
    const prompt=s.show>0?s.callout:intro?CUES[s.sector]:s.drafting?"Slipstream  ·  Charging":
      next ? "Gate "+(s.next+1)+"/24   ·   "+Math.ceil(next.d-s.d)+" m" : "Finish line";
    return {score:points(),primary:Math.round(s.speed*3.6)+" km/h",secondary:Math.round(s.charge)+"%",
      progress:s.d/LENGTH,hint:rank+"  ·  "+prompt};
  }
  function inspect(){
    const next=gates[s.next];
    return {x:s.x,vx:s.vx,d:s.d,speed:s.speed,charge:s.charge,boosting:s.boosting,rank:s.rank,
      next:s.next,hits:s.hits,gold:s.gold,chain:s.chain,blueX:next?.blue??0,goldX:next?.gold??0,done:s.done};
  }
  return {state:s,level,reset,update,inspect,status};
}
