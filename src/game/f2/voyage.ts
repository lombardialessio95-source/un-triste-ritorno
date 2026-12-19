import { checkpointBoundary, createCampaign, createSoloCampaign, personalProjection, publicProjection } from '../f1/campaign.js';
import { commandAuthority } from '../f1/crew.js';
import { createRun } from '../f1/engine.js';
import type { Request, Receipt } from '../f1/engine.js';
import { frozen, getSlot, operational, reject, sample, validId } from '../f1/model.js';
import type { Campaign, Decision, ID, RandomPort, Setup, Ship } from '../f1/model.js';
import { applyHostEffect, applyOperation } from '../f1/turn.js';
import type { HostEffect, Operation } from '../f1/turn.js';
import { canVisit, createGalaxy, drawUsefulHint, pickHint, quotaLayout, sectorView } from './galaxy.js';
import type { Cipher, Coordinate, Destination, Digit, Galaxy, Hint, Layout } from './galaxy.js';
import { createPuzzle, difficulty, prompt, verifyAnswer } from './puzzles.js';
import type { Difficulty, Profiles, Puzzle, PuzzleKind } from './puzzles.js';
import { ballot, navigator, noEffects, simulateJump } from './route.js';
import type { Ballot, Effects } from './route.js';
import { adjudicateEquip, applyEquip, changeBalances, createMarket, spaceTrade } from './ship.js';
import type { Commerce, Equip, Item, Market } from './ship.js';

export type PuzzleTiming=Readonly<Partial<Record<PuzzleKind,Partial<Record<Difficulty,Readonly<{ revealMs?:number; answerMs:number }>>>>>>;
type Challenge=Readonly<{clue:ID;slot:ID;player:ID;turn:number;stage:'reveal'|'answer';puzzle:Puzzle;remainingMs?:number;answerMs?:number}>;
type ArmoryCase=Readonly<{item:ID;slot:ID;turn:number;claimants:readonly ID[]}>;
type Passive=Readonly<{turn:number; waiting:ID|null}>;
export type Voyage<S>=Readonly<{
  campaign:Campaign; random:S; galaxy:Galaxy; destination:Destination|'winning'|null;
  market:Market|null; catalog:readonly Item[]; clues:readonly Cipher[]; armoryCases?:readonly ArmoryCase[];
  effects:Effects; modules?:Readonly<Record<string,unknown>>; ballot:Ballot; challenges:readonly Challenge[]; passive:Passive;
}>;
export type VoyageSettings<S>=Readonly<{random:RandomPort<S>;puzzles:Profiles;puzzleTiming?:PuzzleTiming;baseHp:Setup['baseHp']; afterEffect?:(before:Voyage<S>,after:Voyage<S>,catalog:Setup['baseHp'])=>Voyage<S>}>;
type PlayerAction = Commerce | Equip
  | Readonly<{kind:'propose';destination:Coordinate}>
  | Readonly<{kind:'routeVote';destination:Coordinate;approve:boolean}>
  | Readonly<{kind:'appointDeputy';slot:ID}>
  | Readonly<{kind:'answer';clue:ID;answer:unknown}>
  | Readonly<{kind:'abandonPuzzle';clue:ID}>
  | Readonly<{kind:'contestEquip';item:ID;actor:ID}>
  | Readonly<{kind:'resolveEquip';item:ID;winner:ID}>;
type HostAction =
  | Readonly<{kind:'activate';effect:'mirror'|'dual'|'curse'}>
  | Readonly<{kind:'grantHint';clue:ID;level:Hint['kind']}>
  | Readonly<{kind:'passiveIntercept';clue:ID}>
  | Readonly<{kind:'passiveFallback';level:Hint['kind']}>
  | Readonly<{kind:'openPuzzle';clue:ID;slot:ID;puzzle:PuzzleKind}>
  | Readonly<{kind:'hidePuzzle';clue:ID}>
  | Readonly<{kind:'tickPuzzles';elapsedMs:number}>
  | Readonly<{kind:'settledResources';delta:Partial<Pick<Ship,'fuel'|'materials'|'medical'>>}>;

