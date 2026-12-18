import { recordDeaths } from '../f1/crew.js';
import { getSlot, natural, operational } from '../f1/model.js';
import type { Campaign, ID, RandomPort, Role } from '../f1/model.js';
import { itemBonus } from '../f2/ship.js';
import type { Item } from '../f2/ship.js';
import { expeditionFlee, reconcileExpedition } from './expedition.js';
import type { Expedition, ExpeditionContext } from './expedition.js';
import { neighbors } from './expedition-dungeon.js';
import type { Foe, Room } from './expedition-dungeon.js';
import { chooseBattle, combatRoundSealed, createBattle, forceBattleFlee, stageCombatRetreat, queueBattleEntry, resolveBattles, resumeBattle } from './combat.js';
import type { Battle, BattleAction, Enemy, Fighter } from './combat.js';

export type BattleLedger=Readonly<Record<ID,Battle>>;
type Stats=Readonly<{attack:number;defense:number}>;
export type CombatCatalog=Readonly<{
  crew:Readonly<Record<Role,Stats>>;
  enemies:Readonly<Record<Enemy['tier'],Stats & {hp:number}>>;
  behavior:(foe:Foe,room:Room)=>Enemy['behavior'];
}>;

export function combatContext(catalog:readonly Item[],battles:BattleLedger|readonly Battle[]):ExpeditionContext {
  return {catalog,enemies:Object.fromEntries(Object.values(battles).map(b=>[b.room,b.enemies.filter(e=>e.hp>0).length])),
    blockedRooms:Object.values(battles).filter(b=>b.active.length>0).map(b=>b.room)};
}
const roomOf=(c:Campaign,id:ID)=>{const p=getSlot(c,id)?.location;return p&&p!=='ship'?p.room:null;};
const same=(xs:readonly ID[],ys:readonly ID[])=>xs.length===ys.length&&xs.every(x=>ys.includes(x));
function roomCrew(c:Campaign,room:ID) {
  return c.slots.filter(p=>p.life==='active'&&roomOf(c,p.id)===room).map(p=>p.id);
}
function fighterList(c:Campaign,e:Expedition,b:Battle,catalog:CombatCatalog,items:readonly Item[]):Fighter[]|null {
  const exits=neighbors(e.dungeon,b.room,p=>(!p.gate||e.resolved.includes(p.gate))&&(!p.hidden||e.revealed.includes(p.id)))
    .filter(id=>!e.retreat||combatRoundSealed(b)||e.visited.includes(id));
  const fighters:Fighter[]=[];
  for(const id of b.active) {
    const p=getSlot(c,id);
    if(!p||!operational(c,p)||roomOf(c,id)!==b.room)return null;
    const base=catalog.crew[p.role], gear=items.filter(i=>p.equipment.includes(i.id));
    if(!base)return null;
    const attack=base.attack+gear.filter(i=>i.slot==='weapon').reduce((v,i)=>v+itemBonus(i),0);
    const defense=base.defense+gear.filter(i=>i.slot==='armor').reduce((v,i)=>v+itemBonus(i),0);
    if(!natural(attack)||!natural(defense))return null;
    fighters.push({id,role:p.role,specialty:p.specialty,...(p.extraProfession?{extraProfession:p.extraProfession}:{}),hp:p.hp,maxHp:p.maxHp,baseAttack:base.attack,attack,defense,exits});
  }
  return fighters;
}

/** Call only as part of an accepted movement/dispatch/flee command. Roster, HP,
 * armory, loot and all room battles remain inside one authoritative transaction. */
export function combatAfterMovement(c:Campaign,e:Expedition,battles:BattleLedger,stats:CombatCatalog):BattleLedger|string {
  if(e.status!=='active')return battles;
  const next=e.retreat?Object.fromEntries(Object.entries(battles).map(([room,b])=>[room,stageCombatRetreat(b)])):{...battles};
  for(const room of e.dungeon.rooms) {
    if(!room.foes.length||!e.visited.includes(room.id))continue;
    const group=roomCrew(c,room.id);
    if(!group.length)continue;
    const old=next[room.id];
    if(!old) {
      next[room.id]=createBattle(room.id,room.id,room.foes.map(foe=>{
        const base=stats.enemies[foe.strength];
        return {id:foe.id,tier:foe.strength,behavior:stats.behavior(foe,room),hp:base.hp,maxHp:base.hp,
          attack:base.attack,defense:base.defense};
      }),group);
    } else if(old.enemies.some(x=>x.hp>0)) {
      const registered=[...old.active,...old.reinforcements];
      if(same(group,registered))continue;
      if(registered.some(id=>!group.includes(id)))return 'combat-roster';
      const accepted=old.active.length?queueBattleEntry(old,group.filter(id=>!registered.includes(id))):resumeBattle(old,group);
      if(!('battle' in accepted))return accepted.reason;
      next[room.id]=accepted.battle;
    }
  }
  return next;
}

export function expeditionCombatOptions(c:Campaign,e:Expedition,battles:BattleLedger,stats:CombatCatalog,
    items:readonly Item[],player:ID,slot:ID) {
  const room=roomOf(c,slot),b=room?battles[room]:undefined;
  if(!b||getSlot(c,slot)?.controller!==player||!b.active.includes(slot))return null;
  const fighters=fighterList(c,e,b,stats,items);
  if(!fighters)return null;
  const f=fighters.find(f=>f.id===slot)!;
  return {room:b.room,round:b.round,alreadyChosen:b.choices.some(x=>x.slot===slot),used:b.used.includes(slot),
    foes:b.enemies.filter(x=>x.hp>0).map(({id,hp,maxHp})=>({id,hp,maxHp})),
    allies:fighters.map(({id,hp,maxHp,role})=>({id,hp,maxHp,role})),exits:[...f.exits]};
}

