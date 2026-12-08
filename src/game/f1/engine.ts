import { createCampaign } from './campaign.js';
import { frozen, natural, positive, roles, validId } from './model.js';
import type { Campaign, Decision, ID, Setup } from './model.js';
import { applyHostEffect, applyOperation } from './turn.js';
import type { HostEffect, Operation } from './turn.js';

export type Request<T> = Readonly<{ epoch:ID; id:ID; revision:number; action:T }>;
export type Receipt = Readonly<{
  status:'accepted'|'rejected'|'replay'|'collision'|'stale'|'paused'|'invalid';
  revision:number; reason?:string; original?:'accepted'|'rejected';
}>;
type Entry = Readonly<{fingerprint:string; receipt:Receipt}>;

/** Canonicalizes JSON wire-shaped intents, not campaign state or any private data. */
function intent(value:unknown):unknown {
  if(value===null||typeof value==='string'||typeof value==='boolean'||
      (typeof value==='number'&&Number.isFinite(value)))return value;
  if(Array.isArray(value))return value.map(intent);
  if(value&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null))
    return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,intent(v)]));
  throw Error('non-json');
}

/** Single authoritative tablet-local sequencer, with an ephemeral per-epoch receipt book.
 * The trusted half is never exposed to client transport. Reconnect keeps the same instance;
 * only a correctly restored checkpoint may start a new epoch. No storage is performed here. */
export function createRun(state:Campaign,epoch:ID,baseHp:Setup['baseHp']) {
  if(!validId(epoch)||!roles.every(r=>positive(baseHp[r]))||!positive(baseHp.ensign))throw Error('run-config');
  if(state.schema!=='utr-f1/1'||(state.phase!=='boundary'&&state.phase!=='terminal')) throw Error('not-a-checkpoint');
  const catalog=frozen({...baseHp});
  // Earlier builds recorded permanent transfers in assigned while retaining the
  // original holder. Normalize only that legacy mismatch (never controller,
  // which may be a temporary delegation).
  const restored=state.slots.some(x=>x.holder!==x.assigned)?{...state,
    slots:state.slots.map(x=>x.holder===x.assigned?x:{...x,holder:x.assigned})}:state;
  let campaign=frozen(restored),revision=0,paused=false;
  const receipts=new Map<string,Entry>();
  function execute<T>(request:Request<T>,scope:ID|null,apply:()=>Decision,namespace='f1'):Receipt {
    if(!request||request.epoch!==epoch||!validId(request.id)||!natural(request.revision)||
      (scope!==null&&!validId(scope)))return {status:'invalid',revision};
    let fingerprint:string;
    try { fingerprint=JSON.stringify(intent(request.action)); }
    catch {return {status:'invalid',revision};}
    const key=JSON.stringify([namespace,scope,request.id]);
    const seen=receipts.get(key);
    if(seen) {
      if(seen.fingerprint!==fingerprint)return {status:'collision',revision};
      const original=seen.receipt;
      return {...original,status:'replay',original:original.status==='accepted'?'accepted':'rejected'};
    }
    if(paused)return {status:'paused',revision};
    if(request.revision!==revision)return {status:'stale',revision};
    if(!natural(revision+1))return {status:'invalid',revision};
    const result=apply();
    if(!result.reason) {campaign=frozen(result.state);revision++;}
    const receipt=frozen<Receipt>(result.reason?
      {status:'rejected',revision,reason:result.reason}:{status:'accepted',revision});
    receipts.set(key,{fingerprint,receipt});
    return receipt;
  }
  return {
    snapshot:()=>campaign, revision:()=>revision, isPaused:()=>paused,
    /** In future F0 determines when all expected devices are aligned. This switch only freezes F1. */
    setPaused(value:boolean) { if(typeof value!=='boolean')throw Error('pause-state');paused=value; },
    submit(player:ID,request:Request<Operation>,guard?:()=>string|undefined):Receipt {
      if(!validId(player)||!request?.action||!['heal','repair','confirmEnd','crewVote','replacementChoice'].includes(request.action.kind))
        return {status:'invalid',revision};
      return execute(request,player,()=>{
        const reason=guard?.();return reason?{state:campaign,reason}:applyOperation(campaign,player,request.action);
      });
    },
    /** Trusted application plug-in; player identity and resolver never come from the transport. */
    resolve<T>(request:Request<T>,actor:ID|null,rule:(current:Campaign)=>Decision):Receipt {
      if(actor!==null&&!validId(actor))return {status:'invalid',revision};
      return execute(request,actor,()=>rule(campaign),actor===null?'extension':'f1');
    },
    apply(request:Request<HostEffect>):Receipt {
      if(!request?.action||!['begin','finishOperations','continueUnstaffed','replaceOpening','complete','arrival','closeSurvival','sealJournal',
        'harm','death','mutinyResolved','temporaryControl','definitiveControl','resolveSuccession','openAdministrationVote','resolveAdministrationVote','privateMessage'].includes(request.action.kind))
        return {status:'invalid',revision};
      return execute(request,null,()=>applyHostEffect(campaign,request.action,catalog));
    }
  };
}

export function newRun(setup:Setup,epoch:ID) {return createRun(createCampaign(setup),epoch,setup.baseHp);}