export function newVoyage<S>(setup:Setup,epoch:ID,settings:VoyageSettings<S>,rngState:S,layout:Layout<S>=quotaLayout(settings.random),start:Coordinate|null=null) {
  return beginVoyage(createCampaign(setup),epoch,settings,rngState,layout,start);
}
export function newSoloVoyage<S>(setup:Setup,epoch:ID,settings:VoyageSettings<S>,rngState:S,layout:Layout<S>) {
  return beginVoyage(createSoloCampaign(setup),epoch,settings,rngState,layout,null);
}
function beginVoyage<S>(campaign:Campaign,epoch:ID,settings:VoyageSettings<S>,rngState:S,layout:Layout<S>,start:Coordinate|null){
  const g=createGalaxy(settings.random,structuredClone(rngState),layout,start);
  return resumeVoyage({campaign,random:g.state,galaxy:g.galaxy,destination:null,
    market:null,catalog:[],clues:[],effects:noEffects,ballot:ballot(1),challenges:[],passive:{turn:0,waiting:null}},epoch,settings);
}

/** Only for trusted initial/end-turn/terminal snapshots. Keep the same instance on live reconnect. */
export function resumeVoyage<S>(snapshot:Voyage<S>,epoch:ID,settings:VoyageSettings<S>) {
  const baseHp=frozen({...settings.baseHp});
  const engine=createRun(snapshot.campaign,epoch,baseHp);
  let world=frozen(snapshot);
  const current=():Voyage<S>=>({...world,campaign:engine.snapshot()});
  const port=settings.random;
  const profiles=frozen(structuredClone(settings.puzzles));
  const timing=frozen(structuredClone(settings.puzzleTiming??{}));
  for(const group of Object.values(timing))for(const t of Object.values(group??{}))
    if(!t||!Number.isSafeInteger(t.answerMs)||t.answerMs<=0||
       t.revealMs!==undefined&&(!Number.isSafeInteger(t.revealMs)||t.revealMs<=0))throw Error('puzzle-timing');
  function spend(w:Voyage<S>,ch:Challenge,decoded:boolean):Voyage<S> {
    const c=w.campaign;
    return {...w,challenges:w.challenges.filter(x=>x!==ch),
      clues:w.clues.map(x=>x.id===ch.clue?{...x,decoded,attemptedTurn:c.turn}:x),
      campaign:{...c,slots:c.slots.map(x=>x.id===ch.slot?{...x,usedTurn:c.turn}:x),
        personal:[...c.personal,{recipient:ch.player,text:decoded
          ?'Decifrazione riuscita. L’indizio è ora nel registro comune.'
          :'Tentativo di decifrazione non riuscito. L’indizio resta disponibile per un turno successivo.'}]}};
  }
  function answering(ch:Challenge):Challenge {
    const {remainingMs:_old,...rest}=ch;
    return {...rest,stage:'answer',...(ch.answerMs?{remainingMs:ch.answerMs}:{})};
  }
  function process<T>(request:Request<T>,player:ID|null,fn:(now:Voyage<S>,action:T)=>Voyage<S>|string):Receipt {
    let updated:Voyage<S>|undefined;
    const out=engine.resolve(request,player,s=>{
      const before={...world,campaign:s};
      const result=fn(before,request.action);
      if(typeof result==='string')return reject(s,result);
      updated=frozen(settings.afterEffect?.(before,result,baseHp)??result);
      return {state:updated.campaign};
    });
    if(out.status==='accepted'&&updated)world=updated;
    return out;
  }
  function jump(w:Voyage<S>,proposed:Coordinate,b:Ballot):Voyage<S>|string {
    const j=simulateJump(w.campaign,w.galaxy,w.effects,proposed,port,w.random);
    if(!j)return 'jump';
    const effect=applyHostEffect(w.campaign,{kind:'arrival',result:j.result,hull:j.hull,fuel:j.fuel},baseHp);
    if(effect.reason)return effect.reason;
    const shop=j.at==='merchant'?createMarket('m'+j.actual,w.campaign.turn,port,j.state):null;
    const closed=effect.state.phase==='terminal';
    return {...w,campaign:effect.state,galaxy:j.galaxy,random:shop?.state??j.state,destination:j.at,
      effects:closed?noEffects:j.effects,ballot:b,market:shop?.market??null,
      catalog:shop?[...w.catalog,...shop.market.stock.items]:w.catalog};
  }
  const actor=(c:Campaign,id:ID,player?:ID)=>{
    const slot=getSlot(c,id);
    return slot&&slot.location==='ship'&&operational(c,slot)&&(player===undefined||slot.controller===player)?slot:null;
  };
  const decoding=(c:Campaign)=>c.phase==='operations'||c.phase==='passiveIntercept';

  function action(w:Voyage<S>,player:ID,a:PlayerAction):Voyage<S>|string {
    const c=w.campaign;
    if(c.phase==='terminal')return 'terminal';
    switch(a.kind) {
      case 'propose': case 'routeVote': case 'appointDeputy': {
        if(c.phase!=='navigation')return 'phase';
        const b=w.ballot.turn===c.turn?w.ballot:ballot(c.turn);
        const auth=navigator(c,b,w.effects);
        if(!auth)return 'command';
        if(a.kind==='appointDeputy') {
          if(player!==auth.commander||!auth.needsSecond||auth.second||!actor(c,a.slot)||
            actor(c,a.slot)?.controller===player)return 'deputy';
          return {...w,ballot:{...b,substitute:a.slot}};
        }
        if(a.kind==='propose') {
          if(player!==auth.commander||(b.proposal&&b.proposer===player&&auth.needsSecond)||c.ship.fuel<1||!canVisit(w.galaxy,a.destination)||
            b.votes.at(-1)?.coordinate===a.destination&&b.votes.at(-1)?.approved===false)return 'proposal';
          const next={...b,proposal:a.destination,proposer:player};
          return auth.needsSecond?{...w,ballot:next}:jump(w,a.destination,next);
        }
        if(!auth.needsSecond||auth.second!==player||player===auth.commander||
          b.proposal!==a.destination||b.proposer!==auth.commander||typeof a.approve!=='boolean')return 'approval';
        const next={...b,proposal:null,votes:[...b.votes,{coordinate:a.destination,approved:a.approve}]};
        return a.approve?jump(w,a.destination,next):{...w,ballot:next};
      }
      case 'equip': {
        const current=w.armoryCases??[];
        if(current.some(x=>x.turn===c.turn&&x.claimants.length&&x.slot===a.actor&&
          c.slots.find(s=>s.id===a.actor)?.equipment.includes(x.item)&&w.catalog.find(y=>y.id===x.item)?.slot===a.slot))
          return 'armory-dispute';
        const campaign=applyEquip(c,player,a,w.catalog);
        if(!campaign)return 'equipment';
        const stillIssued=current.filter(x=>x.turn===c.turn&&campaign.slots.find(s=>s.id===x.slot)?.equipment.includes(x.item));
        return {...w,campaign,armoryCases:a.item?[...stillIssued,{item:a.item,slot:a.actor,turn:c.turn,claimants:[]}]:stillIssued};
      }
      case 'contestEquip': {
        const match=w.armoryCases?.find(x=>x.item===a.item&&x.turn===c.turn);
        if(c.phase!=='operations'||!match||!actor(c,a.actor,player)||match.slot===a.actor||
          match.claimants.includes(a.actor)||c.slots.find(s=>s.id===match.slot)?.controller===player||
          !actor(c,match.slot)||!c.slots.find(s=>s.id===match.slot)?.equipment.includes(a.item))return 'armory-dispute';
        return {...w,armoryCases:w.armoryCases!.map(x=>x===match?{...x,claimants:[...x.claimants,a.actor]}:x)};
      }
      case 'resolveEquip': {
        const auth=commandAuthority(c),match=w.armoryCases?.find(x=>x.item===a.item&&x.turn===c.turn);
        const item=w.catalog.find(x=>x.id===a.item);
        if(c.phase!=='operations'||(auth.kind!=='ordinary'&&auth.kind!=='temporary')||auth.player!==player||
          !match?.claimants.length||!item||!(match.slot===a.winner||match.claimants.includes(a.winner)))return 'armory-dispute';
        const campaign=adjudicateEquip(c,item,match.slot,a.winner,w.catalog);
        return campaign?{...w,campaign,armoryCases:w.armoryCases!.filter(x=>x!==match)}:'armory-dispute';
      }
      case 'buyLot': case 'buyItem': case 'sellItem': {
        const changed=w.market?spaceTrade(c,player,w.market,a,w.catalog):null;
        return changed?{...w,...changed}:'trade';
      }
      case 'abandonPuzzle':
      case 'answer': {
        const ch=w.challenges.find(k=>k.clue===a.clue);
        const clue=w.clues.find(x=>x.id===a.clue);
        const slot=ch?actor(c,ch.slot,player):null;
        if(!decoding(c)||!ch||ch.player!==player||!slot||!clue||a.kind==='answer'&&ch.stage!=='answer'||ch.turn!==c.turn||
          slot.usedTurn===c.turn||clue.attemptedTurn===c.turn||clue.decoded)return 'decipher';
        if(a.kind==='abandonPuzzle')return spend(w,ch,false);
        if(ch.puzzle.kind==='number' ? !Number.isSafeInteger(a.answer) :
            !Array.isArray(a.answer)||!a.answer.length||!a.answer.every(x=>typeof x==='string'))return 'answer-format';
        return spend(w,ch,verifyAnswer(ch.puzzle,a.answer));
      }
      default:return 'action';
    }
  }
  const levels=['coordinate','prefix','digit'] as const;
  function addHint(w:Voyage<S>,id:ID,level:Hint['kind']):Voyage<S>|string {
    if(!validId(id)||w.clues.some(x=>x.id===id)||!levels.includes(level))return 'clue';
    const r=pickHint(w.galaxy,w.clues,level,port,w.random);
    return r.hint?{...w,random:r.state,clues:[...w.clues,{id,hint:r.hint,attemptedTurn:null,decoded:false}]}:'no-useful-clue';
  }
  function host(w:Voyage<S>,a:HostAction):Voyage<S>|string {
    const c=w.campaign;
    if(c.phase==='terminal')return 'terminal';
    switch(a.kind) {
      case 'activate': {
        if(c.phase!=='encounter')return 'phase';
        const e=w.effects;
        if(a.effect==='mirror'&&!e.mirror)return {...w,effects:{...e,mirror:{from:c.turn,left:5}}};
        if(a.effect==='dual'&&e.dualFrom===null)return {...w,effects:{...e,dualFrom:c.turn}};
        if(a.effect==='curse'&&e.curseFrom===null)return {...w,effects:{...e,curseFrom:c.turn}};
        return 'effect-active';
      }
      case 'grantHint': return c.phase==='encounter'||c.phase==='operations'?addHint(w,a.clue,a.level):'phase';
      case 'passiveIntercept': {
        if(c.phase!=='passiveIntercept'||w.passive.turn===c.turn||!validId(a.clue)||w.clues.some(x=>x.id===a.clue))return 'intercept';
        const roll=sample(port,w.random,1,100);
        const next={...w,random:roll.state,passive:{turn:c.turn,waiting:null}};
        if(roll.value>20)return next;
        const result=drawUsefulHint(w.galaxy,w.clues,port,roll.state);
        return {...next,random:result.state,clues:result.hint?
          [...w.clues,{id:a.clue,hint:result.hint,attemptedTurn:null,decoded:false}]:w.clues};
      }
      case 'passiveFallback': {
        if(c.phase!=='passiveIntercept'||w.passive.turn!==c.turn||!w.passive.waiting)return 'intercept';
        const result=addHint(w,w.passive.waiting,a.level);
        return typeof result==='string'?result:{...result,passive:{turn:c.turn,waiting:null}};
      }
      case 'openPuzzle': {
        const clue=w.clues.find(x=>x.id===a.clue),slot=actor(c,a.slot);
        if(!decoding(c)||!slot||!clue||clue.decoded||clue.attemptedTurn===c.turn||slot.usedTurn===c.turn||
          w.challenges.some(x=>x.clue===a.clue||x.slot===a.slot)||!['memory','symbols','number','logic'].includes(a.puzzle))
          return 'decipher';
        const d=difficulty(slot), p=createPuzzle(a.puzzle,d,profiles,port,w.random), t=timing[a.puzzle]?.[d];
        const stage=a.puzzle==='memory'||a.puzzle==='symbols'?'reveal':'answer';
        const remaining=stage==='reveal'?t?.revealMs:t?.answerMs;
        return {...w,random:p.state,challenges:[...w.challenges,{clue:clue.id,slot:slot.id,player:slot.controller,
          turn:c.turn,stage,puzzle:p.puzzle,...(t?{answerMs:t.answerMs}:{}),...(remaining?{remainingMs:remaining}:{})}]};
      }
      case 'hidePuzzle': {
        if(!decoding(c)||!w.challenges.some(x=>x.clue===a.clue&&x.stage==='reveal'))return 'decipher';
        return {...w,challenges:w.challenges.map(x=>x.clue===a.clue?answering(x):x)};
      }
      case 'tickPuzzles': {
        if(!decoding(c)||!Number.isSafeInteger(a.elapsedMs)||a.elapsedMs<=0||
          !w.challenges.some(x=>x.remainingMs!==undefined))return 'timer';
        // A trusted monotonic driver passes only active time. The run gate rejects all ticks during pause.
        let next=w;
        for(const original of w.challenges) {
          const ch=next.challenges.find(x=>x.clue===original.clue);
          if(!ch||ch.remainingMs===undefined)continue;
          let elapsed=a.elapsedMs,left=ch.remainingMs,stage=ch.stage;
          if(stage==='reveal'&&elapsed>=left){
            elapsed-=left;stage='answer';left=ch.answerMs!;
          }
          if(elapsed>=left)next=spend(next,ch,false);
          else next={...next,challenges:next.challenges.map(x=>x===ch?{...x,stage,remainingMs:left-elapsed}:x)};
        }
        return next;
      }
      case 'settledResources': {
        if(!['encounter','operations','alienDebt','hiddenFuel'].includes(c.phase))return 'phase';
        const ship=changeBalances(c.ship,a.delta);
        return ship?{...w,campaign:{...c,ship}}:'balances';
      }
      default:return 'effect';
    }
  }
  function f1Host(w:Voyage<S>,a:Exclude<HostEffect,{kind:'arrival'}>):Voyage<S>|string {
    const c=w.campaign;
    if(a.kind==='complete'&&a.step==='passiveIntercept'&&(w.passive.turn!==c.turn||w.passive.waiting||w.challenges.length))
      return 'intercept-pending';
    if(a.kind==='finishOperations'&&w.challenges.length)return 'decipher-pending';
    if(a.kind==='finishOperations'&&w.armoryCases?.some(x=>x.turn===c.turn&&x.claimants.length&&actor(c,x.slot)&&
      c.slots.find(s=>s.id===x.slot)?.equipment.includes(x.item)&&x.claimants.some(s=>actor(c,s))))return 'armory-dispute';
    let campaign=c,effects=w.effects;
    if(a.kind==='complete'&&a.step==='mirrorPenalty'&&effects.penaltyTurn===c.turn&&c.phase===a.step) {
      const fuel=c.ship.fuel, loss=Math.floor(fuel/10)+(fuel%10===0?0:1);
      campaign={...c,ship:{...c.ship,fuel:fuel-loss}};effects={...effects,penaltyTurn:null};
    }
    if(a.kind==='complete'&&a.step==='expiry'&&c.phase===a.step) {
      if(effects.dualFrom!==null&&c.turn-effects.dualFrom>=3)effects={...effects,dualFrom:null};
      if(effects.curseFrom!==null&&c.turn-effects.curseFrom>=5)effects={...effects,curseFrom:null};
    }
    const result:Decision=applyHostEffect(campaign,a,baseHp);
    if(result.reason)return result.reason;
    let next=result.state;
    if(a.kind==='complete'&&a.step==='return') {
      // Once obligations and return are resolved, a confirmation with no eligible
      // person is skipped only for verified unavailability or pending replacements.
      const unstaffed=applyHostEffect(next,{kind:'continueUnstaffed'},baseHp);
      if(!unstaffed.reason)next=unstaffed.state;
    }
    return {...w,campaign:next,...(a.kind==='begin'?{armoryCases:[]}:{}),effects:next.phase==='terminal'?noEffects:effects,
      destination:a.kind==='begin'?null:w.destination,market:next.phase==='terminal'||a.kind==='begin'?null:w.market};
  }
  return {
    revision:engine.revision,isPaused:engine.isPaused,setPaused:engine.setPaused,
    /** Installed local, authoritative modules only. These are not projection or network endpoints. */
    inspectModule:current,
    applyModule<T>(q:Request<T>,player:ID|null,reducer:(value:Voyage<S>,action:T)=>Voyage<S>|string) {
      return process(q,player,(value,a)=>value.campaign.phase==='terminal'?'terminal':reducer(value,a));
    },
    /** Private authoritative state, never expose to a player. */
    checkpoint() { const now=current(), b=checkpointBoundary(now.campaign); return b?{kind:b.kind,snapshot:frozen(now)}:null; },
    publicView(sector:Digit) {
      const w=current(), campaign=w.campaign;
      return {...publicProjection(campaign),map:sectorView(w.galaxy,sector,w.clues),destination:w.destination,
        clues:w.clues.filter(x=>x.decoded).map(x=>({id:x.id,hint:x.hint})),
        ciphers:w.clues.filter(x=>!x.decoded).map(x=>x.id),route:w.ballot.turn===campaign.turn?
          {proposal:w.ballot.proposal,votes:w.ballot.votes}:null,
        market:w.market?.turn===campaign.turn&&['encounter','operations'].includes(campaign.phase)?w.market.stock:null};
    },
    personalView(player:ID) {
      const w=current(), mine=personalProjection(w.campaign,player);
      return mine?{...mine,challenges:w.challenges.filter(x=>x.player===player&&actor(w.campaign,x.slot,player))
        .map(x=>({clue:x.clue,slot:x.slot,stage:x.stage,puzzle:prompt(x.puzzle,x.stage),...(x.remainingMs!==undefined?{remainingMs:x.remainingMs}:{})}))}:null;
    },
    submitF1(player:ID,q:Request<Operation>) {
      if(!validId(player)||!q?.action||!['heal','repair','confirmEnd','crewVote','replacementChoice'].includes(q.action.kind))
        return {status:'invalid' as const,revision:engine.revision()};
      return process(q,player,(w,a)=>{
        const slot='actor' in a?a.actor:null;
        if(slot&&w.challenges.some(x=>x.slot===slot))return 'decipher-pending';
        const decision=applyOperation(w.campaign,player,a);
        return decision.reason??{...w,campaign:decision.state};
      });
    },
    submit(player:ID,q:Request<PlayerAction>) { return validId(player)?process(q,player,(w,a)=>action(w,player,a)):
      {status:'invalid' as const,revision:engine.revision()}; },
    apply(q:Request<HostAction>) { return process(q,null,host); },
    applyF1(q:Request<Exclude<HostEffect,{kind:'arrival'}>>) {
      if((q.action as HostEffect).kind==='arrival')return {status:'invalid' as const,revision:engine.revision()};
      return process(q,null,f1Host);
    }
  };
}