export function expeditionCombatChoice(c:Campaign,e:Expedition,battles:BattleLedger,stats:CombatCatalog,items:readonly Item[],
    player:ID,slot:ID,round:number,action:BattleAction,paused=false):BattleLedger|string {
  const room=roomOf(c,slot),b=room?battles[room]:undefined;
  if(e.status!=='active'||!b||getSlot(c,slot)?.controller!==player||(e.retreat&&action.kind!=='flee'))return 'combat-authority';
  const fighters=fighterList(c,e,b,stats,items);
  if(!fighters)return 'combat-roster';
  const next=chooseBattle(e.retreat?stageCombatRetreat(b):b,round,slot,action,fighters,paused);
  return 'battle' in next?{...battles,[b.room]:next.battle}:next.reason;
}

/** Apply every ready round to one medical ledger, then use F1 death/custody and
 * F3 movement/reconciliation exactly once. Round-ID comparison belongs to the
 * tablet request; ordinary phone commands never write this resolver directly. */
export function expeditionCombatResolve<S>(c:Campaign,e:Expedition,battles:BattleLedger,stats:CombatCatalog,
    items:readonly Item[],port:RandomPort<S>,rng:S,paused=false) {
  if(e.status!=='active'||paused)return paused?'paused':'combat-context';
  const requests=[];
  for(const b of Object.values(battles)) {
    if(!b.active.length)continue;
    const fighters=fighterList(c,e,b,stats,items);
    if(!fighters)return 'combat-roster';
    if(combatRoundSealed(b))requests.push({battle:b,round:b.round,fighters});
    else if(e.retreat) {
      const forced=forceBattleFlee(b,fighters);
      if(!('battle' in forced))return forced.reason;
      requests.push({battle:forced.battle,round:b.round,fighters});
    }
  }
  const resolved=resolveBattles(requests,e.medical,port,rng);
  if(resolved.outcome!=='resolved')return resolved.reason;
  let campaign:Campaign=c,expedition:Expedition={...e,medical:resolved.medical};
  let next:BattleLedger={...battles,...Object.fromEntries(resolved.rounds.map(r=>[r.battle.room,r.battle]))};
  const hp=new Map(resolved.rounds.flatMap(r=>r.hp.map(x=>[x.id,x.hp] as const)));
  campaign={...campaign,slots:campaign.slots.map(s=>{
    const value=hp.get(s.id);return value===undefined||value===0?s:{...s,hp:value};
  })};
  const dead=resolved.rounds.flatMap(r=>r.dead.map(slot=>({slot,public:e.dungeon.connected})));
  if(dead.length) {
    const death=recordDeaths(campaign,dead);
    if(death.reason)return death.reason;
    campaign=death.state;
  }
  for(const escape of resolved.rounds.flatMap(r=>r.escaped)) {
    const moved=expeditionFlee(campaign,expedition,escape.id,escape.room);
    if(!moved)return 'combat-flee-path';
    campaign=moved.campaign;expedition=moved.expedition;
  }
  ({campaign,expedition}=reconcileExpedition(campaign,expedition,combatContext(items,next)));
  const synced=combatAfterMovement(campaign,expedition,next,stats);
  if(typeof synced==='string')return synced;
  next=synced;
  return {campaign,expedition,battles:next,rng:resolved.rng};
}

const indexBattles=(battles:readonly Battle[]):BattleLedger=>Object.fromEntries(battles.map(b=>[b.room,b]));
export function admitBattles<S>(after:Campaign,before:Campaign,exp:Expedition,battles:readonly Battle[],
    catalog:readonly Item[],port:RandomPort<S>,rng:S,stats:CombatCatalog) {
  // Group composition came from the generated room; behavior and indicative
  // stats come from the caller's explicit catalog, not an extra unverified roll.
  void before;void catalog;void port;
  const admitted=combatAfterMovement(after,exp,indexBattles(battles),stats);
  return typeof admitted==='string'?admitted:{battles:Object.values(admitted),rng};
}
export function chooseExpeditionBattle(c:Campaign,e:Expedition,battles:readonly Battle[],catalog:readonly Item[],
    player:ID,slot:ID,action:BattleAction,stats:CombatCatalog,round?:number) {
  const room=roomOf(c,slot),book=indexBattles(battles);
  const current=room?book[room]:undefined;
  if(!current)return 'combat-context';
  const next=expeditionCombatChoice(c,e,book,stats,catalog,player,slot,round??current.round,action);
  return typeof next==='string'?next:Object.values(next);
}
export function resolveExpeditionBattles<S>(c:Campaign,e:Expedition,battles:readonly Battle[],catalog:readonly Item[],
    port:RandomPort<S>,rng:S,stats:CombatCatalog,baseHp?:unknown) {
  void baseHp; // Life transitions use the campaign slot IDs; replacement is not resolved in combat.
  const out=expeditionCombatResolve(c,e,indexBattles(battles),stats,catalog,port,rng);
  return typeof out==='string'?out:{campaign:out.campaign,exp:out.expedition,battles:Object.values(out.battles),rng:out.rng};
}
export function expeditionBattleChoices(c:Campaign,e:Expedition,battles:readonly Battle[],catalog:readonly Item[],
    player:ID,slot:ID,stats:CombatCatalog) {
  return expeditionCombatOptions(c,e,indexBattles(battles),stats,catalog,player,slot);
}
