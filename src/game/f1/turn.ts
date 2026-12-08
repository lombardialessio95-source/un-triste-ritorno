import { append, getPlayer, getSlot, natural, operational, positive, procedures, reject } from './model.js';
import type { Campaign, Decision, ID, Phase, Setup, Slot } from './model.js';
import { applyMutiny, commandAuthority, participantStatus, recordDeaths, replaceCrew, transferTemporary } from './crew.js';

export type Operation =
  | Readonly<{ kind:'heal'; actor:ID; target:ID }>
  | Readonly<{ kind:'repair'; actor:ID }>
  | Readonly<{ kind:'confirmEnd' }>;
type ExternalStep = Exclude<Phase,'boundary'|'terminal'|'commanderConfirm'|'survival'|'journal'|'operations'>;
export type HostEffect =
  | Readonly<{ kind:'begin' }>
  | Readonly<{ kind:'finishOperations' }>
  | Readonly<{ kind:'continueUnstaffed' }>
  | Readonly<{ kind:'replaceOpening'; choices:Parameters<typeof replaceCrew>[1] }>
  | Readonly<{ kind:'complete'; step:Exclude<ExternalStep,'navigation'> }>
  | Readonly<{ kind:'arrival'; hull:number; fuel:number; result:'continuing'|'winning' }>
  | Readonly<{ kind:'closeSurvival' }>
  | Readonly<{ kind:'sealJournal' }>
  | Readonly<{ kind:'harm'; targets:readonly Readonly<{slot:ID;damage:number;public:boolean}>[] }>
  | Readonly<{ kind:'death'; deaths:Parameters<typeof recordDeaths>[1] }>
  | Readonly<{ kind:'mutinyResolved'; candidate:ID }>
  | Readonly<{ kind:'temporaryControl'; absent:readonly ID[]; transfers:Parameters<typeof transferTemporary>[2] }>
  | Readonly<{ kind:'privateMessage'; recipient:ID; text:string }>;

function next(s:Campaign):Decision {
  const phase=s.phase==='terminal'?undefined:procedures[procedures.indexOf(s.phase)+1];
  return phase?{state:{...s,phase}}:reject(s,'phase');
}
function terminal(s:Campaign,outcome:'victory'|'defeat'):Decision {
  return {state:append({...s,phase:'terminal',outcome},outcome)};
}

export function applyOperation(s:Campaign,player:ID,op:Operation):Decision {
  if(!getPlayer(s,player)||getPlayer(s,player)?.absent)return reject(s,'player');
  if(op.kind==='confirmEnd') {
    if(s.phase!=='commanderConfirm')return reject(s,'phase');
    const authority=commandAuthority(s);
    if(authority.kind==='pending')return reject(s,authority.question);
    if((authority.kind!=='ordinary'&&authority.kind!=='temporary')||authority.player!==player)return reject(s,'command');
    return next(s);
  }
  if(op.kind!=='repair'&&op.kind!=='heal')return reject(s,'operation');
  if(s.phase!=='operations')return reject(s,'phase');
  const actor=getSlot(s,op.actor);
  if(!actor||actor.controller!==player||!operational(s,actor)||actor.location!=='ship')return reject(s,'actor');
  if(actor.usedTurn===s.turn)return reject(s,'already-used');
  const source=op.kind==='heal'?'medical':'materials';
  const specialist=op.kind==='heal'?'medic':'engineer';
  const cost=actor.role===specialist?1:actor.role==='ensign'&&actor.specialty===specialist?2:3;
  if(s.ship[source]<cost)return reject(s,'stock');
  const target=op.kind==='heal'?getSlot(s,op.target):undefined;
  if(op.kind==='heal'&&(!target||target.life!=='active'||target.location!=='ship'))
    return reject(s,'target');
  // No commitment on whether a futile full-health action consumes resources.
  if(target?target.hp===target.maxHp:s.ship.hull===100)return reject(s,'no-effect-unresolved');
  const restore=(hp:number,max:number)=>hp+Math.min(20,max-hp);
  const slots=s.slots.map((x):Slot=>x===actor||x===target?{...x,
    usedTurn:x===actor?s.turn:x.usedTurn,hp:x===target?restore(x.hp,x.maxHp):x.hp}:x);
  return {state:{...s,slots,ship:{...s.ship,[source]:s.ship[source]-cost,
    hull:op.kind==='repair'?restore(s.ship.hull,100):s.ship.hull}}};
}

