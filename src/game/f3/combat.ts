import { frozen, natural, positive, sample, validId } from '../f1/model.js';
import type { ID, RandomPort, Role, Specialty } from '../f1/model.js';

export type Enemy = Readonly<{
  id:ID; tier:'weak'|'normal'; behavior:'aggressive'|'opportunist'|'instinctive'|'vindictive';
  hp:number; maxHp:number; attack:number; defense:number; lastAttacker?:ID;
}>;
export type Fighter = Readonly<{
  id:ID; role:Role; specialty:Specialty|null; hp:number; maxHp:number;
  baseAttack:number; attack:number; defense:number; exits:readonly ID[];
}>;
export type BattleAction = Readonly<{kind:'attack'|'ability';target:ID} |
  {kind:'defend'} | {kind:'flee';room:ID}>;
type Choice = Readonly<{slot:ID;action:BattleAction}>;
export type Battle = Readonly<{
  id:ID; room:ID; round:number; enemies:readonly Enemy[]; active:readonly ID[];
  reinforcements:readonly ID[]; used:readonly ID[]; choices:readonly Choice[];
}>;
export type BattleRequest = Readonly<{battle:Battle;round:number;fighters:readonly Fighter[]}>;
export type RoundEffect = Readonly<{
  battle:Battle; hp:readonly Readonly<{id:ID;hp:number}>[];
  escaped:readonly Readonly<{id:ID;room:ID}>[]; dead:readonly ID[]; medicalSpent:number;
}>;
type Failed = Readonly<{outcome:'invalid'|'blocked';reason:string}>;
const fail=(reason:string,outcome:Failed['outcome']='invalid'):Failed=>({outcome,reason});
const defined=(a:ID,b:ID)=>a<b?-1:a>b?1:0;
const sorted=(values:readonly ID[])=>[...values].sort(defined);
const unique=(values:readonly ID[])=>values.every(validId)&&new Set(values).size===values.length;
const enemiesValid=(list:readonly Enemy[])=>list.length>=1&&list.length<=6&&unique(list.map(x=>x.id))&&
  list.every(x=>['weak','normal'].includes(x.tier)&&
    ['aggressive','opportunist','instinctive','vindictive'].includes(x.behavior)&&
    natural(x.hp)&&positive(x.maxHp)&&x.hp<=x.maxHp&&natural(x.attack)&&natural(x.defense)&&
    (x.lastAttacker===undefined||validId(x.lastAttacker)));

export function createBattle(id:ID,room:ID,enemies:readonly Enemy[],active:readonly ID[]):Battle {
  if(!validId(id)||!validId(room)||!enemiesValid(enemies)||enemies.some(x=>x.hp===0)||
    !active.length||active.length>4||!unique(active))throw Error('battle-input');
  return frozen({id,room,round:1,enemies:enemies.map(x=>({...x})).sort((a,b)=>defined(a.id,b.id)),
    active:sorted(active),reinforcements:[],used:[],choices:[]});
}
type Changed = Readonly<{outcome:'accepted'|'replay';battle:Battle}>;
export function queueBattleEntry(b:Battle,ids:readonly ID[]):Changed|Failed {
  if(!b.active.length)return fail('CB-B04','blocked');
  if(!b.enemies.some(e=>e.hp>0)||!unique(ids)||!ids.length||b.active.length+b.reinforcements.length+ids.length>4||
    ids.some(id=>b.active.includes(id)||b.reinforcements.includes(id)))return fail('reinforcements');
  return {outcome:'accepted',battle:frozen({...b,reinforcements:sorted([...b.reinforcements,...ids])})};
}
/** Explicit opening at an authoritative round boundary; no auto-opening on presence or timer. */
export function resumeBattle(b:Battle,ids:readonly ID[]):Changed|Failed {
  if(b.active.length||!b.enemies.some(x=>x.hp>0)||!ids.length||ids.length>4||!unique(ids))return fail('resume');
  return {outcome:'accepted',battle:frozen({...b,active:sorted(ids),reinforcements:[],choices:[]})};
}

