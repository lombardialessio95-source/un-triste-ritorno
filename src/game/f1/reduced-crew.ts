import {commandingSheet,roles,validId} from './model.js';
import type {Campaign,Principal} from './model.js';

export const pairs = {
 A:['commander','medic'], B:['engineer','communications'], C:['firstOfficer','security']
} as const;
export type Pair=keyof typeof pairs;
export const pairOptions=(count:number):readonly (readonly Pair[])[]=>({
 3:[['A','B','C']], 4:[['A','B'],['A','C'],['B','C']], 5:[['B'],['A'],['C']]
}[count] as Pair[][]|undefined)??[];
export function reducedProfessions(count:number,selection=pairOptions(count)[0]) {
 if(!selection||!pairOptions(count).some(x=>x.length===selection.length&&x.every(p=>selection.includes(p))))
  throw Error('crew-professions');
 return roles.flatMap(role=>{
  const pair=selection.find(key=>(pairs[key] as readonly Principal[]).includes(role));
  if(!pair)return [{role}];
  const [main,extraProfession]=pairs[pair];
  return main===role?[{role,extraProfession}]:[];
 });
}
/** Reduced snapshots may legitimately contain unavailable or eliminated bodies and delegated
 * ownership. Validate professions and references, never flatten to the present roster. */
export function validReducedState(c:Campaign) {
 if(c.crewFormat!=='reduced-v1'||c.players.length<3||c.players.length>12||c.slots.length<3||c.slots.length>12)return false;
 const players=new Set(c.players.map(p=>p?.id)), slots=new Set(c.slots.map(s=>s?.id));
 if(players.size!==c.players.length||slots.size!==c.slots.length||
   ![...players,...slots].every(validId))return false;
 if(c.slots.some(s=>![s.holder,s.assigned,s.controller].every(id=>players.has(id))||
    s.commandRank!==undefined&&typeof s.commandRank!=='boolean'||
    s.extraProfession!==undefined&&!Object.values(pairs).some(([p,q])=>p===s.role&&q===s.extraProfession)||
    s.role!=='ensign'&&!roles.includes(s.role)))return false;
 const listed=c.slots.flatMap(s=>s.role==='ensign'?[]:s.extraProfession?[s.role,s.extraProfession]:[s.role]);
 return listed.length===roles.length&&roles.every(role=>listed.filter(r=>r===role).length===1)&&
   c.slots.filter(s=>commandingSheet(s)&&s.life!=='eliminated').length<=1;
}