/** Host effects are trusted attestations from authoritative game systems, not phone commands.
 * Their payloads never go directly to a phone or to the public diary. */
export function applyHostEffect(s:Campaign,e:HostEffect,catalog:Setup['baseHp']):Decision {
  if(s.phase==='terminal')return reject(s,'terminal');
  switch(e.kind) {
    case 'begin': {
      if(s.phase!=='boundary')return reject(s,'phase');
      const turn=s.initialBoundary?s.turn:s.turn+1;
      if(!positive(turn))return reject(s,'turn-overflow');
      return {state:{...s,turn,phase:'opening',initialBoundary:false}};
    }
    case 'replaceOpening':return replaceCrew(s,e.choices,catalog);
    case 'complete': {
      if(s.phase!==e.step||!['opening','mutiny','emergency','encounter','passiveIntercept','return',
        'mirrorPenalty','alienDebt','hiddenFuel','expiry'].includes(e.step))return reject(s,'phase');
      if(s.phase==='opening') {
        if(s.slots.some(x=>x.life==='awaitingReplacement'&&x.diedTurn!==null&&x.diedTurn<s.turn))return reject(s,'replacement-pending');
        const authority=commandAuthority(s);
        if(authority.kind==='pending')return reject(s,authority.question);
        if(authority.kind==='unavailable')return reject(s,'command');
      }
      if(s.phase==='return'&&s.slots.some(x=>x.life==='active'&&x.location!=='ship'))return reject(s,'return-pending');
      return next(s);
    }
    case 'continueUnstaffed': {
      if(s.phase!=='commanderConfirm'||s.outcome||commandAuthority(s).kind!=='unavailable')return reject(s,'command');
      const remaining=s.players.filter(p=>participantStatus(s,p.id)!=='eliminated');
      const one=remaining[0];
      const living=s.slots.filter(p=>p.life!=='eliminated');
      if(remaining.length!==1||!one||participantStatus(s,one.id)!=='survivor'||!living.length||
          living.some(p=>p.controller!==one.id||p.life!=='awaitingReplacement'||p.deaths!==1||p.diedTurn!==s.turn))
        return reject(s,'command');
      return next(s); // Moves through every normal end-turn effect/defeat gate and checkpoint.
    }
    case 'finishOperations':
      return s.phase==='operations'?next(s):reject(s,'phase');
    case 'arrival': {
      if(s.phase!=='navigation'||!natural(e.hull)||e.hull>100||!natural(e.fuel)||!['winning','continuing'].includes(e.result))
        return reject(s,'arrival-context');
      const arrived={...s,ship:{...s.ship,hull:e.hull,fuel:e.fuel}};
      if(e.hull===0)return terminal(arrived,'defeat');
      if(e.result==='winning')return terminal(arrived,'victory');
      return next(arrived);
    }
    case 'closeSurvival':
      if(s.phase!=='survival')return reject(s,'phase');
      return s.ship.hull===0||s.ship.fuel===0?terminal(s,'defeat'):next(s);
    case 'sealJournal':
      return s.phase==='journal'?next(append(s,'turnClosed')):reject(s,'phase');
    case 'harm': {
      if(s.phase==='boundary'||!Array.isArray(e.targets)||!e.targets.length||
          new Set(e.targets.map(t=>t.slot)).size!==e.targets.length)return reject(s,'harm-context');
      const damage=new Map<ID,number>();
      const deaths:{slot:ID;public:boolean}[]=[];
      for(const target of e.targets) {
        const slot=getSlot(s,target.slot);
        if(!slot||slot.life!=='active'||!positive(target.damage)||typeof target.public!=='boolean')return reject(s,'harm-target');
        if(target.damage>=slot.hp)deaths.push({slot:slot.id,public:target.public});
        else damage.set(slot.id,target.damage);
      }
      const partial={...s,slots:s.slots.map(p=>({...p,hp:p.hp-(damage.get(p.id)??0)}))};
      return deaths.length?recordDeaths(partial,deaths):{state:partial};
    }
    case 'death':return recordDeaths(s,e.deaths);
    case 'mutinyResolved':return applyMutiny(s,e.candidate);
    case 'temporaryControl':return transferTemporary(s,e.absent,e.transfers);
    case 'privateMessage': {
      if(getPlayer(s,e.recipient)?.absent!==false||typeof e.text!=='string')return reject(s,'recipient');
      return {state:{...s,personal:[...s.personal,{recipient:e.recipient,text:e.text}]}};
    }
  }
}
