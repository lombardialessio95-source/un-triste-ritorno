import { alive, append, commandingSheet, militaryGrade, getPlayer, getSlot, operational, positive, reject, roles, stable, validId } from './model.js';
import type { AdministrativeChange, Campaign, ControlTransfer, Decision, ID, Role, Setup, Slot, Specialty } from './model.js';

const decisions = (s:Campaign) => s.crewDecisions??{votes:[],replacements:[]};
const incumbent = (s:Campaign) => s.slots.find(p=>commandingSheet(p)&&p.life!=='eliminated');
const top = (s:Campaign) => {
  const active=s.slots.filter(p=>operational(s,p));
  const unique=(slots:Slot[])=>s.crewFormat?slots.sort(stable).filter((p,i,list)=>list.findIndex(x=>x.controller===p.controller)===i):slots;
  return [...roles,'ensign'].map(role=>unique(active.filter(p=>militaryGrade(p)===role)))
    .find(group=>group.length)??[];
};
const successionId = (s:Campaign,candidates:readonly Slot[]) => 'succession:'+s.turn+':'+
  JSON.stringify(candidates.slice().sort(stable).map(p=>[p.id,p.controller,p.role]));
function present(s:Campaign,id:ID) {
  return getPlayer(s,id)?.absent===false && s.slots.some(x=>x.holder===id&&x.life!=='eliminated');
}
function winner(s:Campaign,ballot:string,choices:readonly ID[],absolute=false) {
  const voters=s.players.filter(p=>present(s,p.id));
  if(!voters.length)return undefined;
  const casts=decisions(s).votes.filter(b=>b.ballot===ballot&&present(s,b.player)&&choices.includes(b.choice));
  const counts=choices.map(choice=>[choice,casts.filter(b=>b.choice===choice).length] as const)
    .sort((a,b)=>b[1]-a[1]);
  // Require a decisive lead even if every outstanding elector sided with the runner-up.
  // With no established tie-break, ties remain unresolved.
  const first=counts[0];
  return first&&(absolute ? first[1]>voters.length/2 :
    first[1]>(counts[1]?.[1]??0)+voters.length-casts.length)?first[0]:undefined;
}

export function commandAuthority(s:Campaign) {
  const commander=incumbent(s),rank=top(s);
  if(s.localSolo&&s.players.length===1&&s.slots.length===1){
    const only=rank[0];
    if(only)return {kind:'ordinary' as const,slot:only.id,player:only.controller};
  }
  const elected=rank.length>1?winner(s,successionId(s,rank),rank.map(p=>p.id)):rank[0]?.id;
  if(rank.length>1&&!elected)return {kind:'pending' as const,question:'Q01' as const};
  const slot=rank.find(p=>p.id===elected);
  if(slot) {
    if(!commander)return {kind:'pending' as const,question:'Q06' as const,candidate:slot.id};
    return {kind:slot===commander?'ordinary' as const:'temporary' as const,slot:slot.id,player:slot.controller};
  }
  return {kind:'unavailable' as const};
}

export function participantStatus(s:Campaign,id:ID):'survivor'|'absent'|'eliminated'|'pending'|'unknown' {
  const p=getPlayer(s,id);
  if(!p)return 'unknown';
  if(s.slots.some(x=>x.holder===id&&x.life!=='eliminated'))return p.absent?'absent':'survivor';
  if(!incumbent(s)&&s.slots.some(x=>x.holder===id&&commandingSheet(x)&&x.life==='eliminated'&&!x.formerCommander)&&top(s).length)
    return 'pending';
  return 'eliminated';
}

function returnLostDelegations(s:Campaign):Campaign {
  const slots=s.slots.map(x=>x.life!=='eliminated'&&x.controller!==x.holder&&
    participantStatus(s,x.controller)==='eliminated'?{...x,controller:x.holder,assigned:x.holder}:x);
  return {...s,slots};
}

