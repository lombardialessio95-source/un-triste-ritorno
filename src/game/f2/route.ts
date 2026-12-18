import { fullProfession } from '../f1/model.js';
import { commandAuthority } from '../f1/crew.js';
import { getSlot, operational, sample } from '../f1/model.js';
import type { Campaign, ID, RandomPort } from '../f1/model.js';
import { canVisit, coordinates } from './galaxy.js';
import type { Coordinate, Destination, Galaxy } from './galaxy.js';

export type Effects=Readonly<{dualFrom:number|null; curseFrom:number|null; mirror:Readonly<{from:number; left:number}>|null;
  penaltyTurn:number|null}>;
export const noEffects:Effects=Object.freeze({dualFrom:null,curseFrom:null,mirror:null,penaltyTurn:null});
export type Ballot=Readonly<{
  turn:number; proposal:Coordinate|null; votes:readonly Readonly<{coordinate:Coordinate; approved:boolean}>[];
  substitute:ID|null; proposer:ID|null;
}>;
export const ballot=(turn:number):Ballot=>({turn,proposal:null,votes:[],substitute:null,proposer:null});
function active(from:number|null,turn:number,span:number) {return from!==null&&turn>from&&turn-from<=span;}
export function navigator(c:Campaign,b:Ballot,e:Effects) {
  const a=commandAuthority(c);
  if(a.kind!=='ordinary'&&a.kind!=='temporary')return null;
  const available=c.slots.filter(s=>operational(c,s));
  const controller=available.find(s=>s.id===a.slot);
  if(controller?.location!=='ship')return null;
  if(!active(e.dualFrom,c.turn,3)||new Set(available.map(s=>s.controller)).size<2)return {commander:a.player,needsSecond:false,second:null};
  const offic=available.find(s=>fullProfession(s,'firstOfficer')&&s.controller!==a.player);
  const replacement=b.substitute?getSlot(c,b.substitute):undefined;
  const second=offic??(replacement&&operational(c,replacement)&&replacement.controller!==a.player?replacement:undefined);
  return {commander:a.player,needsSecond:true,second:second?.controller??null};
}
export function simulateJump<S>(c:Campaign,g:Galaxy,e:Effects,destination:Coordinate,port:RandomPort<S>,initial:S) {
  if(c.phase!=='navigation'||c.ship.fuel<1||!canVisit(g,destination))return null;
  let state=initial, actual=destination, effects=e;
  const mirror=e.mirror;
  if(mirror&&c.turn>mirror.from) {
    const candidates=coordinates.filter(x=>x!==g.target&&canVisit(g,x));
    if(!candidates.length)effects={...effects,mirror:null};
    else {
      const roll=sample(port,state,0,candidates.length-1);state=roll.state;
      actual=candidates[roll.value]!;
      const palindrome=actual[0]===actual[2], left=mirror.left-1;
      effects={...effects,mirror:palindrome||left===0?null:{...mirror,left},
        penaltyTurn:!palindrome&&left===0?c.turn:effects.penaltyTurn};
    }
  }
  let hull=c.ship.hull;
  if(active(e.curseFrom,c.turn,5)){
    const drawn=sample(port,state,5,10);state=drawn.state;hull=Math.max(0,hull-Math.ceil(hull*drawn.value/100));
  }
  const result:'winning'|'continuing'=actual===g.target?'winning':'continuing';
  const arrival=hull>0;
  const at:Destination|'winning'|null=arrival?(result==='winning'?'winning':g.locations[actual]??null):null;
  if(arrival&&at===null)return null;
  return {state,effects,actual,result,hull,fuel:c.ship.fuel-1,at,
    galaxy:arrival?{...g,current:actual,visited:[...g.visited,actual]}:g};
}
