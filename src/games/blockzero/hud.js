import { ACHIEVEMENTS, CAMOS } from "./awards.js";
import { MODES, STREAKS } from "./sim.js";
import { WEAPONS } from "./weapons.js";
import { icon, gunIcon, emblem } from "./icons.js";
import { mount } from "./ui-style.js";

const zones={head:"Head",upper:"Upper body",lower:"Lower body"};
const rewardName=id=>CAMOS.find(c=>c.need===id)?.name||ACHIEVEMENTS.find(a=>a.id===id)?.name;
const teal="#54f6dc", coral="#ff786a", amber="#ffca69";
const time = s => Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
const text = (n,v) => { if(n._text!==v) { n._text=v; n.textContent=v; } };
const visible = (n,on) => { if(n._on!==!!on) { n._on=!!on; n.hidden=!on; } };
const style = (n,k,v) => { if(n[k]!==v) { n[k]=v; n.style[k.slice(1)]=v; } };
const tint = (n,c) => style(n,"_color",c);
const transform = (n,v) => style(n,"_transform",v);
const fade = (n,v) => style(n,"_opacity",v);
const place = (n,p) => {
  const x=Math.round(p.x),y=Math.round(p.y);
  if(n._x!==x||n._y!==y) { n._x=x; n._y=y; transform(n,`translate3d(${x}px,${y}px,0) translate(-50%,-100%)`); }
};
const bar = (n,v) => { if(n._pct!==v) { n._pct=v; transform(n,"scaleX("+Math.min(1,Math.max(0,v))+")"); } };
const gun = (n,id) => { if(n._gun!==id) { n._gun=id; for(const c of n.children) visible(c,c.dataset.id===id); } };
const silhouettes = [...Object.keys(WEAPONS),"frag","melee","orbital","fall"].map(id=>`<span data-id="${id}" hidden>${id==="orbital"?icon(id):id==="fall"?"↓":gunIcon(id)}</span>`).join("");
const key = action => `<kbd data-key="${action}"></kbd>`;

function radar(canvas) {
  const c=canvas.getContext("2d");
  let walls,path;
  function arrow(x,z,yaw,color) {
    c.save(); c.translate(x,z); c.rotate(-yaw); c.fillStyle=color;
    c.beginPath(); c.moveTo(0,-9); c.lineTo(7,7); c.lineTo(0,4); c.lineTo(-7,7); c.closePath(); c.fill(); c.restore();
  }
  return (r,team) => {
    if(walls!==r.walls) {
      walls=r.walls; path=new Path2D();
      for(let i=0;i<walls.length;i+=4) { path.moveTo(walls[i],walls[i+1]); path.lineTo(walls[i+2],walls[i+3]); }
    }
    const s=r.scale||6;
    c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,256,256); c.translate(128,128);
    c.strokeStyle="#ffffff30"; c.lineWidth=1;
    c.beginPath(); c.arc(0,0,66,0,Math.PI*2); c.stroke();
    c.beginPath(); c.moveTo(-128,0); c.lineTo(128,0); c.moveTo(0,-128); c.lineTo(0,128); c.stroke();
    c.save(); c.rotate(r.yaw); c.translate(-r.x*s,-r.z*s);
    c.save(); c.scale(s,s); c.lineWidth=3/s; c.strokeStyle="#c8e0dc96"; if(path)c.stroke(path); c.restore();
    const z=r.zone;
    if(z) {
      c.fillStyle=z.contested||!(z.owner>=0)?amber:z.owner===team?teal:coral;
      c.beginPath(); c.arc((z.x??z.p?.[0])*s,(z.z??z.p?.[2])*s,(z.r||4)*s,0,Math.PI*2);
      c.globalAlpha=.4; c.fill(); c.globalAlpha=1;
    }
    for(const a of r.allies) arrow(a.x*s,a.z*s,a.yaw,teal);
    c.fillStyle=coral;
    for(const a of r.enemies) { const x=a.x*s,y=a.z*s; c.beginPath(); c.moveTo(x,y-8); c.lineTo(x+7,y); c.lineTo(x,y+8); c.lineTo(x-7,y); c.fill(); }
    c.restore(); c.scale(1.4,1.4); arrow(0,0,0,"white");
  };
}