export function recordDeaths(s:Campaign, list:readonly Readonly<{slot:ID; public:boolean}>[]):Decision {
  if(s.phase==='terminal'||s.phase==='boundary'||!list.length||new Set(list.map(d=>d.slot)).size!==list.length)
    return reject(s,'death-context');
  for(const d of list) {
    const slot=getSlot(s,d.slot);
    if(!slot||!alive(slot)||typeof d.public!=='boolean')return reject(s,'death-target');
  }
  const armory=[...s.armory],drops=[...s.drops];
  let next=s;
  const ordered=[...list].sort((a,b)=>stable(getSlot(s,a.slot)!,getSlot(s,b.slot)!));
  const dying=new Set(ordered.map(x=>x.slot));
  const slots=s.slots.map((slot):Slot=>{
    if(!dying.has(slot.id))return slot;
    for(const item of slot.equipment) {
      if(slot.location==='ship')armory.push(item);
      else drops.push({room:slot.location.room,item});
    }
    const first=slot.deaths===0;
    return {...slot,hp:0,life:first?'awaitingReplacement':'eliminated',deaths:first?1:2,diedTurn:s.turn,equipment:[],unavailable:false};
  });
  // Only events released to the public by their authoritative resolver enter the diary.
  for(const item of ordered)if(item.public)next=append(next,'death',item.slot);
  next=returnLostDelegations({...next,slots,armory,drops});
  if(!slots.some(x=>x.life!=='eliminated'))next=append({...next,phase:'terminal',outcome:'defeat'},'defeat');
  return {state:next};
}

function replacementPlan(s:Campaign) {
  const due=s.phase==='opening'?s.slots.filter(x=>x.life==='awaitingReplacement'&&x.diedTurn!==null&&x.diedTurn<s.turn).sort(stable):[];
  const fixed=new Map<ID,Role>();
  const vacancies=new Set<Specialty>(roles.slice(1).filter(r=>!s.slots.some(x=>x.role===r&&alive(x))) as Specialty[]);
  for(const p of due) {
    if(s.crewFormat)fixed.set(p.id,p.role);
    else if(p.role==='commander')fixed.set(p.id,'commander');
    else if(p.role!=='ensign'&&vacancies.delete(p.role))fixed.set(p.id,p.role);
  }
  return {due,fixed,vacancies,free:due.filter(p=>!fixed.has(p.id))};
}
export function replacementOptions(s:Campaign,player:ID) {
  const plan=replacementPlan(s);
  if(!present(s,player)||!plan.vacancies.size)return [];
  return plan.free.filter(p=>p.holder===player).map(p=>({slot:p.id,roles:[...plan.vacancies]}));
}
const replacementId=(s:Campaign,role:Specialty,ids:readonly ID[])=>'replacement:'+s.turn+':'+role+':'+JSON.stringify(ids);
function replacementContests(s:Campaign) {
  const plan=replacementPlan(s);
  return [...plan.vacancies].map(role=>({role,choices:plan.free.filter(x=>
    decisions(s).replacements.some(c=>c.slot===x.id&&c.player===x.holder&&c.role===role)&&present(s,x.holder))
    .map(x=>x.id)})).map(b=>({...b,id:replacementId(s,b.role,b.choices)}));
}
export function crewBallots(s:Campaign):readonly Readonly<{id:string;choices:readonly ID[];change?:AdministrativeChange}>[] {
  if(s.phase==='terminal')return [];
  const rank=top(s),out:{id:string;choices:ID[];change?:AdministrativeChange}[]=[];
  if(rank.length>1)out.push({id:successionId(s,rank),choices:rank.map(p=>p.id)});
  const free=replacementPlan(s).free;
  const choicesReady=free.every(x=>!present(s,x.holder)||decisions(s).replacements.some(c=>c.slot===x.id&&c.player===x.holder));
  if(choicesReady)for(const b of replacementContests(s))if(b.choices.length>1)out.push({id:b.id,choices:b.choices});
  const admin=decisions(s).administration;
  if(admin&&s.phase==='boundary')out.push({id:'administration:'+s.turn+':'+admin.id,choices:['approve','reject'],change:admin.change});
  return out;
}
export function recordCrewVote(s:Campaign,player:ID,ballot:string,choice:ID):Decision {
  const data=decisions(s),allowed=crewBallots(s).find(b=>b.id===ballot);
  if(!present(s,player)||!allowed?.choices.includes(choice))return reject(s,'crew-ballot');
  const old=data.votes.find(v=>v.player===player&&v.ballot===ballot);
  if(old)return reject(s,'crew-already-voted');
  return {state:{...s,crewDecisions:{...data,votes:[...data.votes,{player,ballot,choice}]}}};
}
export function recordReplacementChoice(s:Campaign,player:ID,slot:ID,role:Specialty):Decision {
  const data=decisions(s),option=replacementOptions(s,player).find(x=>x.slot===slot);
  if(!option?.roles.includes(role))return reject(s,'replacement-choice');
  if(data.replacements.some(x=>x.slot===slot&&x.role===role))return reject(s,'replacement-choice');
  // A contested vote is snapshot-bound. Once it has votes, the candidates cannot
  // change the contest out from under voters.
  if(replacementContests(s).some(b=>(b.role===role||b.choices.includes(slot))&&data.votes.some(v=>v.ballot===b.id)))
    return reject(s,'replacement-ballot-open');
  return {state:{...s,crewDecisions:{...data,replacements:[...data.replacements.filter(x=>x.slot!==slot),{slot,role,player}]}}};
}

