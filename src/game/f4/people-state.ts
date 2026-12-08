import { applyMutiny, commandAuthority, participantStatus } from '../f1/crew.js';
import { append, frozen, getPlayer, getSlot, natural, operational, sample } from '../f1/model.js';
import type { Campaign, ID, RandomPort, Slot } from '../f1/model.js';

export const objectives=['saboteur','deserter','usurper','assassin','conspirator'] as const;
export type Objective=typeof objectives[number];
type Permanent=Readonly<{ player:ID; objective:Objective; target:ID|null; progress:number; status:'pending'|'achieved'|'failed' }>;
type Candidate=Readonly<{ player:ID; slot:ID }>;
type Stage='request'|'nominations'|'election'|'passed'|'retained'|'elected';
export type Mutiny=Readonly<{ turn:number; stage:Stage; commander:Candidate; electorate:readonly ID[];
  requests:readonly Readonly<{player:ID;yes:boolean}>[]; candidates:readonly Candidate[];
  ballots:readonly Readonly<{player:ID;candidate:ID}>[]; winner:ID|null }>;
export type Investigation=Readonly<{ turn:number; culprit:ID; participants:readonly Candidate[];
  cards:readonly Readonly<{recipient:ID; statement:string; real?:string}>[];
  stolen:number; accused:ID|null; correct:boolean|null }>;
type Custody=Readonly<{slot:ID; expires:number; exclusive:boolean}>;
export type People=Readonly<{permanent:Permanent|null; mutiny:Mutiny|null; investigation:Investigation|null;
  hidden:Readonly<{slot:ID; fuel:number; from:number; until:number}>|null; custody:readonly Custody[]}>;
export type PeopleResult=Readonly<{ campaign:Campaign;people:People }> | string;
export type ResolutionCause='mutiny'|'hull'|'fuel'|'crew'|'winning-arrival';
export type PeopleAction =
  | Readonly<{kind:'mutiny-open'; martial:boolean}>
  | Readonly<{kind:'mutiny-request'; yes:boolean}>
  | Readonly<{kind:'mutiny-nominate'; slot:ID}>
  | Readonly<{kind:'mutiny-election'}>
  | Readonly<{kind:'mutiny-vote'; candidate:ID}>
  | Readonly<{kind:'mutiny-apply'}>
  | Readonly<{kind:'accuse'; slot:ID}>
  | Readonly<{kind:'hidden-fuel'; debtNeedsFuel?:boolean}>
  | Readonly<{kind:'people-expiry'; otherHolds?:readonly ID[]}>;
function command(c:Campaign):Candidate|null {
  const a=commandAuthority(c);
  return a.kind==='ordinary'||a.kind==='temporary'?{player:a.player,slot:a.slot}:null;
}
export function eligibleHumans(c:Campaign) {return [...new Set(c.slots.filter(s=>operational(c,s)).map(s=>s.controller))].sort();}
const baseline:People={permanent:null,mutiny:null,investigation:null,hidden:null,custody:[]};

export function newPeople<S>(c:Campaign,port:RandomPort<S>,state:S) {
  if(c.phase!=='boundary'||!c.initialBoundary||!c.players.length)throw Error('people-initial');
  const first=sample(port,state,1,2);
  if(first.value===2)return {state:first.state,people:frozen({...baseline})};
  const party=[...c.players].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const choice=sample(port,first.state,0,party.length-1);
  const player=party[choice.value]!.id;
  const selected=sample(port,choice.state,0,objectives.length-1);
  const objective=objectives[selected.value]!;
  let target:ID|null=null, random=selected.state;
  if(objective==='assassin'){
    const slots=c.slots.filter(s=>s.controller!==player);
    if(!slots.length)throw Error('assassin-target');
    const chosen=sample(port,random,0,slots.length-1);random=chosen.state;target=slots[chosen.value]!.id;
  }
  return {state:random,people:frozen<People>({...baseline,permanent:{player,objective,target,progress:0,status:'pending'}})};
}
function finalCommand(c:Campaign) {return c.slots.find(x=>x.role==='commander'&&x.life!=='eliminated')?.controller??null;}
export function observePeople(before:Campaign,after:Campaign,people:People,cause?:ResolutionCause):People {
  let {permanent,hidden}=people;
  if(hidden&&getSlot(after,hidden.slot)?.life==='eliminated')hidden=null;
  if(!permanent||permanent.status!=='pending')return hidden===people.hidden?people:{...people,hidden};
  const owner=permanent.player, absent=getPlayer(before,owner)?.absent||getPlayer(after,owner)?.absent;
  let progress=permanent.progress, achieved=false, decisionRequired=false;
  if(!absent) {
    if(cause==='mutiny'&&permanent.objective==='conspirator'&&finalCommand(before)!==finalCommand(after)) progress++;
    const a=permanent.target?getSlot(after,permanent.target):undefined;
    const b=permanent.target?getSlot(before,permanent.target):undefined;
    switch(permanent.objective) {
      case 'conspirator': achieved=progress>=3;break;
      case 'assassin': achieved=Boolean(b&&b.life!=='eliminated'&&a?.life==='eliminated'&&a.deaths===2);break;
      case 'saboteur': achieved=cause==='hull'&&after.outcome==='defeat'&&after.ship.hull===0;break;
      case 'deserter': achieved=cause==='fuel'&&after.outcome==='defeat'&&after.ship.fuel===0;break;
      case 'usurper': {
        if(after.outcome!=='victory')break;
        const title=finalCommand(after);
        const acting=command(after);
        if(acting) {
          achieved=title===owner&&acting.player===owner;
          decisionRequired=(title===owner)!==(acting.player===owner);
        } else decisionRequired=title===owner;
        break;
      }
    }
  }
  // Check a legitimate simultaneous success before declaring a player's elimination.
  const eliminated=participantStatus(after,owner)==='eliminated';
  permanent={...permanent,progress,status:achieved?'achieved':
    decisionRequired?'pending':eliminated||after.outcome?'failed':'pending'};
  return {...people,permanent,hidden};
}

