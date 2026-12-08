import { pickHint, usefulHints } from '../f2/galaxy.js';
import type { Hint } from '../f2/galaxy.js';
import type { Voyage } from '../f2/index.js';
import type { Signal, SpaceContext } from '../f4/events.js';
import { sample } from '../f1/model.js';
import { random } from './local-config.js';
type W=Voyage<number>;
type PrivateHint=Readonly<{recipient:string;hint:Hint;turn:number}>;
const kinds=['coordinate','prefix','digit'] as const;
const cache=(w:W)=>(w.modules?.privateHints as readonly PrivateHint[]|undefined)??[];
const title=(h:Hint)=>h.kind==='coordinate'?'Non è la coordinata '+h.value:
 h.kind==='prefix'?'Non è un prefisso '+h.value:'La cifra '+(h.position+1)+' non è '+h.value;
export function markAct(w:W):SpaceContext<number> {
 const e=w.effects;
 // This local configuration avoids claiming a final policy if a level cannot produce a clue.
 const available=kinds.every(k=>usefulHints(w.galaxy,w.clues,k).length>0);
 return {random,canGrantHint:available,canGrantPrivateHint:available,
   activeNavigation:[...(e.mirror?['mirror' as const]:[]),...(e.dualFrom!==null?['dual' as const]:[]),
     ...(e.curseFrom!==null?['curse' as const]:[])],
   rewardPool:[{slot:'weapon',rarity:'common'},{slot:'armor',rarity:'common'},{slot:'accessory',rarity:'common'}]};
}
export function ordinarySignal(w:W,signal:Extract<Signal,{kind:'hint'}>):W|string {
 if(signal.shareFrom){
   const own=cache(w).find(h=>h.recipient===signal.shareFrom&&h.turn===w.campaign.turn);
   if(!own)return 'indizio-privato';
   const id='shared_'+w.campaign.turn+'_'+w.clues.length;
   return {...w,clues:[...w.clues,{id,hint:own.hint,decoded:true,attemptedTurn:null}],
     modules:{...w.modules,privateHints:cache(w).filter(x=>x!==own)}};
 }
 const accuracy=sample(random,w.random,1,100);
 const kind=accuracy.value<=50?'coordinate':accuracy.value<=85?'prefix':'digit';
 const chosen=pickHint(w.galaxy,w.clues,kind,random,accuracy.state);
 if(!chosen.hint)return 'accuratezza-indizio-da-definire';
 if(signal.recipient) {
   const item={recipient:signal.recipient,hint:chosen.hint,turn:w.campaign.turn};
   return {...w,random:chosen.state,modules:{...w.modules,privateHints:[...cache(w),item]},
     campaign:{...w.campaign,personal:[...w.campaign.personal,{recipient:signal.recipient,text:title(chosen.hint)}]}};
 }
 return {...w,random:chosen.state,clues:[...w.clues,{id:'event_'+w.campaign.turn+'_'+w.clues.length,
   hint:chosen.hint,decoded:signal.decoded,attemptedTurn:null}]};
}