export function replaceCrew(s:Campaign, choices:readonly Readonly<{slot:ID; role:Specialty}>[],
    catalog:Setup['baseHp']):Decision {
  if(s.phase!=='opening')return reject(s,'phase');
  const {due,fixed,vacancies,free}=replacementPlan(s);
  if(!due.length)return reject(s,'no-replacement-due');
  // Legacy host payload is now only a consistency assertion, never a way to cast
  // a human's choice. The setup/tablet must authenticate the submitting player.
  if(choices.some(x=>!decisions(s).replacements.some(y=>y.slot===x.slot&&y.role===x.role)))
    return reject(s,'replacement-choice');
  const allPresentChose=free.every(x=>!present(s,x.holder)||decisions(s).replacements.some(c=>c.slot===x.id&&c.player===x.holder));
  const contests=allPresentChose?replacementContests(s):[];
  for(const {role,id,choices:ids} of contests) {
    if(!ids.length)continue;
    const selected=ids.length===1?ids[0]:winner(s,id,ids);
    if(!selected)return reject(s,'Q02');
    fixed.set(selected,role);vacancies.delete(role);
  }
  // Apply decided placements atomically before asking unresolved slots to
  // choose again among the remaining vacancies.
  for(const p of free)if(!fixed.has(p.id)&&!vacancies.size) {
    if(!p.originalSpecialty)return reject(s,'replacement-specialty');
    fixed.set(p.id,'ensign');
  }
  if(!fixed.size)return reject(s,'replacement-choice');
  const slots=s.slots.map((p):Slot=>{
    const role=fixed.get(p.id);
    if(!role)return p;
    const hp=catalog[role];
    if(!positive(hp))throw Error('stat-catalog');
    const specialty:Specialty|null=role==='commander'?null:role==='ensign'?p.originalSpecialty:role;
    return {...p,role,specialty,incarnation:2,life:'active',location:'ship',hp,maxHp:hp,
      equipment:[],unavailable:false};
  });
  const data=decisions(s);
  return {state:{...s,slots,crewDecisions:{...data,replacements:data.replacements.filter(x=>!fixed.has(x.slot)&&vacancies.has(x.role))}}};
}