function validFighters(fighters:readonly Fighter[],active:readonly ID[]) {
  return unique(fighters.map(x=>x.id))&&fighters.length===active.length&&active.every(id=>fighters.some(f=>f.id===id))&&
    fighters.every(f=>positive(f.hp)&&positive(f.maxHp)&&f.hp<=f.maxHp&&
      natural(f.baseAttack)&&natural(f.attack)&&natural(f.defense)&&f.exits.every(validId)&&
      ['commander','firstOfficer','security','engineer','communications','medic','ensign'].includes(f.role)&&
      (f.role!=='ensign'||['firstOfficer','security','engineer','communications','medic'].includes(f.specialty??'')));
}
function classify(f:Fighter) { return f.role==='ensign'?f.specialty:f.role; }
function validateChoice(b:Battle,slot:ID,a:BattleAction,party:readonly Fighter[]) {
  const f=party.find(x=>x.id===slot);
  if(!f||!b.active.includes(slot)||!a)return false;
  if(a.kind==='defend')return true;
  if(a.kind==='flee')return a.room!==b.room&&f.exits.includes(a.room);
  const enemy=b.enemies.some(e=>e.hp>0&&e.id===a.target);
  if(a.kind==='attack')return enemy;
  if(a.kind!=='ability'||b.used.includes(slot))return false;
  const role=classify(f);
  if(role==='engineer'||role==='communications'||role==='security')return enemy;
  return party.some(x=>x.id===a.target&&(role==='medic'||x.id!==slot));
}
function sameAction(a:BattleAction,b:BattleAction) {
  return a.kind===b.kind&&(a.kind==='defend'||
    (a.kind==='flee'&&b.kind==='flee'?a.room===b.room:'target' in a&&'target' in b&&a.target===b.target));
}
function normalized(a:BattleAction):BattleAction {
  if(a.kind==='defend')return {kind:a.kind};
  if(a.kind==='flee')return {kind:a.kind,room:a.room};
  return {kind:a.kind,target:a.target};
}
/** The caller must first resolve controller/room authorization against Campaign. */
export function chooseBattle(b:Battle,round:number,slot:ID,choice:BattleAction,fighters:readonly Fighter[],
    paused=false):Changed|Failed {
  if(paused)return fail('paused','blocked');
  if(round!==b.round||!b.active.includes(slot)||!validFighters(fighters,b.active))return fail('round');
  const existing=b.choices.find(x=>x.slot===slot);
  if(existing)return choice&&sameAction(existing.action,choice)?{outcome:'replay',battle:b}:fail('already-chosen');
  if(!validateChoice(b,slot,choice,fighters))return fail('choice');
  return {outcome:'accepted',battle:frozen({...b,
    choices:[...b.choices,{slot,action:normalized(choice)}].sort((a,c)=>defined(a.slot,c.slot))})};
}
/** When every active slot has exactly one legal destination and nobody chose yet,
 * mandatory flight is unambiguous. Other cases are deliberately left to CB-B01. */
export function forceBattleFlee(b:Battle,fighters:readonly Fighter[],paused=false):Changed|Failed {
  if(paused)return fail('paused','blocked');
  if(!b.active.length||!validFighters(fighters,b.active))return fail('round');
  const exits=(f:Fighter)=>[...new Set(f.exits.filter(id=>id!==b.room))];
  if(b.choices.length||b.reinforcements.length||fighters.some(f=>exits(f).length!==1))return fail('CB-B01','blocked');
  return {outcome:'accepted',battle:frozen({...b,choices:[...fighters].sort((a,c)=>defined(a.id,c.id))
    .map(f=>({slot:f.id,action:{kind:'flee',room:exits(f)[0]!}}))})};
}

