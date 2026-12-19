import { fullProfession, supports } from '../f1/model.js';
import { commandAuthority } from '../f1/crew.js';
import { frozen, getSlot, natural, operational, validId } from '../f1/model.js';
import type { Campaign, ID, Slot } from '../f1/model.js';
import { changeBalances, planetTrade, swapEquipment, yieldFor } from '../f2/ship.js';
import type { Commerce, Item, Market } from '../f2/ship.js';
import { neighbors, reachable } from './expedition-dungeon.js';
import type { Dungeon, Path, Room } from './expedition-dungeon.js';

type TradeRecord=Readonly<{player:ID;room:ID;action:Commerce;member?:ID}>;
type Loot=Readonly<{fuel:number;materials:number;items:readonly ID[]}>;
const emptyLoot:Loot=frozen({fuel:0,materials:0,items:[]});
export type Expedition=Readonly<{
  dungeon:Dungeon;status:'prepared'|'active'|'closed'|'declined';retreat:boolean;
  visited:readonly ID[];revealed:readonly ID[];resolved:readonly ID[];collected:readonly ID[];
  entries:Readonly<Record<ID,readonly ID[]>>;medical:number;loot:Loot;
  markets:Readonly<Record<ID,Market>>;pendingTrade:readonly TradeRecord[];visibleTrade:readonly TradeRecord[];
}>;
export type ExpeditionContext=Readonly<{
  catalog:readonly Item[];
  /** Remaining enemies by room from authoritative encounter state; missing entries use dungeon snapshot. */
  enemies?:Readonly<Record<ID,number>>;
  blockedRooms?:readonly ID[];
}>;
export type ExpeditionCommand=
  | Readonly<{kind:'dispatch';slots:readonly ID[];medical:number}>
  | Readonly<{kind:'move';actor:ID;room:ID}>
  | Readonly<{kind:'gather';actor:ID;deposit:ID}>
  | Readonly<{kind:'interact';actor:ID;equip?:boolean}>
  | Readonly<{kind:'recover';actor:ID;item:ID;equip?:boolean}>
  | Readonly<{kind:'care';actor:ID;target:ID}>
  | Readonly<{kind:'trade';room:ID;action:Commerce;member?:ID}>
  | Readonly<{kind:'recall';slot:ID}>
  | Readonly<{kind:'return';actor:ID}>
  | Readonly<{kind:'retreat'}> | Readonly<{kind:'decline'}>;
