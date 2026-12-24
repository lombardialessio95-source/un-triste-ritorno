import { drawUsefulHint, usefulHints } from '../f2/galaxy.js';
import type { Hint } from '../f2/galaxy.js';
import type { Voyage } from '../f2/index.js';
import type { Signal, SpaceContext } from '../f4/events.js';
import { random } from './local-config.js';
import { fullProfession, supports, operational } from '../f1/model.js';
type W=Voyage<number>;
type PrivateHint=Readonly<{recipient:string;hint:Hint;turn:number}>;
const kinds=['coordinate','prefix','digit'] as const;
const cache=(w:W)=>(w.modules?.privateHints as readonly PrivateHint[]|undefined)??[];
const title=(h:Hint)=>h.kind==='coordinate'?'Non è la coordinata '+h.value:
 h.kind==='prefix'?'Non è un prefisso '+h.value:'La cifra '+(h.position+1)+' non è '+h.value;
/** Ordinary clues only: private event hints live in modules.privateHints and
 * never influence this projection, its counter, or the public voice cue. */
export function publicSignals(w:W) {
 const turn=w.campaign.turn;
 const pending=w.clues.filter(x=>!x.decoded).length;
 const passive=w.passive.turn===turn&&w.passive.waiting===null;
 const intercepted=w.clues.some(x=>x.id==='passive_'+turn);
 const incoming=w.clues.some(x=>!x.decoded&&(x.id==='passive_'+turn||x.id.startsWith('event_'+turn+'_')));
 const decoded=w.clues.some(x=>x.decoded&&(x.attemptedTurn===turn||x.id.startsWith('shared_'+turn+'_')||x.id.startsWith('event_'+turn+'_')));
 const failed=w.clues.some(x=>!x.decoded&&x.attemptedTurn===turn);
 const status=decoded?'decoded':failed?'failed':incoming?'received':passive?'none':undefined;
 const available=w.campaign.slots.filter(s=>operational(w.campaign,s)&&s.location==='ship'&&s.usedTurn!==turn&&!w.challenges.some(ch=>ch.slot===s.id));
 const specialist=available.find(s=>fullProfession(s,'communications'))??available.find(s=>supports(s,'communications'));
 const canTry=available.length>0&&w.clues.some(x=>!x.decoded&&x.attemptedTurn!==turn&&!w.challenges.some(ch=>ch.clue===x.id));
 return {pending,...(canTry?{available:true}:{}),...(w.challenges.length?{busy:true}:{}),...(status?{status}:{}),...(passive?{interception:intercepted?'received' as const:'none' as const}:{}),
   ...(pending&&specialist?{operator:specialist.label}:{}),journal:w.clues.filter(x=>x.decoded).map(x=>title(x.hint))};
}
export function markAct(w:W):SpaceContext<number> {
 const e=w.effects;
 // This local configuration avoids claiming a final policy if a level cannot produce a clue.
 const available=kinds.some(k=>usefulHints(w.galaxy,w.clues,k).length>0);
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
 const chosen=drawUsefulHint(w.galaxy,w.clues,random,w.random);
 if(!chosen.hint)return 'accuratezza-indizio-da-definire';
 if(signal.recipient) {
   const item={recipient:signal.recipient,hint:chosen.hint,turn:w.campaign.turn};
   return {...w,random:chosen.state,modules:{...w.modules,privateHints:[...cache(w),item]},
     campaign:{...w.campaign,personal:[...w.campaign.personal,{recipient:signal.recipient,text:title(chosen.hint)}]}};
 }
 return {...w,random:chosen.state,clues:[...w.clues,{id:'event_'+w.campaign.turn+'_'+w.clues.length,
   hint:chosen.hint,decoded:signal.decoded,attemptedTurn:null}]};
}