/** Investigator cards and permanent targets never enter this public projection until terminal revelation. */
export function peoplePublic(c:Campaign,p:People) {
  const m=p.mutiny?.turn===c.turn?p.mutiny:null;
  const result=m?{stage:m.stage,commander:m.commander.slot,candidates:m.stage==='nominations'?[]:m.candidates.map(x=>x.slot),
    winner:m.stage==='elected'?m.winner:null}:null;
  const i=p.investigation;
  return {mutiny:result,investigation:i?{participants:i.participants.map(x=>x.slot),accused:i.accused,correct:i.correct}:null,
    ...(c.outcome?{permanent:p.permanent?{player:p.permanent.player,objective:p.permanent.objective,
      target:p.permanent.target,achieved:p.permanent.status==='pending'?null:p.permanent.status==='achieved',
      ...(p.permanent.status==='pending'&&p.permanent.objective==='usurper'?{decision:'usurper-effective-or-titular' as const}:{})}:null}:{})};
}
export function peoplePersonal(c:Campaign,p:People,actor:ID) {
  if(getPlayer(c,actor)?.absent!==false)return null;
  const m=p.mutiny?.turn===c.turn?p.mutiny:null;
  return {objective:p.permanent?.player===actor?{objective:p.permanent.objective,target:p.permanent.target,
    progress:p.permanent.progress,status:p.permanent.status}:null,
    card:p.investigation?.cards.find(x=>x.recipient===actor)??null,
    ballots:m?{request:m.requests.find(x=>x.player===actor)?.yes??null,
      vote:m.ballots.find(x=>x.player===actor)?.candidate??null,stage:m.stage,
      eligible:m.electorate.includes(actor),nomination:m.candidates.find(x=>x.player===actor)?.slot??null}:null};
}

function currentMutiny(c:Campaign,m:Mutiny) {
  const a=command(c);
  const now=eligibleHumans(c);
  return a?.player===m.commander.player&&a.slot===m.commander.slot&&
    now.length===m.electorate.length&&now.every((id,i)=>id===m.electorate[i])&&
    m.candidates.every(candidate=>{
      const slot=getSlot(c,candidate.slot);
      return Boolean(slot&&slot.controller===candidate.player&&operational(c,slot));
    });
}

/** Holds are composed, not competing writes to Slot.unavailable. An app reducer
 * should apply this after any external effect that may restore availability. */
export function enforcePeopleCustody(c:Campaign,p:People):Campaign {
  const held=new Set(p.custody.filter(x=>c.turn<=x.expires).map(x=>x.slot));
  if(!c.slots.some(x=>held.has(x.id)&&x.life==='active'&&!x.unavailable))return c;
  return {...c,slots:c.slots.map(x=>held.has(x.id)&&x.life==='active'&&!x.unavailable?
    {...x,unavailable:true}:x)};
}

