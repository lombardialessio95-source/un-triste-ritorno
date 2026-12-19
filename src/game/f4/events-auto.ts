import { fullProfession } from '../f1/model.js';
import {append,frozen,getSlot,natural,operational,sample} from '../f1/model.js';
import type {Campaign,ID,RandomPort,Slot} from '../f1/model.js';
import {commandAuthority} from '../f1/crew.js';
import {changeBalances,swapEquipment} from '../f2/ship.js';
import type {Item} from '../f2/ship.js';
import type {EventId} from './events-catalogue.js';
export type Resources=Readonly<{fuel:number;materials:number;medical:number}>;
export type Signal=Readonly<{kind:'activate';effect:'mirror'|'dual'|'curse'}>|Readonly<{kind:'hint';decoded:boolean;recipient?:ID;shareFrom?:ID}>;
export type Timed=Readonly<{id:EventId;until:number;slot?:ID}>;
export type Offer=Readonly<{id:EventId;leader:ID|null;deputy:ID|null;advice:string|null;
  options:readonly string[];candidates:readonly ID[];target:ID|null;item:Item|null;round:number;maximum:number;
  votes:Readonly<Record<ID,string>>;actors:Readonly<Record<ID,ID>>;history:readonly Readonly<Record<ID,string>>[];
  stolen:Resources|null; prisoner:ID|null}>;
export type AutomaticEventReport=Readonly<{changes:readonly {key:'fuel'|'materials'|'medical'|'hull';before:number;after:number}[];affected:number;duration:number|null}>;
export type SpaceEvents=Readonly<{encounterTurn:number;pending:Offer|null;timed:readonly Timed[];
  log:readonly Readonly<{id:EventId;turn:number;summary:string;automaticReport?:AutomaticEventReport}>[];service:'repair'|'heal'|null;serviceTurn:number}>;
export type SpaceWorld<S>=Readonly<{campaign:Campaign;random:S;catalog:readonly Item[];events:SpaceEvents}>;
export type SpaceContext<S>=Readonly<{random:RandomPort<S>;rewardPool?:readonly Pick<Item,'slot'|'rarity'>[];
  canGrantHint?:boolean; canGrantPrivateHint?:boolean;deputy?:ID;activeNavigation?:readonly ('mirror'|'dual'|'curse')[];
  canSettleHiddenFuel?:boolean}>;
export type EventResult<S>=Readonly<{ok:true;world:SpaceWorld<S>;signals:readonly Signal[]}>|Readonly<{ok:false;reason:string}>;
export const zero:Resources={fuel:0,materials:0,medical:0};
export const resources=['fuel','materials','medical'] as const;
export const crew=(c:Campaign)=>c.slots.filter(s=>operational(c,s));
export function leader(c:Campaign){
  const a=commandAuthority(c);return a.kind==='ordinary'||a.kind==='temporary'?{player:a.player,slot:a.slot}:null;
}
export function deputy<S>(c:Campaign,ctx:SpaceContext<S>){
  const p=leader(c)?.player;
  const other=crew(c).filter(s=>s.controller!==p);
  return other.find(s=>fullProfession(s,'firstOfficer'))?.controller??other.find(s=>s.id===ctx.deputy)?.controller??null;
}
export function itemsOn<S>(w:SpaceWorld<S>,slots:readonly Slot[]){
  return slots.flatMap(s=>s.equipment.flatMap(id=>{const item=w.catalog.find(x=>x.id===id);
    return item?[{slot:s.id,item}]:[];}));
}
export function roller<S>(ctx:SpaceContext<S>,initial:S) {
  let state=initial;
  const roll=(min:number,max:number)=>{const x=sample(ctx.random,state,min,max);state=x.state;return x.value;};
  return {roll,pick:<T>(items:readonly T[])=>items[roll(0,items.length-1)]!,state:()=>state};
}
export const ok=<S>(world:SpaceWorld<S>,signals:readonly Signal[]=[]):EventResult<S>=>frozen({ok:true,world,signals});
export const reject=(reason:string)=>({ok:false as const,reason});
export function finish<S>(w:SpaceWorld<S>,id:EventId,summary:string,signals:readonly Signal[]=[]):EventResult<S>{
  const c=w.campaign, ended=!c.outcome&&c.ship.hull===0?append({...c,phase:'terminal',outcome:'defeat'},'defeat'):c;
  return ok({...w,campaign:ended,events:{...w.events,pending:null,timed:ended.outcome?[]:w.events.timed,
    log:[...w.events.log,{id,turn:c.turn,summary}]}},signals);
}
export function change<S>(w:SpaceWorld<S>,delta:Partial<Resources>):SpaceWorld<S>{
  const ship=changeBalances(w.campaign.ship,delta);if(!ship)throw Error('resource-bounds');
  return {...w,campaign:{...w.campaign,ship}};
}
export const lose=<S>(w:SpaceWorld<S>,key:keyof Resources,n:number,floor=0)=>
  change(w,{[key]:-Math.min(n,Math.max(0,w.campaign.ship[key]-floor))});