/** Whole boundary transaction, only voluntary absence of existing players (154, 156, 167, 174). */
export function transferTemporary(s:Campaign, absent:readonly ID[],
    transfers:readonly Readonly<{slot:ID; controller:ID}>[]):Decision {
  if(s.phase!=='boundary'||s.initialBoundary)return reject(s,'phase');
  const ids=new Set(absent);
  if(ids.size!==absent.length||absent.some(id=>participantStatus(s,id)!=='survivor'&&participantStatus(s,id)!=='absent'))
    return reject(s,'absence');
  const statuses=s.players.map(p=>({p,status:participantStatus(s,p.id)}));
  if(statuses.some(x=>x.status==='pending'))return reject(s,'Q03');
  const survivors=statuses.filter(x=>x.status==='survivor'||x.status==='absent');
  const present=survivors.filter(x=>!ids.has(x.p.id));
  if(present.length<3&&(present.length===0||present.length!==survivors.length))return reject(s,'minimum-present');
  const presentIds=new Set(present.map(x=>x.p.id));
  const bySlot=new Map(transfers.map(t=>[t.slot,t.controller]));
  if(bySlot.size!==transfers.length)return reject(s,'transfer');
  const commander=s.slots.find(p=>commandingSheet(p)&&p.life!=='eliminated');
  for(const t of transfers) {
    const slot=getSlot(s,t.slot);
    if(!slot||slot.life==='eliminated'||commandingSheet(slot)||!ids.has(slot.holder)||
        !presentIds.has(t.controller)||t.controller===commander?.holder)return reject(s,'transfer');
  }
  const slots=s.slots.map(p=>p.life==='eliminated'?p:{...p,assigned:p.holder,controller:bySlot.get(p.id)??p.holder});
  return {state:{...s,players:s.players.map(p=>({...p,absent:ids.has(p.id)})),slots}};
}

/** Applies an already validated mutiny outcome, not elections or military promotions (120, 128–129). */
export function applyMutiny(s:Campaign,candidate:ID):Decision {
  if(s.phase!=='mutiny')return reject(s,'phase');
  const old=s.slots.find(p=>commandingSheet(p)&&p.life!=='eliminated');
  const promoted=getSlot(s,candidate);
  if(!old||!promoted||old.id===promoted.id||!operational(s,promoted)||!(operational(s,old)||old.life==='active'&&old.unavailable&&commandAuthority(s).kind==='temporary'))
    return reject(s,'command-context');
  if(s.slots.some(p=>p.life!=='eliminated'&&p.assigned!==p.controller)||
      s.players.some(p=>p.absent))return reject(s,'Q04');
  if(s.crewFormat){
    if(old.controller===promoted.controller)return reject(s,'command-context');
    const slots=s.slots.map(p=>p===old?ownerOf(p,promoted.controller):p===promoted?ownerOf(p,old.controller):p);
    return {state:append({...s,slots,phase:'emergency'},'commandChanged',old.id)};
  }
  const proportional=(hp:number,max:number,to:number)=>{
    if(!hp)return 0;
    // Safe even if hp*to cannot be represented exactly as a JS number.
    return Math.max(1,Number(BigInt(hp)*BigInt(to)/BigInt(max)));
  };
  const swap=(from:Slot,to:Slot):Slot=>({...from,role:to.role,specialty:to.specialty,
    equipment:to.equipment,maxHp:to.maxHp,hp:proportional(from.hp,from.maxHp,to.maxHp)});
  const slots=s.slots.map(p=>p===old?swap(p,promoted):p===promoted?swap(p,old):
    p.life!=='eliminated'&&p.controller===promoted.controller?{...p,holder:old.controller,assigned:old.controller,controller:old.controller}:p);
  return {state:append({...s,slots,phase:'emergency'},'commandChanged',promoted.id)};
}

const ownerOf = (slot:Slot,holder:ID):Slot => ({...slot,holder,assigned:holder,controller:holder});