export type ExpeditionResult=Readonly<{campaign:Campaign;expedition:Expedition;catalog:readonly Item[];clue?:true}>;
export function prepareExpedition(dungeon:Dungeon):Expedition {
  return frozen({dungeon,status:'prepared',retreat:false,visited:[],revealed:[],resolved:[],collected:[],entries:{},
    medical:0,loot:emptyLoot,markets:Object.fromEntries(dungeon.rooms.flatMap(r=>r.event?.type==='merchant'?[[r.id,r.event.market]]:[])),
    pendingTrade:[],visibleTrade:[]});
}
function onSurface(c:Campaign,e:Expedition) {
  const rooms=new Set(e.dungeon.rooms.map(r=>r.id));
  return c.slots.filter(x=>x.life==='active'&&x.location!=='ship'&&rooms.has(x.location.room));
}
const findRoom=(e:Expedition,id:ID)=>e.dungeon.rooms.find(x=>x.id===id);
const isOpen=(e:Expedition,p:Path)=>(!p.gate||e.resolved.includes(p.gate))&&(!p.hidden||e.revealed.includes(p.id));
const enemiesIn=(r:Room,ctx:ExpeditionContext)=>ctx.enemies?.[r.id]??r.foes.length;
const blocked=(r:Room,ctx:ExpeditionContext)=>enemiesIn(r,ctx)>0||ctx.blockedRooms?.includes(r.id)===true;
function tradeIntent(value:unknown):Commerce|null {
  if(!value||typeof value!=='object'||!('kind' in value)||!('item' in value))return null;
  const {kind,item}=value;
  if(kind==='buyLot'&&(item==='materials'||item==='medical'))return {kind,item};
  if((kind==='buyItem'||kind==='sellItem')&&validId(item))return {kind,item};
  return null;
}
function owns(c:Campaign,e:Expedition,player:ID,id:ID) {
  const s=getSlot(c,id);
  if(!s||s.controller!==player||!operational(c,s)||s.location==='ship')return null;
  const room=findRoom(e,s.location.room);
  return room?{s,room}:null;
}
function put(c:Campaign,e:Expedition,slot:ID,room:ID) {
  const prior=e.entries[room]??[];
  return {campaign:{...c,slots:c.slots.map(x=>x.id===slot?{...x,location:{room}}:x)},
    expedition:{...e,visited:e.visited.includes(room)?e.visited:[...e.visited,room],
      entries:{...e.entries,[room]:[...prior.filter(x=>x!==slot),slot]}}};
}
function closeIfEmpty(c:Campaign,e:Expedition,livingReturn:boolean) {
  const keep=e.status==='active'&&onSurface(c,e).length===0;
  if(!keep)return {campaign:c,expedition:e};
  const roomIds=new Set(e.dungeon.rooms.map(r=>r.id));
  return {campaign:{...c,drops:c.drops.filter(d=>!roomIds.has(d.room))},expedition:{...e,status:'closed' as const,
    loot:emptyLoot,medical:0,
    visibleTrade:e.pendingTrade.length&&livingReturn?[...e.visibleTrade,...e.pendingTrade]:e.visibleTrade,pendingTrade:[]}};
}
export function reconcileExpedition(c:Campaign,e:Expedition,ctx?:ExpeditionContext) {
  if(c.turn!==e.dungeon.turn)return {campaign:c,expedition:e};
  const settled=closeIfEmpty(c,e,false);
  if(ctx&&settled.expedition.status==='active'&&e.retreat){
    const retreat=returning(c,e,onSurface(c,e).map(s=>s.id),ctx,true);
    if(typeof retreat!=='string')return retreat;
  }
  return settled;
}
// Retreat may cross a guarded room only by entering normal combat.
function retreatSteps(e:Expedition,room:ID){
  const open=(p:Parameters<typeof isOpen>[1])=>isOpen(e,p);
  const depth=reachable(e.dungeon,e.dungeon.entry,open,id=>e.visited.includes(id));
  return neighbors(e.dungeon,room,open).filter(id=>(depth.get(id)??Infinity) < (depth.get(room)??0));
}
function returning(c:Campaign,e:Expedition,ids:readonly ID[],ctx:ExpeditionContext,automatic:boolean) {
  const local=onSurface(c,e);
  const safe=automatic?reachable(e.dungeon,e.dungeon.entry,p=>isOpen(e,p),id=>{
    const r=findRoom(e,id);return !!r&&e.visited.includes(id)&&!blocked(r,ctx);
  }):null;
  const ready=local.filter(s=>{
    const r=s.location==='ship'?null:findRoom(e,s.location.room);
    return ids.includes(s.id)&&r&&!blocked(r,ctx)&&(r.id===e.dungeon.entry||safe?.has(r.id));
  });
  if(!ready.length)return 'return-route-unresolved';
  const last=ready.length===local.length;
  const ship=changeBalances(c.ship,{fuel:e.loot.fuel,materials:e.loot.materials,medical:last?e.medical:0});
  const armory=[...c.armory,...e.loot.items];
  if(!ship||new Set(armory).size!==armory.length)return 'return-ledger';
  const allowed=new Set(ready.map(s=>s.id));
  const campaign:Campaign={...c,ship,armory,slots:c.slots.map(s=>allowed.has(s.id)?{...s,location:'ship'}:s)};
  const expedition:Expedition={...e,loot:emptyLoot,medical:last?0:e.medical,
    visibleTrade:[...e.visibleTrade,...e.pendingTrade],pendingTrade:[]};
  return closeIfEmpty(campaign,expedition,true);
}