/** Quarter-units and integer multiplication keep the final floor exact (21, 165). */
function exactDamage(at:number,de:number,atQ:number,deQ:number,damageQ:number,receivedQ:number) {
  const target=BigInt(at)*BigInt(atQ)-BigInt(de)*BigInt(deQ);
  const base=target>4n?target:4n;
  const result=base*BigInt(damageQ)*BigInt(receivedQ)/64n;
  return result>BigInt(Number.MAX_SAFE_INTEGER)?Number.MAX_SAFE_INTEGER:Math.max(1,Number(result));
}
const maxInto=(m:Map<ID,number>,id:ID,n:number)=>m.set(id,Math.max(m.get(id)??0,n));
const minInto=(m:Map<ID,number>,id:ID,n:number)=>m.set(id,Math.min(m.get(id)??4,n));
function deduct(hp:Map<ID,number>,id:ID,amount:number) { hp.set(id,Math.max(0,(hp.get(id)??0)-amount)); }
const idsFor=(pool:readonly Fighter[])=>pool.map(x=>x.id).join('/');
function pool(e:Enemy,fighters:readonly Fighter[],hp:ReadonlyMap<ID,number>,at:ReadonlyMap<ID,number>,mode:'base'|'equipped'|'effective') {
  const alive=fighters.filter(f=>(hp.get(f.id)??0)>0);
  if(alive.length<2||e.behavior==='instinctive')return alive;
  if(e.behavior==='vindictive')return alive.find(x=>x.id===e.lastAttacker)?alive.filter(x=>x.id===e.lastAttacker):alive;
  if(e.behavior==='opportunist') {
    const low=Math.min(...alive.map(x=>hp.get(x.id)!));
    return alive.filter(x=>hp.get(x.id)===low);
  }
  const metric=(f:Fighter)=>mode==='base'?BigInt(f.baseAttack)*4n:
    BigInt(f.attack)*BigInt(mode==='effective'?(at.get(f.id)??4):4);
  let max=-1n;
  for(const f of alive)if(metric(f)>max)max=metric(f);
  return alive.filter(f=>metric(f)===max);
}
type Care = Readonly<{target:ID;heal:number;cost:number}>;
function therapies(req:BattleRequest):Care[] {
  return req.battle.choices.flatMap(({slot,action})=>{
    const fighter=req.fighters.find(x=>x.id===slot)!;
    if(action.kind!=='ability'||classify(fighter)!=='medic')return [];
    const cadet=fighter.role==='ensign';
    return [{target:action.target,heal:cadet?10:20,cost:cadet?2:1}];
  });
}
function resolveOne<S>(r:BattleRequest,port:RandomPort<S>,initial:S):Readonly<{round:RoundEffect;rng:S}>|Failed {
  const {battle:b}=r;
  const party=[...r.fighters].sort((a,c)=>defined(a.id,c.id));
  const hp=new Map(party.map(f=>[f.id,f.hp]));
  const enemyHp=new Map(b.enemies.map(e=>[e.id,e.hp]));
  const last=new Map(b.enemies.map(e=>[e.id,e.lastAttacker]));
  const boost=new Map<ID,number>(), shield=new Map<ID,number>(), defense=new Map<ID,number>();
  const enemyAttack=new Map<ID,number>(), enemyDefense=new Map<ID,number>();
  const restrained=new Set<ID>(), used=new Set(b.used);
  const fleeing=new Map<ID,ID>();
  const choices=[...b.choices].sort((a,c)=>defined(a.slot,c.slot));
  for(const {slot,action} of choices) {
    if(action.kind==='defend') defense.set(slot,8);
    if(action.kind==='flee') fleeing.set(slot,action.room);
    if(action.kind!=='ability')continue;
    used.add(slot);
    const fighter=party.find(x=>x.id===slot)!;
    const cadet=fighter.role==='ensign';
    switch(classify(fighter)) {
      case 'commander':maxInto(boost,action.target,6);break;
      case 'firstOfficer':minInto(shield,action.target,cadet?3:2);break;
      case 'engineer': if(!cadet)restrained.add(action.target);else minInto(enemyAttack,action.target,2);break;
      case 'communications':minInto(enemyDefense,action.target,cadet?3:2);break;
    }
  }
  const care=therapies(r);
  for(const x of care) {
    const max=party.find(f=>f.id===x.target)!.maxHp;
    const before=hp.get(x.target)!;
    hp.set(x.target,before+Math.min(max-before,x.heal));
  }
  for(const {slot,action} of choices) {
    const fighter=party.find(x=>x.id===slot)!;
    if(action.kind!=='attack'&&!(action.kind==='ability'&&classify(fighter)==='security'))continue;
    // Targets are checked on the initial phase snapshot; simultaneous excess never retargets.
    const target=b.enemies.find(x=>x.id===action.target&&x.hp>0);
    if(!target)continue;
    const n=exactDamage(fighter.attack,target.defense,boost.get(slot)??4,enemyDefense.get(target.id)??4,
      action.kind==='attack'?4:fighter.role==='ensign'?6:8,4);
    deduct(enemyHp,target.id,n);
    last.set(target.id,slot);
  }
  const enemies=b.enemies.map(e=>{
    const old=last.get(e.id);
    return {...e,hp:enemyHp.get(e.id)!,...(old===undefined?{}:{lastAttacker:old})};
  });
  const enemiesAble=enemies.filter(e=>e.hp>0&&!restrained.has(e.id));
  let extra:Enemy|undefined;
  if(fleeing.size&&enemiesAble.length) {
    const strongest=(effective:boolean)=>[...enemiesAble].sort((a,c)=>{
      const power=(e:Enemy)=>BigInt(e.attack)*BigInt(effective?(enemyAttack.get(e.id)??4):4);
      const pa=power(a),pc=power(c);
      return pa>pc?-1:pa<pc?1:defined(a.id,c.id);
    })[0];
    extra=strongest(false);
    if(extra?.id!==strongest(true)?.id)return fail('CB-B03','blocked');
    if(extra)for(const f of party.filter(p=>fleeing.has(p.id))) {
      const n=exactDamage(extra.attack,f.defense,enemyAttack.get(extra.id)??4,4,4,shield.get(f.id)??4);
      deduct(hp,f.id,n);
    }
  }
  const remaining=party.filter(f=>!fleeing.has(f.id));
  const ordinary=enemiesAble.filter(e=>e.id!==extra?.id);
  const strikes:{enemy:Enemy;target:ID;n:number;eligible:string}[]=[];
  let rng=initial;
  for(const e of ordinary) {
    const candidates=pool(e,remaining,hp,boost,'equipped');
    if(idsFor(candidates)!==idsFor(pool(e,remaining,hp,boost,'base'))||
        idsFor(candidates)!==idsFor(pool(e,remaining,hp,boost,'effective')))return fail('CB-B03','blocked');
    if(!candidates.length)continue;
    let target=candidates[0]!;
    if(candidates.length>1) {const roll=sample(port,rng,0,candidates.length-1);rng=roll.state;target=candidates[roll.value]!;}
    strikes.push({enemy:e,target:target.id,n:exactDamage(e.attack,target.defense,enemyAttack.get(e.id)??4,
      defense.get(target.id)??4,4,shield.get(target.id)??4),eligible:idsFor(candidates)});
  }
  // Compare admissible pools after subsets of the other prepared strikes. If an
  // unresolved choice between snapshot and sequential targeting changes an actual
  // alternative, do not choose an order or advance RNG/scopes.
  for(const strike of strikes) {
    const others=strikes.filter(x=>x!==strike);
    for(let mask=1;mask<1<<others.length;mask++) {
      const observed=new Map(hp);
      others.forEach((x,i)=>{if(mask&(1<<i))deduct(observed,x.target,x.n);});
      const possible=pool(strike.enemy,remaining,observed,boost,'equipped');
      if(possible.length&&idsFor(possible)!==strike.eligible)return fail('CB-B03','blocked');
    }
  }
  for(const hit of strikes)deduct(hp,hit.target,hit.n);
  const dead=party.filter(p=>hp.get(p.id)===0).map(p=>p.id);
  const escaped=party.flatMap(p=>{
    const room=fleeing.get(p.id);
    return room&&!dead.includes(p.id)?[{id:p.id,room}]:[];
  });
  const moved=new Set(escaped.map(x=>x.id));
  const active=enemies.some(e=>e.hp>0)
    ?sorted([...b.active.filter(id=>!moved.has(id)&&!dead.includes(id)),...b.reinforcements]):[];
  const battle:Battle={...b,enemies,round:b.round+1,used:sorted([...used]),active,reinforcements:[],choices:[]};
  return {rng,round:frozen({battle,hp:party.map(f=>({id:f.id,hp:hp.get(f.id)!})),escaped,dead,
    medicalSpent:care.reduce((n,x)=>n+x.cost,0)})};
}