export function resolveSuccession(s:Campaign,catalog:Setup['baseHp']):Decision {
  const authority=commandAuthority(s);
  if(authority.kind!=='pending')return reject(s,'command-context');
  if(authority.question==='Q01'||!('candidate' in authority))return reject(s,'Q01');
  const previous=s.slots.find(p=>commandingSheet(p)&&p.life==='eliminated'&&!p.formerCommander);
  const promoted=getSlot(s,authority.candidate);
  if(!previous||!promoted||!operational(s,promoted))return reject(s,'command-context');
  if(s.crewFormat){
    const slots=s.slots.map((p):Slot=>p===previous?{...p,formerCommander:true}:p===promoted?{...p,commandRank:true}:p);
    return {state:append(returnLostDelegations({...s,slots}),'commandChanged',promoted.id)};
  }
  // 162: the difference from the current role's base is the legitimate
  // accessory bonus; the accessories themselves do not leave the slot.
  const maxHp=catalog.commander+promoted.maxHp-catalog[promoted.role];
  if(!positive(maxHp))return reject(s,'command-stats');
  const scaled=promoted.maxHp===maxHp?promoted.hp:
    Math.max(1,Number(BigInt(promoted.hp)*BigInt(maxHp)/BigInt(promoted.maxHp)));
  const slots=s.slots.map((p):Slot=>{
    if(p===previous)return {...p,formerCommander:true};
    if(p===promoted)return {...ownerOf(p,promoted.controller),role:'commander',specialty:null,hp:scaled,maxHp};
    if(p.life==='eliminated')return p;
    if(p.holder===promoted.controller)
      return ownerOf(p,previous.holder); // Complete 126 before evaluating elimination.
    if(p.controller===promoted.controller)return {...p,controller:p.holder,assigned:p.holder};
    return p;
  });
  return {state:append(returnLostDelegations({...s,slots}),'commandChanged',promoted.id)};
}

export function transferDefinitive(s:Campaign,transfers:readonly ControlTransfer[]):Decision {
  if(s.phase!=='boundary'||s.initialBoundary)return reject(s,'phase');
  if(!transfers.length||new Set(transfers.map(t=>t.slot)).size!==transfers.length)
    return reject(s,'transfer');
  const commander=incumbent(s);
  for(const t of transfers) {
    const slot=getSlot(s,t.slot);
    if(!slot||slot.life==='eliminated'||commandingSheet(slot)||slot.holder===t.holder||
      !present(s,t.holder)||t.holder===commander?.holder||t.holder===commander?.controller)
      return reject(s,'transfer');
  }
  const bySlot=new Map(transfers.map(t=>[t.slot,t.holder]));
  const slots=s.slots.map(slot=>bySlot.has(slot.id)?ownerOf(slot,bySlot.get(slot.id)!):slot);
  return {state:returnLostDelegations({...s,slots})};
}
function administer(s:Campaign,change:AdministrativeChange) {
  return change.kind==='temporaryControl'?transferTemporary(s,change.absent,change.transfers):
    change.kind==='definitiveControl'?transferDefinitive(s,change.transfers):reject(s,'administration-change');
}
export function openAdministrationVote(s:Campaign,id:ID,change:AdministrativeChange):Decision {
  const data=decisions(s);
  if(s.phase!=='boundary'||data.administration||!validId(id)||data.closedAdministration?.includes(id))
    return reject(s,'administration-context');
  const check=administer(s,change);
  if(check.reason)return check;
  return {state:{...s,crewDecisions:{...data,administration:{id,change}}}};
}
export function resolveAdministrationVote(s:Campaign,id:ID):Decision {
  const data=decisions(s),pending=data.administration;
  if(s.phase!=='boundary'||!pending||pending.id!==id)return reject(s,'administration-context');
  const choice=winner(s,'administration:'+s.turn+':'+id,['approve','reject'],true);
  if(!choice)return reject(s,'administration-majority');
  const result=choice==='approve'?administer(s,pending.change):{state:s};
  if('reason' in result&&result.reason)return result;
  const {administration:_,...rest}=data;
  return {state:{...result.state,crewDecisions:{...rest,closedAdministration:[...(rest.closedAdministration??[]),id]}}};
}
