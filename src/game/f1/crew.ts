import { alive, append, getPlayer, getSlot, operational, positive, reject, roles, stable } from './model.js';
import type { Campaign, Decision, ID, Role, Setup, Slot, Specialty } from './model.js';

export function commandAuthority(s:Campaign) {
  const commander=s.slots.find(p=>p.role==='commander'&&p.life!=='eliminated');
  const candidates=s.slots.filter(p=>operational(s,p));
  for(const role of [...roles,'ensign'] as const) {
    const matches=candidates.filter(p=>p.role===role);
    if(matches.length>1)return {kind:'pending' as const,question:'Q01' as const};
    const slot=matches[0];
    if(slot) {
      if(!commander)return {kind:'pending' as const,question:'Q06' as const,candidate:slot.id};
      return {kind:slot===commander?'ordinary' as const:'temporary' as const,slot:slot.id,player:slot.controller};
    }
  }
  return {kind:'unavailable' as const};
}

export function participantStatus(s:Campaign,id:ID):'survivor'|'absent'|'eliminated'|'pending'|'unknown' {
  const p=getPlayer(s,id);
  if(!p)return 'unknown';
  if(s.slots.some(x=>x.assigned===id&&x.life!=='eliminated'))return p.absent?'absent':'survivor';
  if(p.absent||s.slots.some(x=>x.controller===id&&x.life!=='eliminated')||
      (s.slots.some(x=>x.assigned===id&&x.role==='commander') && commandAuthority(s).kind==='pending'))return 'pending';
  return 'eliminated';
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
  next={...next,slots,armory,drops};
  if(!slots.some(x=>x.life!=='eliminated'))next=append({...next,phase:'terminal',outcome:'defeat'},'defeat');
  return {state:next};
}

export function replaceCrew(s:Campaign, choices:readonly Readonly<{slot:ID; role:Exclude<Role,'commander'|'ensign'>}>[],
    catalog:Setup['baseHp']):Decision {
  if(s.phase!=='opening')return reject(s,'phase');
  const pending=s.slots.filter(x=>x.life==='awaitingReplacement'&&x.diedTurn!==null&&x.diedTurn<s.turn).sort(stable);
  if(!pending.length)return reject(s,'no-replacement-due');
  const fixed=new Map<ID,Role>();
  const vacancies=new Set(roles.filter(r=>r!=='commander'&&!s.slots.some(x=>x.role===r&&alive(x))));
  const selected=new Map(choices.map(x=>[x.slot,x.role]));
  if(selected.size!==choices.length)return reject(s,'Q02');
  for(const p of pending) {
    if(p.role==='commander')fixed.set(p.id,'commander');
    else if(p.role!=='ensign'&&vacancies.delete(p.role))fixed.set(p.id,p.role);
  }
  const needChoice=pending.filter(p=>!fixed.has(p.id));
  // Competing explicit requests require a decision, not an order-of-arrival advantage.
  if(new Set(selected.values()).size!==selected.size)return reject(s,'Q02');
  const reserved=new Set(selected.values());
  if(choices.some(x=>!needChoice.some(p=>p.id===x.slot)||!vacancies.has(x.role)))return reject(s,'replacement-choice');
  for(const p of needChoice) {
    const pick=selected.get(p.id);
    if(pick&&getPlayer(s,p.assigned)?.absent)return reject(s,'Q02');
    if(pick) { fixed.set(p.id,pick);continue; }
    if(vacancies.size>0) {
      // No automatic tie break or assumption that the other assignments are uncontested.
      return reject(s,getPlayer(s,p.assigned)?.absent||reserved.size>0?'Q02':'replacement-choice');
    }
    if(!p.originalSpecialty)return reject(s,'replacement-specialty');
    fixed.set(p.id,'ensign');
  }
  const slots=s.slots.map((p):Slot=>{
    const role=fixed.get(p.id);
    if(!role)return p;
    const hp=catalog[role];
    if(!positive(hp))throw Error('stat-catalog');
    const specialty:Specialty|null=role==='commander'?null:role==='ensign'?p.originalSpecialty:role;
    return {...p,role,specialty,incarnation:2,life:'active',location:'ship',hp,maxHp:hp,
      equipment:[],unavailable:false};
  });
  return {state:{...s,slots}};
}

/** Whole boundary transaction, only voluntary absence of existing players (154, 156, 167, 174). */
export function transferTemporary(s:Campaign, absent:readonly ID[],
    transfers:readonly Readonly<{slot:ID; controller:ID}>[]):Decision {
  if(s.phase!=='boundary'||s.initialBoundary)return reject(s,'phase');
  const ids=new Set(absent);
  if(s.slots.some(x=>x.life!=='eliminated'&&x.holder!==x.assigned&&
      (ids.has(x.holder)||ids.has(x.assigned)||getPlayer(s,x.holder)?.absent||getPlayer(s,x.assigned)?.absent)))
    return reject(s,'Q04');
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
  const commander=s.slots.find(p=>p.role==='commander'&&p.life!=='eliminated');
  for(const t of transfers) {
    const slot=getSlot(s,t.slot);
    if(!slot||slot.life==='eliminated'||slot.role==='commander'||!ids.has(slot.assigned)||
        !presentIds.has(t.controller)||t.controller===commander?.holder)return reject(s,'transfer');
  }
  const slots=s.slots.map(p=>p.life==='eliminated'?p:{...p,controller:bySlot.get(p.id)??p.assigned});
  return {state:{...s,players:s.players.map(p=>({...p,absent:ids.has(p.id)})),slots}};
}

/** Applies an already validated mutiny outcome, not elections or military promotions (120, 128–129). */
export function applyMutiny(s:Campaign,candidate:ID):Decision {
  if(s.phase!=='mutiny')return reject(s,'phase');
  const old=s.slots.find(p=>p.role==='commander'&&p.life!=='eliminated');
  const promoted=getSlot(s,candidate);
  if(!old||!promoted||old.id===promoted.id||!operational(s,promoted)||!operational(s,old))
    return reject(s,'command-context');
  if(s.slots.some(p=>p.life!=='eliminated'&&p.assigned!==p.controller)||
      s.players.some(p=>p.absent))return reject(s,'Q04');
  const proportional=(hp:number,max:number,to:number)=>{
    if(!hp)return 0;
    // Safe even if hp*to cannot be represented exactly as a JS number.
    return Math.max(1,Number(BigInt(hp)*BigInt(to)/BigInt(max)));
  };
  const swap=(from:Slot,to:Slot):Slot=>({...from,role:to.role,specialty:to.specialty,
    equipment:to.equipment,maxHp:to.maxHp,hp:proportional(from.hp,from.maxHp,to.maxHp)});
  const slots=s.slots.map(p=>p===old?swap(p,promoted):p===promoted?swap(p,old):
    p.life!=='eliminated'&&p.controller===promoted.controller?{...p,assigned:old.controller,controller:old.controller}:p);
  // Persist the approved control handover. The titular history never changes here;
  // subsequent administrative return with divergent control is gated by Q04.
  return {state:append({...s,slots,phase:'emergency'},'commandChanged',promoted.id)};
}