/** Pure tablet authority. Pass through F1's shared sequencer for retries, pause, and atomic commits. */
export function expeditionAction(c:Campaign,e:Expedition,player:ID,op:ExpeditionCommand,ctx:ExpeditionContext):ExpeditionResult|string {
  if(!op||typeof op!=='object'||!validId(player)||c.turn!==e.dungeon.turn||e.status==='closed'||e.status==='declined'||c.outcome)return 'expedition';
  const work=c.phase==='encounter'||c.phase==='operations';
  const returnStep=c.phase==='passiveIntercept'||c.phase==='return';
  if(!work&&!returnStep)return 'phase';
  if(returnStep&&!['return','retreat','recall','move'].includes(op.kind))return 'phase';
  const authority=commandAuthority(c);
  const command=(authority.kind==='ordinary'||authority.kind==='temporary')&&authority.player===player;
  const result=(campaign:Campaign,expedition:Expedition,catalog=ctx.catalog,clue?:true):ExpeditionResult=>
    ({campaign,expedition,catalog,...(clue?{clue}:{})});
  if(op.kind==='decline')return command&&e.status==='prepared'?result(c,{...e,status:'declined'}):'command';
  if(op.kind==='dispatch'){
    if(!work||!command||e.retreat||e.status==='active'&&!e.dungeon.connected||
      !Array.isArray(op.slots)||!op.slots.length||op.slots.length+onSurface(c,e).length>4||
      !op.slots.every(validId)||new Set(op.slots).size!==op.slots.length||
      !natural(op.medical))return 'dispatch';
    if(op.slots.some(id=>{const p=getSlot(c,id);return !p||!operational(c,p)||p.location!=='ship';}))return 'dispatch';
    const ship=changeBalances(c.ship,{medical:-op.medical}),medical=e.medical+op.medical;
    if(!ship||!natural(medical))return 'reserves';
    let campaign={...c,ship},expedition:Expedition={...e,status:'active',medical};
    for(const id of [...op.slots].sort()){
      const located=put(campaign,expedition,id,e.dungeon.entry);
      campaign=located.campaign;expedition=located.expedition;
    }
    return result(campaign,expedition);
  }
  if(e.status!=='active')return 'expedition';
  if(op.kind==='trade'){
    const r=findRoom(e,op.room), market=e.markets[op.room], action=tradeIntent(op.action);
    if(!work||e.retreat||!r||!market||!action||!e.visited.includes(r.id)||blocked(r,ctx)||
      op.member!==undefined&&(!validId(op.member)||action.kind==='buyLot'))return 'trade';
    const stock=market.stock.items.find(x=>action.kind==='buyItem'&&x.id===action.item);
    const next=planetTrade(c,player,{market,room:r.id,connected:e.dungeon.connected,combat:false,
      entered:e.entries[r.id]??[],loot:e.loot.items,materials:e.loot.materials,medical:e.medical},
      action,ctx.catalog,op.member);
    if(!next)return 'trade';
    const v=next.visit;
    const rec:TradeRecord={player,room:r.id,action,...(op.member!==undefined?{member:op.member}:{})};
    return result(next.campaign,{...e,medical:v.medical,loot:{...e.loot,materials:v.materials,items:v.loot},
      markets:{...e.markets,[r.id]:v.market},...(e.dungeon.connected?{visibleTrade:[...e.visibleTrade,rec]}:
        {pendingTrade:[...e.pendingTrade,rec]})},stock&&!ctx.catalog.some(i=>i.id===stock.id)?[...ctx.catalog,stock]:ctx.catalog);
  }
  if(op.kind==='retreat'||op.kind==='recall'){
    if(!command||!e.dungeon.connected)return 'command';
    if(op.kind==='recall'&&!onSurface(c,e).some(s=>s.id===op.slot))return 'actor';
    const next=op.kind==='retreat'?{...e,retreat:true}:e;
    const out=returning(c,next,op.kind==='retreat'?onSurface(c,e).map(s=>s.id):[op.slot],ctx,true);
    if(typeof out==='string')return op.kind==='retreat'&&out==='return-route-unresolved'&&!e.retreat?result(c,next):out;
    return result(out.campaign,out.expedition);
  }
  if(!('actor' in op))return 'expedition-action';
  const actor=owns(c,e,player,op.actor);
  if(!actor)return 'actor';
  const {s,room}=actor;
  if(blocked(room,ctx))return 'combat';
  if(op.kind==='return'){
    const out=returning(c,e,[s.id],ctx,e.retreat);
    return typeof out==='string'?out:result(out.campaign,out.expedition);
  }
  if(e.retreat&&!(op.kind==='move'&&retreatSteps(e,room.id).includes(op.room)))return 'retreat';
  if(op.kind==='move'){
    if((returnStep&&!e.visited.includes(op.room))||!neighbors(e.dungeon,room.id,p=>isOpen(e,p)).includes(op.room))return 'path';
    const moved=put(c,e,s.id,op.room);
    return result(moved.campaign,moved.expedition);
  }
  if(op.kind==='gather'){
    const d=room.deposits.find(x=>x.id===op.deposit);
    if(!d||e.collected.includes(d.id)||d.gate&&!e.resolved.includes(d.gate))return 'deposit';
    const count=yieldFor(s,d.resource,d.easy), next={...e,collected:[...e.collected,d.id]};
    if(d.resource==='medical'){
      const med=e.medical+count;
      return natural(med)?result(c,{...next,medical:med}):'reserves';
    }
    const q=e.loot[d.resource]+count;
    return natural(q)?result(c,{...next,loot:{...e.loot,[d.resource]:q}}):'reserves';
  }
  if(op.kind==='care'){
    const target=getSlot(c,op.target);
    if(!target||target.life!=='active'||target.location==='ship'||target.location.room!==room.id)return 'target';
    if(target.hp>=target.maxHp)return 'no-effect-unresolved';
    const cost=fullProfession(s,'medic')?1:s.role==='ensign'&&s.specialty==='medic'?2:3;
    if(e.medical<cost)return 'reserves';
    return result({...c,slots:c.slots.map(x=>x===target?{...x,hp:x.hp+Math.min(20,x.maxHp-x.hp)}:x)},
      {...e,medical:e.medical-cost});
  }
  const findItem=(item:Item,wear:boolean,base:Campaign,next:Expedition,catalog:readonly Item[])=>{
    if(base.armory.includes(item.id)||next.loot.items.includes(item.id)||base.slots.some(x=>x.equipment.includes(item.id)))return 'item';
    if(!wear)return result(base,{...next,loot:{...next.loot,items:[...next.loot.items,item.id]}},catalog);
    const old=catalog.find(x=>x.slot===item.slot&&s.equipment.includes(x.id));
    const worn=swapEquipment(s,item.slot,item,catalog);
    if(!worn)return 'item';
    return result({...base,slots:base.slots.map(x=>x.id===s.id?worn:x)},
      {...next,loot:{...next.loot,items:old?[...next.loot.items,old.id]:next.loot.items}},catalog);
  };
  if(op.kind==='recover'){
    const dropped=c.drops.find(x=>x.room===room.id&&x.item===op.item);
    const item=ctx.catalog.find(x=>x.id===op.item);
    if(!dropped||!item)return 'item';
    return findItem(item,op.equip===true,{...c,drops:c.drops.filter(x=>x!==dropped)},e,ctx.catalog);
  }
  if(op.kind!=='interact')return 'expedition-action';
  const evt=room.event;
  if(!evt||evt.type==='merchant'||e.resolved.includes(evt.id))return 'interaction';
  if('specialty' in evt&&!supports(s,evt.specialty))return 'specialty';
  const next={...e,resolved:[...e.resolved,evt.id]};
  if(evt.type==='signal')return result(c,{...next,revealed:[...next.revealed,evt.path]});
  if(evt.type==='terminal'||evt.type==='prisoner')return result(c,next,ctx.catalog,true);
  if(evt.type==='locker')return findItem(evt.item,op.equip===true,c,next,[...ctx.catalog,evt.item]);
  return result(c,next);
}

