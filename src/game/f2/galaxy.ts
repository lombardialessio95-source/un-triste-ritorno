import { frozen, sample } from '../f1/model.js';
import type { ID, RandomPort } from '../f1/model.js';
export type Digit = '1'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9';
export type Coordinate = `${Digit}${Digit}${Digit}`;
export const digits = ['1','2','3','4','5','6','7','8','9'] as const;
export const coordinates:readonly Coordinate[] = Object.freeze(digits.flatMap(a=>digits.flatMap(b=>digits.map(c=>`${a}${b}${c}` as const))));
export function coordinate(v:unknown):v is Coordinate {return typeof v==='string'&&/^[1-9]{3}$/.test(v);}
export type Destination = 'planet'|'event'|'merchant';
export type Galaxy = Readonly<{
  target:Coordinate; locations:Readonly<Partial<Record<Coordinate,Destination>>>;
  current:Coordinate|null; visited:readonly Coordinate[];
}>;
/** Explicit injected policy: no interpretation of the unresolved 65/30/5 rounding. */
export type Layout<S> = (state:S,cells:readonly Coordinate[])=>Readonly<{
  state:S; kinds:readonly Destination[];
}>;

export function createGalaxy<S>(random:RandomPort<S>,state:S,layout:Layout<S>,start:Coordinate|null=null) {
  if(start!==null&&!coordinate(start))throw Error('coordinate');
  const eligible=coordinates.filter(x=>x!==start);
  const draw=sample(random,state,0,eligible.length-1);
  const target=eligible[draw.value]!;
  const rest=Object.freeze(coordinates.filter(c=>c!==target));
  const placement=layout(draw.state,rest);
  if(placement.kinds.length!==rest.length||rest.some((_,i)=>!['planet','event','merchant'].includes(placement.kinds[i]??'')))
    throw Error('invalid-layout');
  const locations=Object.fromEntries(rest.map((c,i)=>[c,placement.kinds[i]!])) as Galaxy['locations'];
  const galaxy:Galaxy=frozen({target,locations,current:start,visited:start?[start]:[]});
  return {galaxy,state:placement.state};
}

export type Hint =
  | Readonly<{ kind:'coordinate'; value:Coordinate }>
  | Readonly<{ kind:'prefix'; value:`${Digit}${Digit}` }>
  | Readonly<{ kind:'digit'; value:Digit; position:0|1|2 }>;
export type Cipher = Readonly<{ id:ID; hint:Hint; attemptedTurn:number|null; decoded:boolean }>;
export function excludes(h:Hint,c:Coordinate) {
  switch(h.kind) {
    case 'coordinate':return h.value===c;
    case 'prefix':return c.startsWith(h.value);
    case 'digit':return c[h.position]===h.value;
  }
}
export function canVisit(g:Galaxy,c:unknown):c is Coordinate {return coordinate(c)&&!g.visited.includes(c);}
export function sectorView(g:Galaxy,sector:Digit,shared:readonly Cipher[]) {
  if(!digits.includes(sector))throw Error('sector');
  const known=shared.filter(x=>x.decoded).map(x=>x.hint);
  const visited=new Set(g.visited);
  return coordinates.filter(c=>c.startsWith(sector)).map(id=>({id,label:id,
    kind:id===g.current?'current' as const:visited.has(id)?'visited' as const:
      known.some(h=>excludes(h,id))?'excluded' as const:'candidate' as const,
    selectable:!visited.has(id)}));
}
function hints(kind:Hint['kind']):Hint[] {
  switch(kind) {
    case 'coordinate':return coordinates.map(value=>({kind,value}));
    case 'prefix':return digits.flatMap(a=>digits.map(b=>({kind,value:`${a}${b}` as const})));
    case 'digit':return ([0,1,2] as const).flatMap(position=>digits.map(value=>({kind,position,value})));
  }
}
export function usefulHints(g:Galaxy,clues:readonly Cipher[],kind:Hint['kind']):readonly Hint[] {
  const seen=new Set(g.visited);
  const known=clues.filter(x=>x.decoded);
  const remaining=coordinates.filter(c=>!seen.has(c)&&!known.some(x=>excludes(x.hint,c)));
  const same=(a:Hint,b:Hint)=>a.kind===b.kind&&a.value===b.value&&
    (a.kind!=='digit'||b.kind==='digit'&&a.position===b.position);
  return hints(kind).filter(h=>!excludes(h,g.target)&&!clues.some(x=>same(h,x.hint))&&remaining.some(c=>excludes(h,c)));
}
export function pickHint<S>(g:Galaxy,clues:readonly Cipher[],kind:Hint['kind'],port:RandomPort<S>,state:S) {
  const pool=usefulHints(g,clues,kind);
  if(!pool.length)return {state,hint:null};
  const draw=sample(port,state,0,pool.length-1);
  return {state:draw.state,hint:pool[draw.value]!};
}
