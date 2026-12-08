import { checkpointBoundary, createCampaign, personalProjection, publicProjection } from '../f1/campaign.js';
import { createRun } from '../f1/engine.js';
import type { Request, Receipt } from '../f1/engine.js';
import { frozen, getSlot, operational, reject, sample, validId } from '../f1/model.js';
import type { Campaign, Decision, ID, RandomPort, Setup, Ship } from '../f1/model.js';
import { applyHostEffect, applyOperation } from '../f1/turn.js';
import type { HostEffect, Operation } from '../f1/turn.js';
import { canVisit, createGalaxy, pickHint, sectorView, usefulHints } from './galaxy.js';
import type { Cipher, Coordinate, Destination, Digit, Galaxy, Hint, Layout } from './galaxy.js';
import { createPuzzle, difficulty, prompt, verifyAnswer } from './puzzles.js';
import type { Profiles, Puzzle, PuzzleKind } from './puzzles.js';
import { ballot, navigator, noEffects, simulateJump } from './route.js';
import type { Ballot, Effects } from './route.js';
import { applyEquip, changeBalances, createMarket, spaceTrade } from './ship.js';
import type { Commerce, Equip, Item, Market } from './ship.js';

type Challenge=Readonly<{clue:ID;slot:ID;player:ID;turn:number;stage:'reveal'|'answer';puzzle:Puzzle}>;
type Passive=Readonly<{turn:number; waiting:ID|null}>;
export type Voyage<S>=Readonly<{
  campaign:Campaign; random:S; galaxy:Galaxy; destination:Destination|'winning'|null;
  market:Market|null; catalog:readonly Item[]; clues:readonly Cipher[];
  effects:Effects; modules?:Readonly<Record<string,unknown>>; ballot:Ballot; challenges:readonly Challenge[]; passive:Passive;
}>;
export type VoyageSettings<S>=Readonly<{random:RandomPort<S>;puzzles:Profiles;baseHp:Setup['baseHp']; afterEffect?:(before:Voyage<S>,after:Voyage<S>)=>Voyage<S>}>;
type PlayerAction = Commerce | Equip
  | Readonly<{kind:'propose';destination:Coordinate}>
  | Readonly<{kind:'routeVote';destination:Coordinate;approve:boolean}>
  | Readonly<{kind:'appointDeputy';slot:ID}>
  | Readonly<{kind:'answer';clue:ID;answer:unknown}>;
type HostAction =
  | Readonly<{kind:'activate';effect:'mirror'|'dual'|'curse'}>
  | Readonly<{kind:'grantHint';clue:ID;level:Hint['kind']}>
  | Readonly<{kind:'passiveIntercept';clue:ID}>
  | Readonly<{kind:'passiveFallback';level:Hint['kind']}>
  | Readonly<{kind:'openPuzzle';clue:ID;slot:ID;puzzle:PuzzleKind}>
  | Readonly<{kind:'hidePuzzle';clue:ID}>
  | Readonly<{kind:'settledResources';delta:Partial<Pick<Ship,'fuel'|'materials'|'medical'>>}>;

export function newVoyage<S>(setup:Setup,epoch:ID,settings:VoyageSettings<S>,rngState:S,layout:Layout<S>,start:Coordinate|null=null) {
  const g=createGalaxy(settings.random,structuredClone(rngState),layout,start);
  return resumeVoyage({campaign:createCampaign(setup),random:g.state,galaxy:g.galaxy,destination:null,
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
  function process<T>(request:Request<T>,player:ID|null,fn:(now:Voyage<S>,action:T)=>Voyage<S>|string):Receipt {
    let updated:Voyage<S>|undefined;
    const out=engine.resolve(request,player,s=>{
      const before={...world,campaign:s};
      const result=fn(before,request.action);
      if(typeof result==='string')return reject(s,result);
      updated=frozen(settings.afterEffect?.(before,result)??result);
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
        const campaign=applyEquip(c,player,a,w.catalog);
        return campaign?{...w,campaign}:'equipment';
      }
      case 'buyLot': case 'buyItem': case 'sellItem': {
        const changed=w.market?spaceTrade(c,player,w.market,a,w.catalog):null;
        return changed?{...w,...changed}:'trade';
      }
      case 'answer': {
        const ch=w.challenges.find(k=>k.clue===a.clue);
        const clue=w.clues.find(x=>x.id===a.clue);
        const slot=ch?actor(c,ch.slot,player):null;
        if(!decoding(c)||!ch||ch.player!==player||!slot||!clue||ch.stage!=='answer'||ch.turn!==c.turn||
          slot.usedTurn===c.turn||clue.attemptedTurn===c.turn||clue.decoded)return 'decipher';
        if(ch.puzzle.kind==='number' ? !Number.isSafeInteger(a.answer) :
            !Array.isArray(a.answer)||!a.answer.length||!a.answer.every(x=>typeof x==='string'))return 'answer-format';
        const decoded=verifyAnswer(ch.puzzle,a.answer);
        return {...w,challenges:w.challenges.filter(x=>x!==ch),clues:w.clues.map(x=>x===clue?{...x,decoded,attemptedTurn:c.turn}:x),
          campaign:{...c,slots:c.slots.map(x=>x===slot?{...x,usedTurn:c.turn}:x)}};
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
        // Existing rule 138 baseline. No default fallback policy is invented.
        const roll=sample(port,w.random,1,100), next={...w,random:roll.state,passive:{turn:c.turn,waiting:null}};
        if(roll.value>20)return next;
        const level=sample(port,roll.state,1,100);
        const added=addHint({...next,random:level.state},a.clue,level.value<=50?'coordinate':level.value<=85?'prefix':'digit');
        if(typeof added!=='string')return added;
        const possible=levels.some(k=>usefulHints(w.galaxy,w.clues,k).length>0);
        return {...next,random:level.state,passive:{turn:c.turn,waiting:possible?a.clue:null}};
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
        const p=createPuzzle(a.puzzle,difficulty(slot),profiles,port,w.random);
        return {...w,random:p.state,challenges:[...w.challenges,{clue:clue.id,slot:slot.id,player:slot.controller,
          turn:c.turn,stage:a.puzzle==='memory'||a.puzzle==='symbols'?'reveal':'answer',puzzle:p.puzzle}]};
      }
      case 'hidePuzzle': {
        if(!decoding(c)||!w.challenges.some(x=>x.clue===a.clue&&x.stage==='reveal'))return 'decipher';
        return {...w,challenges:w.challenges.map(x=>x.clue===a.clue?{...x,stage:'answer'}:x)};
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
      // person is skipped only in the exact first-death sole-survivor case.
      const unstaffed=applyHostEffect(next,{kind:'continueUnstaffed'},baseHp);
      if(!unstaffed.reason)next=unstaffed.state;
    }
    return {...w,campaign:next,effects:next.phase==='terminal'?noEffects:effects,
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
        .map(x=>({clue:x.clue,slot:x.slot,stage:x.stage,puzzle:prompt(x.puzzle,x.stage)}))}:null;
    },
    submitF1(player:ID,q:Request<Operation>) {
      if(!validId(player)||!q?.action||!['heal','repair','confirmEnd'].includes(q.action.kind))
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