/** Called only with a successfully resolved combat flee, never by phone commands. */
export function expeditionFlee(c:Campaign,e:Expedition,slot:ID,to:ID) {
  const pos=getSlot(c,slot)?.location;
  if(c.turn!==e.dungeon.turn||c.outcome||e.status!=='active'||getSlot(c,slot)?.life!=='active'||!pos||pos==='ship'||!neighbors(e.dungeon,pos.room,p=>isOpen(e,p)).includes(to))return null;
  return put(c,e,slot,to);
}

const publicMechanism=(r:Room,e:Expedition):'door'|'teleport'|'trap'|undefined=>{
  const event=r.event;
  if(!e.dungeon.connected||!event||e.resolved.includes(event.id))return undefined;
  return event.type==='door'||event.type==='teleport'||event.type==='trap'?event.type:undefined;
};
type PublicMap=Readonly<{
  rooms:readonly Readonly<{id:ID;column:number;row:number;known:boolean;hasResources:boolean;mechanism?:'door'|'teleport'|'trap';enemies:number;occupants:readonly ID[]}>[];
  paths:readonly Readonly<{a:ID;b:ID}>[];
}>;
function publicMap(c:Campaign,e:Expedition,ctx:ExpeditionContext):PublicMap {
  const visible=new Set(e.visited),unknown=new Set(e.visited.flatMap(id=>neighbors(e.dungeon,id,p=>isOpen(e,p))));
  return {
    rooms:e.dungeon.rooms.flatMap<PublicMap["rooms"][number]>(r=>visible.has(r.id)?[{
      id:r.id,column:r.column+1,row:r.row+1,known:true,hasResources:r.deposits.some(d=>!e.collected.includes(d.id)),
      ...(publicMechanism(r,e)?{mechanism:publicMechanism(r,e)}:{}),
      enemies:enemiesIn(r,ctx),occupants:onSurface(c,e).filter(s=>s.location!=='ship'&&s.location.room===r.id).map(s=>s.id)
    }]:unknown.has(r.id)?[{id:r.id,column:r.column+1,row:r.row+1,known:false,hasResources:false,enemies:0,occupants:[]}]:[]),
    paths:e.dungeon.paths.filter(p=>isOpen(e,p)&&(visible.has(p.a)||visible.has(p.b))).map(({a,b})=>({a,b}))
  };
}

