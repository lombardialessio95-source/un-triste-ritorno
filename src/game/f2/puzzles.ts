import { fullProfession } from '../f1/model.js';
import { positive, sample } from '../f1/model.js';
import type { RandomPort, Slot } from '../f1/model.js';

export type PuzzleKind='memory'|'number'|'symbols'|'logic';
export type Difficulty='easy'|'medium'|'hard';
export type Settings=Readonly<{length:number; stepMax:number}>;
type Tokens=readonly string[];
export type Puzzle =
  | Readonly<{kind:'memory'|'symbols'; difficulty:Difficulty; sequence:Tokens}>
  | Readonly<{kind:'number'; difficulty:Difficulty; prefix:readonly number[]; next:number}>
  | Readonly<{kind:'logic'; difficulty:Difficulty; tokens:Tokens; before:readonly (readonly [string,string])[]; order:Tokens}>;
export function difficulty(slot:Slot):Difficulty {
  return fullProfession(slot,'communications')?'easy':slot.role==='ensign'&&slot.specialty==='communications'?'medium':'hard';
}
export type Profiles=Readonly<Record<Difficulty,Settings>>;
export function createPuzzle<S>(kind:PuzzleKind,d:Difficulty,profiles:Profiles,port:RandomPort<S>,initial:S) {
  const cfg=profiles[d];
  // Finite technical domain for symbols/logic and safe arithmetic; not an imposed game timing policy.
  if(!cfg||!positive(cfg.length)||cfg.length<2||cfg.length>9||!positive(cfg.stepMax)||
    cfg.stepMax>Math.floor((Number.MAX_SAFE_INTEGER-9)/cfg.length))throw Error('puzzle-config');
  let state=initial;
  const roll=(min:number,max:number)=>{const r=sample(port,state,min,max);state=r.state;return r.value;};
  let puzzle:Puzzle;
  switch(kind) {
    case 'memory':
    case 'symbols': {
      const alphabet=kind==='memory'?Array.from('123456789'):Array.from('◇○△□✦✚♧♢♤');
      puzzle={kind,difficulty:d,sequence:Array.from({length:cfg.length},()=>alphabet[roll(0,8)]!)};
      break;
    }
    case 'number': {
      const start=roll(1,9),step=roll(1,cfg.stepMax);
      puzzle={kind,difficulty:d,prefix:Array.from({length:cfg.length},(_,i)=>start+i*step),next:start+cfg.length*step};
      break;
    }
    case 'logic': {
      const tokens=Array.from('ABCDEFGHI').slice(0,cfg.length), order=[...tokens];
      for(let i=order.length-1;i>0;i--){const j=roll(0,i);[order[i],order[j]]=[order[j]!,order[i]!];}
      // A chain on distinct tokens is a strict total order with one possible solution.
      const before=order.slice(1).map((next,i)=>[order[i]!,next] as const);
      // Shuffle constraints; displaying them in solution order would give the answer away.
      for(let i=before.length-1;i>0;i--){const j=roll(0,i);[before[i],before[j]]=[before[j]!,before[i]!];}
      puzzle={kind,difficulty:d,tokens,before,order};
      break;
    }
  }
  return {state,puzzle};
}
export function prompt(p:Puzzle,stage:'reveal'|'answer') {
  if(p.kind==='memory'||p.kind==='symbols')return {kind:p.kind,difficulty:p.difficulty,length:p.sequence.length,
    ...(stage==='reveal'?{sequence:[...p.sequence]}:{})};
  if(p.kind==='number')return {kind:p.kind,difficulty:p.difficulty,rule:'constant-difference' as const,prefix:[...p.prefix]};
  if(p.kind==='logic')return {kind:p.kind,difficulty:p.difficulty,tokens:[...p.tokens],before:p.before.map(x=>[...x])};
  throw Error('puzzle-kind');
}
export function verifyAnswer(p:Puzzle,value:unknown) {
  if(p.kind==='number')return value===p.next;
  const expected='order' in p?p.order:p.sequence;
  return Array.isArray(value)&&value.length===expected.length&&expected.every((x,i)=>x===value[i]);
}
