import {opening, encode} from "./board.js";
import {createLanternReplay, replayOpening, checkLanternReplay, recordLanternAction, MAX_ACTIONS} from "./replay.js";
import {get,save} from "./portable.js";
import {arcadeService, scoreBoard} from "../online.js";

const course = encode(opening);
const key = "opening:"+course;
const getRun=(storage,k)=>{
  try {
    const raw=get(storage,k);
    return raw && raw.length<=4096 ? JSON.parse(raw) : null;
  } catch { return null; }
};

// A saved puzzle from an older client still plays. Only a matching
// replay is eligible for public scoring, even if its saved score was edited.
export function recordBook(storage, origin, configured) {
  const base=arcadeService(origin,configured);
  const board=base?scoreBoard("lantern/standard", storage, base, run=>{
    if(!checkLanternReplay(run)) throw new Error("Complete the opening garden to post a score.");
    return {v:1,actions:run.actions.slice()};
  }):null;
  let run, current, best=getRun(storage,key+":best");
  if(!checkLanternReplay(best))best=null;
  return {
    board,
    get best(){return best;},
    get score(){return checkLanternReplay(best)?.score||0;},
    get eligible(){return current;},
    open(layout,state) {
      current=encode(layout)===course;
      run=null;
      if(!current)return [];
      if(!state.moves){run=createLanternReplay();return [];}
      const prior=getRun(storage,key);
      const played=replayOpening(prior);
      if(!played || played.state.moves!==state.moves || played.state.hints!==state.hints ||
          !played.state.positions.every((mask,i)=>mask===state.positions[i])) return [];
      run=prior;
      return played.history.map(positions=>({positions}));
    },
    add(action,won=false){
      if(!run)return;
      if(run.actions.length===MAX_ACTIONS){run=null;return;}
      recordLanternAction(run,action);
      save(storage,key,JSON.stringify(run));
      if(won && (checkLanternReplay(run)?.score||0)>this.score){
        best={v:1,actions:run.actions.slice()};
        save(storage,key+":best",JSON.stringify(best));
      }
    },
  };
}
