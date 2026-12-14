// Short races over hibernating sockets. The live meter is provisional.
// A finish counts in the room only after the same headless replay check.
import { maxBody } from "./board.js";
import { checkReplay } from "../src/verify-run.js";

const maxPlayers=4, duration=10*60*1000;
export class Match {
  constructor(ctx){this.ctx=ctx}
  sockets(){return this.ctx.getWebSockets().filter(s=>s.readyState===1)}
  tell(socket,data){
    try{socket.send(JSON.stringify(data))}catch{ /* A closing tab has left. */ }
  }
  broadcast(data){for(const socket of this.sockets())this.tell(socket,data)}
  roster(){
    const players=this.sockets().map(s=>s.deserializeAttachment()).sort((a,b)=>a.number-b.number);
    this.broadcast({type:"roster",players:players.map(p=>p.number),host:players[0]?.number});
  }
  async join(game,difficulty){
    const current=this.sockets().map(s=>s.deserializeAttachment());
    if(current.length>=maxPlayers || current.some(c=>c.start))return new Response("Already racing",{status:409});
    const now=Date.now();
    const number=[1,2,3,4].find(n=>!current.some(c=>c.number===n));
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({number,game,difficulty,born:now,start:0,stamp:0,progress:0,finished:false});
    if(!current.length)await this.ctx.storage.setAlarm(now+duration);
    this.tell(server,{type:"welcome",number});
    this.roster();
    return new Response(null,{status:101,webSocket:client});
  }
  receive(socket,raw){
    if(typeof raw!=="string" || raw.length>maxBody)return socket.close(1009,"Message too large");
    const p=socket.deserializeAttachment();
    const now=Date.now();
    if(now-p.born>duration)return socket.close(1000,"Race expired");
    let m;
    try{m=JSON.parse(raw)}catch{return}
    if(!m || typeof m!=="object")return;
    if(!p.start){
      if(m.type!=="start" || raw.length>100)return;
      const active=this.sockets();
      if(active.length<2 || active.some(s=>s.deserializeAttachment().number<p.number))return;
      const start=now+3000;
      for(const s of active)s.serializeAttachment({...s.deserializeAttachment(),start});
      this.broadcast({type:"start",start,now});
      return;
    }
    if(p.finished || now<p.start-150)return;
    if(m.type==="tick"){
      if(raw.length>128 || now-p.stamp<240 || !Number.isInteger(m.score) || m.score<0 || m.score>1e7 ||
          !Number.isInteger(m.progress) || m.progress<p.progress || m.progress>1000)return;
      socket.serializeAttachment({...p,stamp:now,progress:m.progress});
      for(const s of this.sockets())if(s!==socket)this.tell(s,{type:"tick",number:p.number,score:m.score,progress:m.progress});
    }else if(m.type==="finish"){
      if(p.checked)return;
      socket.serializeAttachment({...p,checked:true,finished:true});
      const proof=checkReplay(m.run,{game:p.game,difficulty:p.difficulty});
      if(!proof || proof.ticks*1000/60>now-p.start+1800){
        this.tell(socket,{type:"invalid"});
        for(const peer of this.sockets())if(peer!==socket)this.tell(peer,{type:"unranked",number:p.number});
        return;
      }
      this.broadcast({type:"finish",number:p.number,score:proof.score});
    }
  }
  expire(){for(const s of this.sockets())s.close(1000,"Race expired")}
}
