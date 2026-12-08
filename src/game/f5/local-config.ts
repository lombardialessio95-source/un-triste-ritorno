import type { ID, Setup, RandomPort, Role, Specialty } from '../f1/index.js';
import { roles } from '../f1/index.js';
import type { Layout, VoyageSettings } from '../f2/index.js';
export const specialties=['firstOfficer','security','engineer','communications','medic'] as const;
export const names=Object.freeze({commander:'Comandante',firstOfficer:'Primo ufficiale',security:'Sicurezza',
  engineer:'Ingegnere',communications:'Comunicazioni',medic:'Medico',ensign:'Guardiamarina'});
const distributions:Readonly<Record<number,readonly number[]>>={3:[2,3],4:[2,2,1],5:[2,1,1,1]};
export function suggest(n:number):ID[] {
  const counts=distributions[n]??Array<number>(n-1).fill(1);
  return ['p0',...counts.flatMap((c,i)=>Array<string>(c).fill('p'+(i+1)))];
}
export function setup(n:number, roster:readonly string[], holders:readonly ID[], focus:readonly Specialty[]):Setup {
  return {id:'local-campaign',baseHp:localSettings.baseHp,players:Array.from({length:n},(_,i)=>({id:'p'+i,name:roster[i]??''})),
    assignments:holders.map((holder,i)=>{
      const role:Role=roles[i]??'ensign';
      return {id:'s'+i,holder,label:role==='ensign'?names.ensign+' '+(i+1):names[role],role,
        ...(role==='ensign'?{specialty:focus[i-6]!}:{})};
    })};
}
// Stable, reproducible RNG for sessions of local verification only (CORE-C family, no product decision).
export const random:RandomPort<number>={
  between(seed,min,max) {
    const length=max-min+1, domain=0xffffffff;
    if(!Number.isSafeInteger(length)||length<1||length>domain)throw Error('rng-domain');
    const ceiling=domain-domain%length;
    let value=seed>>>0||1;
    do { value^=value<<13; value^=value>>>17; value^=value<<5; value>>>=0; } while(value-1>=ceiling);
    return {state:value,value:min+(value-1)%length};
  }
};
export const localSettings:VoyageSettings<number>={random,
  baseHp:{commander:100,firstOfficer:110,engineer:90,communications:80,security:120,medic:90,ensign:80},
  puzzles:{easy:{length:3,stepMax:2},medium:{length:4,stepMax:5},hard:{length:5,stepMax:9}}};
// Explicit local test itinerary, not the still-unapproved 65/30/5 layout algorithm.
export const localLayout:Layout<number>=(state,cells)=>({state,kinds:cells.map(c=>
  c.endsWith('1')?'merchant':c.endsWith('2')?'event':'planet')});