export function createHud(root,{label,touch}) {
  const el=mount(root,"hud");
  el.innerHTML=`<div class="scope"><i></i></div><div class="wound"></div>
    <div class="live">
      <div class="sweep"><canvas width="256" height="256"></canvas><b></b></div>
      <div class="match"><div><b></b><strong></strong><b></b></div><small></small><p></p></div>
      <div class="net"></div><div class="feed"></div>
      <div class="vitals"><div></div><strong>+</strong> <b></b><div class="meter"><i></i></div></div>
      <div class="arsenal"><div class="belt">${STREAKS.map((s,i)=>`<span>${key("streak"+(i+1))}${icon(s.id)}<b></b></span>`).join("")}<span>${key("frag")}${icon("frag")}<b></b></span></div>
      <div class="weapons"><div class="reserve">${key("swap")}<div>${silhouettes}</div></div><div class="equipped"><div>${silhouettes}</div><span></span></div>
      <div class="ammo"><b></b> / <span></span><div class="meter"><i></i></div></div></div></div>
      <div class="marker"></div><div class="tags"></div>
      <div class="center"><div class="aim"><i></i><i></i><i></i><i></i></div><div class="safe">${icon("ally")}</div>
      <span class="amount"></span><div class="hit"><i></i><i></i><i></i><i></i></div></div>
      <div class="prompt"><div>${key("jump")} Climb</div><div>${key("reload")} Reload</div><p></p></div>
      <div class="xp"></div><div class="medal">${emblem(15)}<b></b></div>
    </div><div class="death"><small>Eliminated by</small><h2></h2><span></span><p></p></div>
    <div class="earned" role="status"></div><div class="results"><section><h2></h2><p></p><div class="row"><span>Operator</span><span>K</span><span>D</span><span>A</span><span>Score</span><span>ms</span></div></section></div>`;
  const get=s=>el.querySelector(s);
  function pool(parent,cls,count,html="") {
    return Array.from({length:count},()=>{
      const n=document.createElement("div"); n.className=cls; n.innerHTML=html; parent.append(n); visible(n,false); return n;
    });
  }
  const live=get(".live"),scope=get(".scope"),wound=get(".wound"),sweep=get(".sweep"),draw=radar(get("canvas")),net=get(".net");
  const [points,mode,zone]=get(".match").children,marker=get(".marker"),[left,timer,right]=points.children;
  const [buff,plus,hp,health]=get(".vitals").children, [mag,reserve,rounds]=get(".ammo").children;
  const belt=get(".belt").children,secondary=get(".reserve div"),primary=get(".equipped div"),weapon=get(".equipped>span");
  const aim=get(".aim"),safe=get(".safe"),hit=get(".hit"),[climb,reload,notice]=get(".prompt").children,medal=get(".medal");
  const amount=get(".amount"), earned=get(".earned");
  let fatalZone,wasDead=false,celebrated=false;
  const death=get(".death"),board=get(".results"),table=get(".results section"),keys=el.querySelectorAll("kbd");
  const tags=pool(get(".tags"),"tag",32,"<b></b><i></i>"),rows=pool(table,"row",32,"<span></span>".repeat(6));
  const arcs=pool(get(".center"),"arc",6),xp=pool(get(".xp"),"award",4),feed=pool(get(".feed"),"frag",5,`<b></b><span>${silhouettes}</span><b></b>`);
  let cx=0,cy=0;
  const observer=new ResizeObserver(([entry])=>{ cx=entry.contentRect.width/2; cy=entry.contentRect.height/2; });
  observer.observe(el);
  let view,kind,tab=false,winner=null,radarTime=0,boardTime=0,spread=-1,seconds=-1;
  function device(next) {
    kind=next;
    el.classList.toggle("coarse",kind==="touch");
    for(const n of keys) {
      const action=n.dataset.key, l=label(action);
      text(n,l?.kind==="touch"&&action.startsWith("streak")?action.slice(-1):l?.text||"");
    }
  }
  device(touch?"touch":"kbm");
  function scoreboard(v) {
    text(table.children[0],winner==null?"Scoreboard":winner<0?"Draw":winner===v.team?"Victory":"Defeat");
    text(table.children[1],(MODES[v.mode]?.name||v.mode)+(v.ffa?"":"   ·   Alpha "+v.score[0]+"   /   "+v.score[1]+" Bravo"));
    for(let i=0;i<rows.length;i++) {
      const n=rows[i],p=v.ranking[i]; visible(n,p);
      if(!p) continue;
      const c=n.children;
      tint(n,p.id===v.me?amber:!v.ffa&&p.team===v.team?teal:coral);
      text(c[0],(p.id===v.me?"★ ":!v.ffa&&p.team===v.team?"▲ ":"◆ ")+p.name);
      text(c[1],p.kills); text(c[2],p.deaths); text(c[3],p.assists); text(c[4],p.score); text(c[5],p.bot?"BOT":p.ping??"—");
    }
  }
  function flash(n,duration) { visible(n,true); fade(n,1); n._life=duration; }
  function tick(n,dt) {
    if(!n._on) return;
    n._life-=dt;
    if(n._life<=0) visible(n,false);
    else fade(n,Math.min(1,n._life*5));
  }
  function next(list) {
    const n=list.pop(); list.unshift(n);
    for(let i=0;i<list.length;i++) transform(list[i],"translateY("+i*110+"%)");
    return n;
  }
  function event(e) {
    if(e.type==="end") { winner=e.winner; boardTime=0; return; }
    if(e.type==="scoreboard") { tab=!!(e.down??e.active); return; }
    if(!view) return;
    const own=e.id===view.me;
    let msg="",award="";
    switch(e.type) {
      case "damage": {
        const a=arcs.find(n=>!n._on)||arcs[0]; flash(a,.55);
        transform(a,"translate(-50%,-50%) rotate("+e.angle+"rad)"); break;
      }
      case "friendly": msg="Friendly: hold fire"; break;
      case "unlock": {
        const name=rewardName(e.achievement?.id??e.achievement);
        if(name) { text(earned,"Unlocked · "+name); flash(earned,3); }
        break;
      }
      case "hit":
        if(e.target===view.me&&e.dead) fatalZone=e.zone;
        if(own&&e.target!==view.me) {
          flash(hit,e.dead ? .32 : .18);
          tint(hit,e.zone==="head"?amber:e.dead?coral:e.zone==="lower"?"#d2dfe6":"white");
          transform(hit,e.zone==="lower"?"scale(.68)":e.zone==="head"?"scale(1.23)":"none");
          if((view.numbers??view.settings?.numbers)!==false&&e.damage>0) {
            text(amount,Math.round(e.damage)); tint(amount,e.zone==="head"?amber:"white"); flash(amount,.48);
          }
        }
        break;
      case "kill": {
        const n=next(feed); flash(n,4);
        for(let i=0;i<=2;i+=2) {
          const p=view.ranking.find(p=>p.id===(i?e.target:e.id)), c=n.children[i];
          text(c,p?.name??"—"); tint(c,p?.id===view.me?amber:!view.ffa&&p?.team===view.team?teal:coral);
        }
        gun(n.children[1],e.weapon);
        if(own&&!e.self) { award=e.head?"Headshot":e.first?"First strike":""; flash(hit,.32); tint(hit,e.head?amber:coral); }
        break;
      }
      case "score": if(own) { const n=next(xp); text(n,"+"+e.points+" XP  ·  "+e.reason); flash(n,1.5); } break;
      case "streak": case "activate":
        if(own) award=(STREAKS.find(s=>s.id===e.streak)?.name||e.streak)+(e.type==="streak"?" ready":" active"); break;
      case "capture": msg=e.team===view.team?"Hardpoint secured":"Hardpoint lost"; break;
      case "zone": msg="Hardpoint moved"; break;
      case "flip": msg="Spawns switched"; break;
      case "dry": if(own) msg=view.weapon.reserve?"Magazine empty":"Out of ammo"; break;
    }
    if(msg) { text(notice,msg); flash(notice,1.6); }
    if(award) { text(medal.lastElementChild,award); flash(medal,2); }
  }
  const transient=[arcs,feed,xp];
  function update(v,dt) {
    if(v.alive&&wasDead) fatalZone=null;
    wasDead=!v.alive;
    if(v.end?.winner!=null) winner=v.end.winner;
    view=v;
    if(v.device&&v.device!==kind) device(v.device);
    const showing=winner!=null||(v.scoreboard??tab);
    visible(board,showing); visible(death,!showing&&!v.alive); visible(live,!showing&&v.alive);
    visible(scope,live._on&&v.scoped);
    fade(wound,live._on?Math.max(0,1-v.hp/40):0);
    for(const group of transient) for(const n of group) tick(n,dt);
    if(!celebrated&&v.end?.unlocked?.length) {
      const names=v.end.unlocked.map(rewardName).filter(Boolean);
      if(names.length) { text(earned,"Unlocked · "+names.slice(0,3).join(" · ")+(names.length>3?" +"+(names.length-3):"")); flash(earned,4); }
      celebrated=true;
    }
    tick(earned,dt); tick(amount,dt); tick(hit,dt); tick(notice,dt); tick(medal,dt);
    if(showing) {
      if((boardTime-=dt)<=0) { scoreboard(v); boardTime=.15; }
      return;
    }
    boardTime=0;
    if(!v.alive) {
      const k=v.killer,zoneName=zones[k?.zone??fatalZone];
      text(death.children[1],k?.name||"Environment");
      text(death.children[2],k?(WEAPONS[k.weapon]?.name||k.weapon)+"  ·  "+Math.ceil(k.hp)+" HP"+(zoneName?" · "+zoneName:""):"");
      text(death.children[3],"Respawn in "+Math.max(0,v.respawn).toFixed(1)); return;
    }
    const w=v.weapon,z=v.zone,s=Math.ceil(Math.max(0,v.time));
    if(s!==seconds) { seconds=s; text(timer,time(s)); tint(timer,s<=30?amber:"white"); }
    if(v.ffa) {
      text(left,v.ranking.find(p=>p.id===v.me)?.kills??0);
      text(right,v.ranking.find(p=>p.id!==v.me)?.kills??0);
    } else { text(left,v.score[v.team]); text(right,v.score[1-v.team]); }
    text(mode,(MODES[v.mode]?.short||v.mode)+"  ·  "+v.goal);
    visible(zone,z); visible(marker,z?.visible);
    if(z) {
      const color=z.contested||z.owner<0?amber:z.owner===v.team?teal:coral;
      text(zone,(z.contested?"Contested":z.owner<0?"Capture":z.owner===v.team?"Defend":"Attack")+" · "+z.name+"  "+Math.ceil(z.left));
      tint(zone,color);
      if(z.visible) { place(marker,z); tint(marker,color); text(marker,"◇ "+Math.round(z.distance)+" m"); }
    }
    visible(net,v.fps!=null||v.ping!=null);
    if(net._on) text(net,(v.fps!=null?Math.round(v.fps)+" FPS  ":"")+(v.ping!=null?Math.round(v.ping)+" ms":""));
    visible(sweep,v.radar);
    if(v.radar&&(radarTime-=dt)<=0) { draw(v.radar,v.team); radarTime=1/30; }
    text(sweep.lastElementChild,v.uav>0?"UAV "+Math.ceil(v.uav):"");
    text(hp,Math.ceil(v.hp)); tint(plus,v.hp<=30?coral:teal); tint(health,v.hp<=30?coral:teal); bar(health.firstElementChild,v.hp/100);
    text(buff,v.shield>0?"Protected "+Math.ceil(v.shield):v.overclock>0?"Overclock "+Math.ceil(v.overclock):"");
    gun(primary,w.id); gun(secondary,v.other.id); text(weapon,w.name);
    text(mag,w.mag); text(reserve,w.reserve); bar(rounds.firstElementChild,w.reloading||w.mag/w.size);
    tint(rounds,w.reloading?amber:w.mag<=w.size*.25?coral:"white"); tint(mag,w.mag<=w.size*.25?coral:"white");
    for(let i=0;i<3;i++) {
      const n=belt[i],count=v.banked[i]; tint(n,count?amber:"#c3cdd1");
      text(n.lastElementChild,count?"×"+count:Math.max(0,STREAKS[i].need-v.streak));
    }
    text(belt[3].lastElementChild,v.frags);
    visible(climb,v.mantle); visible(reload,!v.mantle&&!w.reloading&&w.mag<=w.size*.25&&w.reserve>0);
    visible(safe,v.onTarget==="ally"); visible(aim,!safe._on&&!v.scoped&&v.ads<1);
    if(aim._on) {
      fade(aim,1-v.ads); tint(aim,v.onTarget==="enemy"?coral:"white");
      const gap=Math.round(v.spread);
      if(spread!==gap) {
        spread=gap;
        for(let i=0;i<4;i++) transform(aim.children[i],"rotate("+90*i+"deg) translateY("+gap+"px)");
      }
    }
    let target=null,near=Infinity;
    if(v.onTarget==="enemy") for(const p of v.tags) {
      if(p.ally||p.alpha<=0) continue;
      const d=(p.x-cx)**2+(p.y-cy)**2;
      if(d<near) { near=d; target=p; }
    }
    for(let i=0;i<tags.length;i++) {
      const n=tags[i],p=v.tags[i];
      visible(n,p&&p.alpha>0&&(p.ally||p===target));
      if(!n._on) continue;
      place(n,p); fade(n,p.alpha); tint(n,p.ally?teal:coral); text(n.firstElementChild,p.name);
      visible(n.lastElementChild,p.ally);
    }
  }
  function keydown(e) { if(!el.hidden&&e.code==="Tab") { e.preventDefault(); tab=true; } }
  function keyup(e) { if(e.code==="Tab"||e.type==="blur") tab=false; }
  window.addEventListener("keydown",keydown); window.addEventListener("keyup",keyup); window.addEventListener("blur",keyup);
  const timed=[amount,earned,hit,notice,medal,...arcs,...feed,...xp];
  function show(on) {
    el.hidden=!on;
    if(!on) {
      tab=wasDead=celebrated=false; fatalZone=winner=view=null; boardTime=0;
      for(const n of timed) visible(n,false);
    }
  }
  show(false);
  return {el,update,event,device,show,dispose(){
    observer.disconnect(); window.removeEventListener("keydown",keydown); window.removeEventListener("keyup",keyup); window.removeEventListener("blur",keyup); el.remove();
  }};
}