export function hull<S>(w:SpaceWorld<S>,delta:number):SpaceWorld<S>{
  return {...w,campaign:{...w.campaign,ship:{...w.campaign.ship,hull:Math.max(0,Math.min(100,w.campaign.ship.hull+delta))}}};
}
export function slot<S>(w:SpaceWorld<S>,id:ID,f:(s:Slot)=>Slot):SpaceWorld<S>{
  return {...w,campaign:{...w.campaign,slots:w.campaign.slots.map(p=>p.id===id?f(p):p)}};
}
export const hp=<S>(w:SpaceWorld<S>,people:readonly Slot[],delta:number)=>
  people.reduce((out,p)=>slot(out,p.id,s=>({...s,hp:Math.max(1,Math.min(s.maxHp,s.hp+delta))})),w);
export function reward<S>(w:SpaceWorld<S>,ctx:SpaceContext<S>,r:ReturnType<typeof roller<S>>,id:EventId):Item{
  const key='ev_'+w.campaign.turn+'_'+id;
  if(w.catalog.some(i=>i.id===key)||!ctx.rewardPool?.length)throw Error('reward');
  const i=r.pick(ctx.rewardPool);return {id:key,slot:i.slot,rarity:i.rarity};
}
export function grant<S>(w:SpaceWorld<S>,item:Item,to:ID|null):SpaceWorld<S>{
  const catalog=[...w.catalog,item];
  if(!to)return {...w,catalog,campaign:{...w.campaign,armory:[...w.campaign.armory,item.id]}};
  const s=getSlot(w.campaign,to);if(!s||!operational(w.campaign,s))throw Error('reward-target');
  const old=w.catalog.find(x=>x.slot===item.slot&&s.equipment.includes(x.id));
  const next=swapEquipment(s,item.slot,item,w.catalog);if(!next)throw Error('equipment');
  const updated=slot(w,to,()=>next);
  return {...updated,catalog,campaign:{...updated.campaign,armory:old?[...w.campaign.armory,old.id]:w.campaign.armory}};
}
export function destroy<S>(w:SpaceWorld<S>,id:ID,item:Item){
  const s=getSlot(w.campaign,id);if(!s?.equipment.includes(item.id))throw Error('item');
  const next=swapEquipment(s,item.slot,null,w.catalog);if(!next)throw Error('equipment');
  return slot(w,id,()=>next);
}
export function outcome(old:Campaign,next:Campaign){
  const labels={fuel:'carburante',materials:'ricambi',medical:'scorte mediche',hull:'scafo'};
  const parts=([...resources,'hull'] as const).flatMap(k=>{
    const d=next.ship[k]-old.ship[k];return d?[labels[k]+' '+(d>0?'+':'')+d]:[];});
  const n=next.slots.filter(s=>s.hp!==getSlot(old,s.id)?.hp).length;
  if(n)parts.push('Personaggi con PV aggiornati: '+n);
  return parts.join(' · ');
}
export function automatic<S>(w:SpaceWorld<S>,id:EventId,ctx:SpaceContext<S>):EventResult<S>{
  const rng=roller(ctx,w.random),d=rng.roll,c=w.campaign,pcs=crew(c),hurt=pcs.filter(s=>s.hp<s.maxHp),signals:Signal[]=[];
  let out=w,detail='';
  const damage=(a:number,b:number)=>hull(out,-Math.ceil(c.ship.hull*d(a,b)/100));
  switch(id){
    case 'P01':{const p=d(1,100);out=change(w,p<=25?{fuel:d(3,5)}:p<=60?{materials:d(4,6)}:p<=95?
      {medical:d(4,6)}:{fuel:d(2,3),materials:d(2,3),medical:d(2,3)});break;}
    case 'P02':out=change(w,{fuel:d(2,4)});break;
    case 'P03':out=hull(w,d(20,30));break;
    case 'P04':out=hp(w,hurt,10);break;
    case 'P05':out=hp(w,[rng.pick(hurt)],25);break;
    case 'P06':out=grant(w,reward(w,ctx,rng,id),null);detail='Oggetto in armeria.';break;
    case 'P07':out=change(w,{materials:d(3,5),medical:d(2,3)});break;
    case 'P08':signals.push({kind:'hint',decoded:false});detail='Nuovo indizio cifrato.';break;
    case 'P09':out=change(w,{fuel:d(2,3),medical:d(2,3)});break;
    case 'P10':out=change(hull(w,15),{materials:d(2,3)});break;
    case 'N01':{const p=d(1,100);out=p<=50||p<=75&&c.ship.materials===0||p>75&&c.ship.medical===0
      ?damage(5,15):lose(w,p<=75?'materials':'medical',d(2,3));break;}
    case 'N02':out=lose(w,'fuel',d(1,2),1);break;
    case 'N03':out=lose(w,'materials',d(2,4));break;
    case 'N04':out=lose(w,'medical',d(2,4));break;
    case 'N05':out=damage(5,10);break;
    case 'N06':out=hp(w,[rng.pick(pcs.filter(s=>s.hp>1))],-d(10,20));break;
    case 'N07':out=hp(w,pcs,-5);break;
    case 'N08':{const x=rng.pick(itemsOn(w,pcs));out=destroy(w,x.slot,x.item);detail='Perso '+x.item.id+'.';break;}
    case 'N09':out=lose(lose(w,'materials',2),'medical',2);break;
    case 'N10':out=lose(damage(10,15),'materials',d(1,2));break;
    default:return reject('automatic');
  }
  return finish({...out,random:rng.state()},id,[outcome(c,out.campaign),detail].filter(Boolean).join(' '),signals);
}
export const pending=<S>(w:SpaceWorld<S>,o:Offer):SpaceWorld<S>=>({...w,events:{...w.events,pending:o}});
export function timed<S>(w:SpaceWorld<S>,id:EventId,n:number,who?:ID):SpaceWorld<S>{
  const until=w.campaign.turn+n;if(!natural(until))throw Error('turn-overflow');
  const out=who?slot(w,who,p=>({...p,unavailable:true})):w;
  return {...out,events:{...out.events,timed:[...out.events.timed,who?{id,until,slot:who}:{id,until}]}};
}
export function canSteal(c:Campaign){return c.ship.fuel>5||c.ship.materials>0||c.ship.medical>0;}
export function theft<S>(w:SpaceWorld<S>,r:ReturnType<typeof roller<S>>,prior:Resources=zero){
  const choices=resources.filter(k=>w.campaign.ship[k]>(k==='fuel'?5:0));
  if(!choices.length)return {world:w,loot:prior};
  const key=r.pick(choices),stock=w.campaign.ship[key],qty=key==='fuel'?Math.min(2,stock-5):
    Number((BigInt(stock)*BigInt(r.roll(10,30))+99n)/100n);
  const loot={...prior,[key]:prior[key]+qty};if(!natural(loot[key]))throw Error('resource-overflow');
  return {world:lose(w,key,qty),loot};
}
export function freePrisoner<S>(w:SpaceWorld<S>,id:ID,abandoned:boolean){
  return slot(w,id,s=>{
    if(s.life!=='active')return s;
    if(!abandoned)return {...s,unavailable:false};
    let current=s;
    for(const item of w.catalog.filter(x=>s.equipment.includes(x.id))){
      const next=swapEquipment(current,item.slot,null,w.catalog);if(!next)throw Error('equipment');
      current=next;
    }
    return {...current,equipment:[],hp:Math.max(1,Math.floor(current.maxHp/2)),unavailable:false};
  });
}
