import { fullProfession, militaryGrade } from '../f1/model.js';
import { commandAuthority } from '../f1/crew.js';
import { getSlot, natural, operational, roles, sample } from '../f1/model.js';
import type { Campaign, ID, RandomPort, Ship, Slot } from '../f1/model.js';

export const categories=['weapon','armor','accessory'] as const;
export type Category=typeof categories[number];
export type Rarity='common'|'rare'|'veryRare';
export type Item=Readonly<{id:ID; slot:Category; rarity:Rarity}>;
export type Stock=Readonly<{materials:number; medical:number; items:readonly Item[]}>;
export type Market=Readonly<{id:ID;turn:number;stock:Stock}>;
export type Commerce=
  | Readonly<{kind:'buyLot'; item:'materials'|'medical'}>
  | Readonly<{kind:'buyItem'|'sellItem'; item:ID}>;
export type Equip=Readonly<{kind:'equip'; actor:ID; slot:Category; item:ID|null}>;
const tiers={common:0,rare:1,veryRare:2} as const;
export function itemBonus(item:Item) {
  return ({weapon:[4,7,10],armor:[2,4,6],accessory:[10,20,30]} as const)[item.slot][tiers[item.rarity]];
}
export const buyPrice=(item:Item)=>2*(tiers[item.rarity]+1);
export const sellPrice=(item:Item)=>tiers[item.rarity]+1;
export function createMarket<S>(id:ID,turn:number,port:RandomPort<S>,random:S) {
  let state=random;
  const items=categories.map((slot):Item=>{
    const draw=sample(port,state,1,100);state=draw.state;
    return {id:id+'_'+slot,slot,rarity:draw.value<=60?'common':draw.value<=90?'rare':'veryRare'};
  });
  return {state,market:{id,turn,stock:{materials:2,medical:2,items}} satisfies Market};
}
export function yieldFor(slot:Slot,resource:Exclude<keyof Ship,'hull'>,guaranteedEasyFuel=false) {
  const specialty=resource==='medical'?'medic':'engineer';
  const official=fullProfession(slot,specialty);
  const cadet=slot.role==='ensign'&&slot.specialty===specialty;
  return resource==='fuel'&&guaranteedEasyFuel ? official?2:1 : official?3:cadet?2:1;
}
/** The arrival/battle engines adjudicate the origin of a delta. Additions never wrap. */
export function changeBalances(ship:Ship,delta:Partial<Pick<Ship,'fuel'|'materials'|'medical'>>) {
  const next={...ship};
  for(const key of ['fuel','materials','medical'] as const) {
    const d=delta[key]??0;
    if(!Number.isSafeInteger(d)||!natural(ship[key]+d))return null;
    next[key]+=d;
  }
  return next;
}
function equipped(s:Slot,category:Category,catalog:readonly Item[]) {
  return catalog.find(item=>item.slot===category&&s.equipment.includes(item.id));
}
/** Rule 128/162. Only the accessory changes the max HP; preserve the ratio. */
export function swapEquipment(slot:Slot,category:Category,item:Item|null,catalog:readonly Item[]) {
  const prior=equipped(slot,category,catalog);
  const equipment=slot.equipment.filter(id=>id!==prior?.id);
  if(item)equipment.push(item.id);
  if(category!=='accessory')return {...slot,equipment};
  const maxHp=slot.maxHp-(prior?itemBonus(prior):0)+(item?itemBonus(item):0);
  if(!natural(maxHp)||maxHp===0)return null;
  const hp=slot.hp===0?0:Math.max(1,Number(BigInt(slot.hp)*BigInt(maxHp)/BigInt(slot.maxHp)));
  return {...slot,equipment,maxHp,hp};
}
export function applyEquip(c:Campaign,player:ID,command:Equip,catalog:readonly Item[]) {
  const actor=getSlot(c,command.actor);
  if(c.phase!=='operations'||!actor||!operational(c,actor)||actor.location!=='ship'||actor.controller!==player||
    !categories.includes(command.slot))return null;
  const item=command.item===null?null:catalog.find(x=>x.id===command.item);
  if(command.item!==null&&(!item||item.slot!==command.slot||!c.armory.includes(item.id)))return null;
  const old=equipped(actor,command.slot,catalog);
  if(!item&&!old)return null;
  const moved=swapEquipment(actor,command.slot,item??null,catalog);
  if(!moved)return null;
  const armory=c.armory.filter(x=>x!==item?.id);
  if(old)armory.push(old.id);
  return {...c,armory,slots:c.slots.map(x=>x.id===actor.id?moved:x)};
}
export function spaceTrade(c:Campaign,player:ID,m:Market,action:Commerce,catalog:readonly Item[]) {
  const authority=commandAuthority(c);
  if(m.turn!==c.turn||!['encounter','operations'].includes(c.phase)||
     (authority.kind!=='ordinary'&&authority.kind!=='temporary')||authority.player!==player)return null;
  const result=priceTrade(c.ship,m.stock,action,
    action.kind==='sellItem'?catalog.find(i=>i.id===action.item&&c.armory.includes(i.id)):undefined);
  if(!result)return null;
  const armory=action.kind==='sellItem'?c.armory.filter(id=>id!==action.item):
    result.item?[...c.armory,result.item.id]:c.armory;
  if(new Set(armory).size!==armory.length)return null;
  return {campaign:{...c,ship:result.ship,armory},market:{...m,stock:result.stock}};
}
function priceTrade(ship:Ship,stock:Stock,action:Commerce,sold?:Item) {
  if(action.kind==='buyLot') {
    if(!['materials','medical'].includes(action.item)||stock[action.item]<1)return null;
    const paid=changeBalances(ship,{fuel:-1,[action.item]:3});
    return paid?{ship:paid,stock:{...stock,[action.item]:stock[action.item]-1}}:null;
  }
  if(action.kind==='buyItem') {
    const item=stock.items.find(i=>i.id===action.item);
    if(!item)return null;
    const paid=changeBalances(ship,{fuel:-buyPrice(item)});
    return paid?{ship:paid,stock:{...stock,items:stock.items.filter(i=>i.id!==item.id)},item}:null;
  }
  const paid=sold?changeBalances(ship,{fuel:sellPrice(sold)}):null;
  return paid?{ship:paid,stock}:null;
}
export type PlanetVisit=Readonly<{
  market:Market; room:ID; connected:boolean; combat:boolean;
  entered:readonly ID[]; loot:readonly ID[]; materials:number; medical:number;
}>;
export function planetAuthority(c:Campaign,context:PlanetVisit) {
  const group=c.slots.filter(s=>operational(c,s)&&s.location!=='ship'&&s.location.room===context.room);
  if(context.combat||!group.length||context.market.turn!==c.turn||!['encounter','operations'].includes(c.phase))return null;
  if(context.connected) {
    const a=commandAuthority(c);
    return a.kind==='ordinary'||a.kind==='temporary'?a.player:null;
  }
  if(new Set(context.entered).size!==context.entered.length||group.some(s=>!context.entered.includes(s.id)))return null;
  const rank=[...roles,'ensign'];
  return [...group].sort((a,b)=>rank.indexOf(militaryGrade(a))-rank.indexOf(militaryGrade(b))||
    context.entered.indexOf(a.id)-context.entered.indexOf(b.id))[0]?.controller??null;
}
/** F3 must supply the live expedition ledger and reconcile delivery; never substitute ship armory on a planet. */
export function planetTrade(c:Campaign,player:ID,v:PlanetVisit,action:Commerce,catalog:readonly Item[],
    member?:ID) {
  if(planetAuthority(c,v)!==player)return null;
  const wearer=member?getSlot(c,member):undefined;
  if(member&&(!wearer||wearer.life!=='active'||wearer.location==='ship'||wearer.location.room!==v.room))return null;
  const sold=action.kind==='sellItem'?catalog.find(i=>i.id===action.item&&
    (member?wearer?.equipment.includes(i.id):v.loot.includes(i.id))):undefined;
  // Lots update the expedition counters, not the ship. No transient addition to ship counters.
  if(action.kind==='buyLot') {
    if(!['materials','medical'].includes(action.item)||v.market.stock[action.item]<1)return null;
    const paid=changeBalances(c.ship,{fuel:-1}), total=v[action.item]+3;
    if(!paid||!natural(total))return null;
    return {campaign:{...c,ship:paid},visit:{...v,[action.item]:total,
      market:{...v.market,stock:{...v.market.stock,[action.item]:v.market.stock[action.item]-1}}}};
  }
  const trade=priceTrade(c.ship,v.market.stock,action,sold);
  if(!trade)return null;
  let loot=[...v.loot],slots=c.slots;
  if(action.kind==='sellItem') {
    if(!sold)return null;
    if(wearer) {
      const changed=swapEquipment(wearer,sold.slot,null,catalog);
      if(!changed)return null;
      slots=slots.map(s=>s.id===wearer.id?changed:s);
    } else loot=loot.filter(id=>id!==sold.id);
  } else if(trade.item) {
    if(wearer) {
      const old=equipped(wearer,trade.item.slot,catalog);
      const changed=swapEquipment(wearer,trade.item.slot,trade.item,catalog);
      if(!changed)return null;
      slots=slots.map(s=>s.id===wearer.id?changed:s);
      if(old)loot.push(old.id);
    } else loot.push(trade.item.id);
  }
  if(new Set(loot).size!==loot.length)return null;
  return {campaign:{...c,ship:trade.ship,slots},visit:{...v,loot,market:{...v.market,stock:trade.stock}}};
}

/** Commander adjudication transfers one already-issued object atomically, not a personal inventory. */
export function adjudicateEquip(c:Campaign,item:Item,prior:ID,winner:ID,catalog:readonly Item[]) {
  const old=getSlot(c,prior), target=getSlot(c,winner);
  if(c.phase!=='operations'||!old||!target||!operational(c,old)||!operational(c,target)||
    old.location!=='ship'||target.location!=='ship'||!old.equipment.includes(item.id)||
    c.armory.includes(item.id))return null;
  if(old===target)return c;
  const detached=swapEquipment(old,item.slot,null,catalog);
  const replacement=equipped(target,item.slot,catalog);
  const attached=swapEquipment(target,item.slot,item,catalog);
  if(!detached||!attached)return null;
  const armory=replacement?[...c.armory,replacement.id]:c.armory;
  if(new Set(armory).size!==armory.length)return null;
  return {...c,armory,slots:c.slots.map(x=>x===old?detached:x===target?attached:x)};
}