/** Supply every ready round sharing this expedition commit boundary. A conflict
 * leaves all battles, reserve and RNG unmodified: the owner has not set priorities. */
export function resolveBattles<S>(requests:readonly BattleRequest[],medical:number,port:RandomPort<S>,initial:S,
    paused=false):Readonly<{outcome:'resolved';rounds:readonly RoundEffect[];medical:number;rng:S}>|Failed {
  if(paused)return fail('paused','blocked');
  if(!natural(medical)||!requests.length||!unique(requests.map(r=>r.battle.id))||
    !unique(requests.map(r=>r.battle.room)))return fail('round-batch');
  const participants=requests.flatMap(r=>[...r.battle.active,...r.battle.reinforcements]);
  if(participants.length>4||!unique(participants))return fail('participants');
  let spend=0;
  for(const r of requests) {
    const b=r.battle;
    if(r.round!==b.round||!positive(b.round)||b.round===Number.MAX_SAFE_INTEGER||!b.active.length||
        !enemiesValid(b.enemies)||!b.enemies.some(x=>x.hp>0)||!validFighters(r.fighters,b.active)||
        b.choices.length!==b.active.length||!unique(b.choices.map(x=>x.slot))||
        b.choices.some(x=>!validateChoice(b,x.slot,x.action,r.fighters)))return fail('round-not-ready');
    const care=therapies(r);
    for(const c of care) {
      const fighter=r.fighters.find(f=>f.id===c.target)!;
      const others=care.filter(x=>x!==c&&x.target===c.target).reduce((n,x)=>n+x.heal,0);
      if(fighter.maxHp-fighter.hp<=others)return fail('CB-B02','blocked');
      spend+=c.cost;
    }
  }
  if(spend>medical)return fail('CB-B02','blocked');
  const rounds:RoundEffect[]=[];
  let rng=initial;
  // Canonical ordering of independent calculations, not gameplay initiative.
  for(const request of [...requests].sort((a,c)=>defined(a.battle.id,c.battle.id))) {
    const result=resolveOne(request,port,rng);
    if('outcome' in result)return result;
    rounds.push(result.round);rng=result.rng;
  }
  return {outcome:'resolved',rounds,medical:medical-spend,rng};
}

/** Do not call for an undiscovered room. No HP, RNG or choices in the plancia. */
export function publicBattle(b:Battle,known:boolean) {
  return known?{room:b.room,active:b.active.length>0,living:b.enemies.filter(e=>e.hp>0).length}:null;
}
