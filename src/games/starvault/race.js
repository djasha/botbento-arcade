export const length=4000, lane=6;
const pattern=[0,1,0,-1,1,1,-1,0,1,-1,-1,0];
export const rings=Array.from({length:36},(_,i)=>({d:32+i*110,x:lane*pattern[i%pattern.length]}));
export const radius=level=>({relaxed:4,standard:3.1,expert:2.4})[level];
const limit=6000;

export function createRace({difficulty="standard",sound=()=>{},finish=()=>{}}={}){
  let s;
  function reset(){
    s={ticks:0,d:0,x:0,vx:0,speed:35,charge:60,boosting:false,drifting:false,
      combo:0,next:0,hits:0,bonus:0,ended:false};
  }
  reset();
  const score=()=>Math.floor(s.d)+s.bonus;
  function update(dt,input={}){
    if(s.ended)return;
    s.ticks++;
    const brake=!!input.alt || input.y<0;
    const boost=!brake && !!input.action && s.charge>0;
    if(boost&&!s.boosting)sound("boost");
    s.boosting=boost;
    s.drifting=brake;
    if(boost)s.charge=Math.max(0,s.charge-25*dt);
    const cruise=brake?18:boost?96:input.y>0?68:44;
    s.speed+=(cruise-s.speed)*dt*(brake?6:2);
    // Project the coast before engaging the nearest magnetic guide.
    const guide=lane*Math.max(-1,Math.min(1,Math.round((s.x+s.vx*.1)/lane)));
    const thrust=input.x?input.x*(brake?15:24):(guide-s.x)*4;
    s.vx+=(thrust-s.vx)*dt*(brake?23:input.x?10:12);
    s.x+=s.vx*dt;
    if(Math.abs(s.x)>9){
      if(Math.abs(s.vx)>6)sound("hit");
      s.x=Math.sign(s.x)*9;
      s.vx=0;
      s.speed=Math.min(s.speed,32);
    }
    s.d=Math.min(length,s.d+s.speed*dt);
    const ring=rings[s.next];
    if(ring && s.d>=ring.d){
      s.next++;
      if(Math.abs(s.x-ring.x)<=radius(difficulty)){
        s.hits++;
        s.combo=Math.min(6,s.combo+1);
        s.bonus+=150*s.combo;
        s.charge=Math.min(100,s.charge+22);
        s.speed+=8;
        sound("coin");
      }else s.combo=0;
    }
    if(s.d===length || s.ticks>=limit){
      s.ended=true;
      const won=s.d===length;
      if(won)s.bonus+=60*Math.floor((limit-s.ticks)/60);
      sound(won?"win":"lose");
      finish({score:score(),title:won?"Orbit complete":"Time’s up",
        detail:Math.floor(s.d)+" m · "+s.hits+"/"+rings.length+" rings"});
    }
  }
  function status(){
    return {score:score(),progress:s.d/length,primary:Math.round(s.speed*3.6)+" km/h",
      secondary:Math.ceil(s.charge)+"%",hint:Math.ceil((limit-s.ticks)/60)+"s · "+
        (!rings[s.next]?"Finish":s.combo?s.combo+"× chain":"Lime rings")};
  }
  return {reset,update,status,inspect:()=>({...s,target:rings[s.next]?.x??0})};
}