export function expeditionPublic(c:Campaign,e:Expedition,ctx:ExpeditionContext={catalog:[]}) {
  // The generic map is public (13, 190), not an inter-room channel for
  // detailed local observations. Keep discovered paths when the link is lost.
  const map=publicMap(c,e,ctx);
  return {
    status:e.status,retreat:e.retreat,connected:e.status==='active'?e.dungeon.connected:null,
    theme:(e.status==='active'||e.status==='closed')?e.dungeon.theme:null,
    report:e.status==='closed'&&e.dungeon.special?'dungeon-special-avviso-precedente':null,
    ...map,trades:e.visibleTrade
  };
}
export function expeditionPersonal(c:Campaign,e:Expedition,player:ID,ctx:ExpeditionContext={catalog:[]}) {
  const authority=commandAuthority(c);
  const specialWarning=e.status==='prepared'&&e.dungeon.special&&(authority.kind==='ordinary'||authority.kind==='temporary')&&authority.player===player;
  const local=onSurface(c,e).filter(s=>s.controller===player&&operational(c,s));
  const returnOnly=c.phase==='passiveIntercept'||c.phase==='return';
  return {specialWarning,medical:local.length?e.medical:null,
    rooms:local.flatMap(s=>{
      const r=s.location==='ship'?undefined:findRoom(e,s.location.room);
      if(!r)return [];
      const event=r.event&&r.event.type!=='merchant'&&!e.resolved.includes(r.event.id)?r.event.type:null;
      return [{slot:s.id,room:r.id,canReturn:r.id===e.dungeon.entry&&!blocked(r,ctx),
        destinations:blocked(r,ctx)?[]:e.retreat?retreatSteps(e,r.id):neighbors(e.dungeon,r.id,p=>isOpen(e,p)).filter(id=>!returnOnly||e.visited.includes(id)),
        deposits:r.deposits.filter(d=>!e.collected.includes(d.id)&&(!d.gate||e.resolved.includes(d.gate))).map(d=>({id:d.id,resource:d.resource})),
        combat:blocked(r,ctx),event,interactionAllowed:!!event&&!!r.event&&(!('specialty' in r.event)||supports(s,r.event.specialty)),shop:e.markets[r.id]?.stock??null,
        drops:c.drops.filter(d=>d.room===r.id).map(d=>d.item)}];
    })};
}
