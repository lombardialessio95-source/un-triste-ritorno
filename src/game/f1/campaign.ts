import { requireInitialResources } from './initial-resources.js';
import { frozen, getPlayer, positive, roles, stable, validId } from './model.js';
import type { Campaign, Setup, Slot, ID } from './model.js';
import { pairs } from './reduced-crew.js';
import { participantStatus } from './crew.js';

const allocation:Readonly<Record<number,readonly number[]>>={3:[2,3],4:[1,2,2],5:[1,1,1,2]};
function check(condition:unknown,reason:string):asserts condition { if(!condition)throw Error(reason); }

export const createCampaign=(setup:Setup):Campaign=>create(setup,false);
export const createSoloCampaign=(setup:Setup):Campaign=>create(setup,true);

function create(setup:Setup,solo:boolean):Campaign {
  const n=setup.players.length, reduced=setup.crewFormat;
  check(reduced===undefined||reduced==='reduced-v1'&&!solo&&n>=3&&n<=5,'crew-format');
  check(validId(setup.id)&&(solo?n===1:n>=3&&n<=12),'campaign-size-or-id');
  const players=setup.players.map(({id,name})=>{
    check(validId(id)&&typeof name==='string'&&name.trim().length,'player');
    return {id,name,absent:false};
  });
  const people=new Set(players.map(p=>p.id));
  check(people.size===n,'duplicate-player');
  const ids=new Set<string>();
  const slots=setup.assignments.map(({id,holder,label,role,specialty,extraProfession}):Slot=>{
    check(validId(id)&&!ids.has(id)&&people.has(holder)&&typeof label==='string'&&label.trim().length,'assignment');
    check(role==='ensign'||roles.includes(role),'role');
    check(extraProfession===undefined||reduced&&Object.values(pairs).some(([a,b])=>a===role&&extraProfession===b),'crew-professions');
    const hp=setup.baseHp[role];
    check(positive(hp),'stat-catalog');
    if(role==='ensign')check(specialty!==undefined&&roles.slice(1).some(r=>r===specialty),'specialty');
    else check(specialty===undefined,'unnecessary-specialty');
    const focus=role==='ensign' ? specialty! : role==='commander' ? null : role;
    ids.add(id);
    return {id,holder,assigned:holder,controller:holder,label,role,specialty:focus,originalSpecialty:focus,deaths:0,diedTurn:null,incarnation:1,
      life:'active',...(extraProfession?{extraProfession}:{}),location:'ship',equipment:[],hp,maxHp:hp,usedTurn:0,unavailable:false};
  }).sort(stable);
  if(solo){
    check(slots.length===1&&slots[0]?.role!=='ensign','solo-character');
  }else if(reduced){
    const professions=slots.flatMap(s=>s.extraProfession?[s.role,s.extraProfession]:[s.role]);
    check(slots.length===n&&new Set(slots.map(s=>s.holder)).size===n&&professions.length===6&&
      roles.every(role=>professions.filter(x=>x===role).length===1),'crew-professions');
  }else{
    check(slots.length===Math.max(6,n)&&roles.every(r=>slots.filter(s=>s.role===r).length===1),'role-distribution');
    const commander=slots.find(s=>s.role==='commander')!;
    const count=(id:ID)=>slots.filter(s=>s.holder===id).length;
    check(count(commander.holder)===1,'commander-exclusive');
    const rest=players.filter(p=>p.id!==commander.holder).map(p=>count(p.id)).sort((a,b)=>a-b);
    check(n>=6 ? rest.every(x=>x===1) : rest.join()===allocation[n]?.join(),'player-distribution');
  }
  return frozen({schema:'utr-f1/1',...(solo?{localSolo:true as const}:{}),...(reduced?{crewFormat:reduced}:{}),id:setup.id,players,slots,turn:1,phase:'boundary',initialBoundary:true,
    ship:{hull:100,...requireInitialResources(setup.initialResources)},armory:[],drops:[],personal:[],journal:[],outcome:null});
}

/** Only universally public fields. Tactical state and player secrets are not part of this API. */
export function publicProjection(s:Campaign) {
  return frozen({id:s.id,turn:s.turn,phase:s.phase,outcome:s.outcome,ship:{...s.ship},
    journal:s.journal.map(({turn,kind,slot})=>slot===undefined?{turn,kind}:{turn,kind,slot})});
}
/** Caller binds playerId to an already authenticated and authorized human; this is not authentication. */
export function personalProjection(s:Campaign,playerId:ID) {
  const player=getPlayer(s,playerId);
  if(!player||player.absent||participantStatus(s,playerId)==='eliminated')return null;
  return frozen({playerId,slots:s.slots.filter(x=>x.controller===playerId&&x.life!=='eliminated')
    .map(({id,label,role,specialty,extraProfession,commandRank,life,hp,maxHp,equipment,unavailable,usedTurn,incarnation})=>
      ({id,label,role,specialty,...(extraProfession?{extraProfession}:{}),...(commandRank===undefined?{}:{commandRank}),life,hp,maxHp,equipment:[...equipment],unavailable,used:usedTurn===s.turn,incarnation})),
    messages:s.personal.filter(x=>x.recipient===playerId).map(x=>x.text)});
}

/** No persistence or automatic replay. Trusted storage consumes this snapshot at the approved boundary. */
export function checkpointBoundary(s:Campaign) {
  if(s.phase==='terminal')return { kind:'terminal' as const, snapshot:s };
  if(s.phase==='boundary')return { kind:s.initialBoundary?'initial' as const:'turn-end' as const, snapshot:s };
  return null;
}