function settleMutiny(c:Campaign,p:People,m:Mutiny):PeopleResult {
  if(m.stage==='elected') {
    if(!m.winner)return 'mutiny-winner';
    if(commandAuthority(c).kind!=='ordinary')return 'mutiny-provisional-incumbent-unresolved';
    const switched=applyMutiny(c,m.winner);
    if(switched.reason)return switched.reason;
    return {campaign:switched.state,people:observePeople(c,switched.state,{...p,mutiny:null},'mutiny')};
  }
  if(m.stage!=='passed'&&m.stage!=='retained')return 'mutiny-pending';
  return {campaign:{...c,phase:'emergency'},people:{...p,mutiny:null}};
}
function changedPrison(c:Campaign, people:People, slot:Slot):PeopleResult {
  const expires=c.turn+2;
  if(!natural(expires))return 'turn-overflow';
  const current=people.custody.find(x=>x.slot===slot.id);
  const custody=[...people.custody.filter(x=>x.slot!==slot.id),
    {slot:slot.id,expires:Math.max(expires,current?.expires??0),exclusive:current?.exclusive??!slot.unavailable}];
  return {campaign:{...c,slots:c.slots.map(x=>x.id===slot.id?{...x,unavailable:true}:x)},people:{...people,custody}};
}
function accusation(c:Campaign,p:People,actor:ID,slotId:ID):PeopleResult {
  const i=p.investigation, commander=command(c), accused=getSlot(c,slotId);
  if(c.phase!=='encounter'||!i||i.turn!==c.turn||i.accused!==null||commander?.player!==actor||!accused||
      !i.participants.some(x=>x.slot===slotId&&x.player===accused.controller&&x.player!==actor)||!operational(c,accused))return 'accusation';
  const correct=i.culprit===slotId, fuel=c.ship.fuel+(correct?i.stolen:0), until=c.turn+10;
  if(!natural(fuel)||!natural(until)||!natural(i.stolen)||i.stolen<1)return 'fuel-overflow';
  const nex=changedPrison({...c,ship:{...c.ship,fuel}},{...p,investigation:{...i,accused:slotId,correct,stolen:0,cards:[]},
    hidden:correct?null:{slot:i.culprit,fuel:i.stolen,from:c.turn,until}},accused);
  return nex;
}
function specialSuccession(c:Campaign,promoted:Slot):Campaign|string {
  if(promoted.role==='commander')return c;
  const incumbent=c.slots.find(x=>x.role==='commander'&&x.life!=='eliminated');
  if(!incumbent)return 'Q06';
  // F1's replacement intentionally enters with empty equipment. Do not let
  // transferring live gear into the dead incarnation destroy it on replacement.
  if(promoted.life==='awaitingReplacement'&&incumbent.equipment.length)
    return 'succession-replacement-gear-pending';
  if(c.slots.some(x=>x.life!=='eliminated'&&x.controller!==x.assigned)||
      incumbent.controller===promoted.controller||c.players.some(x=>x.absent))return 'Q04';
  const swap=(x:Slot,y:Slot):Slot=>({...x,role:y.role,specialty:y.specialty,maxHp:y.maxHp,equipment:y.equipment,
    hp:x.hp===0?0:Math.max(1,Number(BigInt(x.hp)*BigInt(y.maxHp)/BigInt(x.maxHp)))});
  const slots=c.slots.map(x=>x===promoted?swap(x,incumbent):x===incumbent?swap(x,promoted):
    x.life!=='eliminated'&&x.controller===promoted.controller?{...x,controller:incumbent.controller,assigned:incumbent.controller}:x);
  return append({...c,slots},'commandChanged',promoted.id);
}
function hiddenFuel(c:Campaign,p:People,debtNeedsFuel:boolean):PeopleResult {
  const h=p.hidden;
  if(debtNeedsFuel?c.phase!=='alienDebt':c.phase!=='hiddenFuel')return 'phase';
  if(debtNeedsFuel?c.ship.fuel>=9:c.ship.fuel>0)return 'hidden-not-needed';
  if(!h||c.turn<=h.from||c.turn>h.until)return 'hidden-unavailable';
  const culprit=getSlot(c,h.slot);
  if(!culprit||culprit.life==='eliminated')return {campaign:c,people:{...p,hidden:null}};
  const fuel=c.ship.fuel+h.fuel;
  if(!natural(fuel))return 'fuel-overflow';
  const next=specialSuccession({...c,ship:{...c.ship,fuel}},culprit);
  return typeof next==='string'?next:{campaign:next,people:{...p,hidden:null}};
}
export function reducePeople(c:Campaign,p:People,actor:ID|null,a:PeopleAction):PeopleResult {
  if(c.phase==='terminal')return 'terminal';
  const m=p.mutiny?.turn===c.turn?p.mutiny:null;
  if(c.phase==='mutiny'&&m&&a.kind.startsWith('mutiny-')&&!currentMutiny(c,m))return 'mutiny-roster-changed';
  switch(a.kind) {
    case 'mutiny-open': {
      if(actor!==null||c.phase!=='mutiny'||m||typeof a.martial!=='boolean')return 'mutiny-context';
      const com=command(c);
      if(!com)return 'command';
      const eligible=eligibleHumans(c), request=eligible.filter(x=>x!==com.player);
      const next:Mutiny={turn:c.turn,stage:a.martial||!request.length?'passed':'request',commander:com,
        electorate:eligible,requests:[],candidates:[com],ballots:[],winner:null};
      return {campaign:c,people:{...p,mutiny:next}};
    }
    case 'mutiny-request': {
      if(c.phase!=='mutiny'||!m||m.stage!=='request'||actor===null||actor===m.commander.player||
        typeof a.yes!=='boolean'||!m.electorate.includes(actor)||m.requests.some(x=>x.player===actor))return 'mutiny-request';
      const requests=[...m.requests,{player:actor,yes:a.yes}];
      const n=m.electorate.length-1;
      const stage:Stage=requests.filter(x=>x.yes).length>=Math.floor(n/2)+1?'nominations':
        requests.length===n?'passed':'request';
      return {campaign:c,people:{...p,mutiny:{...m,requests,stage}}};
    }
    case 'mutiny-nominate': {
      const slot=getSlot(c,a.slot);
      if(c.phase!=='mutiny'||!m||m.stage!=='nominations'||!slot||actor===null||actor!==slot.controller||
        !operational(c,slot)||!m.electorate.includes(actor)||m.candidates.some(x=>x.player===actor))return 'nomination';
      return {campaign:c,people:{...p,mutiny:{...m,candidates:[...m.candidates,{player:actor,slot:a.slot}]}}};
    }
    case 'mutiny-election':
      // A trusted adapter may attest that the actual discussion/candidacies ended.
      // No timeout, abandoned vote, automatic closure or synthetic candidacy.
      if(c.phase!=='mutiny'||!m||m.stage!=='nominations'||actor!==null||m.candidates.length<2)return 'election-pending';
      return {campaign:c,people:{...p,mutiny:{...m,stage:'election'}}};
    case 'mutiny-vote': {
      if(c.phase!=='mutiny'||!m||m.stage!=='election'||actor===null||!m.electorate.includes(actor)||
        !m.candidates.some(x=>x.slot===a.candidate)||m.ballots.some(x=>x.player===actor))return 'election-vote';
      const ballots=[...m.ballots,{player:actor,candidate:a.candidate}];
      if(ballots.length!==m.electorate.length)return {campaign:c,people:{...p,mutiny:{...m,ballots}}};
      const tallies=m.candidates.map(x=>({slot:x.slot,n:ballots.filter(v=>v.candidate===x.slot).length}));
      const max=Math.max(...tallies.map(x=>x.n)), winners=tallies.filter(x=>x.n===max);
      const winner=winners.length===1?winners[0]!.slot:m.commander.slot;
      return {campaign:c,people:{...p,mutiny:{...m,stage:winner===m.commander.slot?'retained':'elected',ballots,winner}}};
    }
    case 'mutiny-apply':
      return c.phase==='mutiny'&&m&&actor===null?settleMutiny(c,p,m):'mutiny-pending';
    case 'accuse':return actor!==null?accusation(c,p,actor,a.slot):'accusation';
    case 'hidden-fuel': return actor===null?hiddenFuel(c,p,a.debtNeedsFuel===true):'authority';
    case 'people-expiry': {
      if(actor!==null||c.phase!=='opening'&&c.phase!=='expiry')return 'phase';
      // Two following turns (T+1, T+2); release before opening T+3.
      const release=c.phase==='opening'?p.custody.filter(x=>c.turn>x.expires):[];
      // A supplied list is the authoritative set of *other* holds after
      // composition; without it only clear a hold known exclusive on arrest.
      const ids=new Set(release.filter(x=>a.otherHolds===undefined?x.exclusive:!a.otherHolds.includes(x.slot)).map(x=>x.slot));
      const campaign={...c,slots:c.slots.map(x=>ids.has(x.id)&&x.life==='active'?{...x,unavailable:false}:x)};
      const people={...p,custody:p.custody.filter(x=>!release.includes(x)),
        hidden:p.hidden&&((c.phase==='expiry'&&c.turn>=p.hidden.until)||getSlot(c,p.hidden.slot)?.life==='eliminated')?null:p.hidden};
      return {campaign,people};
    }
    default:return 'people-action';
  }
}
