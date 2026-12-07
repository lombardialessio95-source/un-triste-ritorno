import {randomUUID} from 'node:crypto';
import {schema,engine} from './original.mjs';
import {add,decode,encode,fail} from './checkpoint.mjs';

export const strategies=Object.freeze(['base-plus','split-total']);
const {isCommand,token}=schema;
const wire=(room,epoch)=>Object.freeze({room,epoch});
const makeEpoch=()=>wire(randomUUID(),randomUUID());

// Local authoritative witness, controlled by the test. No network/SDK semantics.
export class LocalPublisher {
  #entries=new WeakMap();
  emit(plan,outcome) {
    if(this.#entries.has(plan)) fail('DOUBLE_SEND');
    if(!['ack','lost-after','lost-before','unknown'].includes(outcome)) fail('TEST_MODE');
    const entry=outcome==='unknown' ? null :
      outcome==='lost-before' ? Object.freeze({status:'not-committed'}) :
      Object.freeze({status:'committed',receipt:plan.receipt});
    this.#entries.set(plan,entry);
    return outcome==='ack' ? entry : null;
  }
  proof(plan){return this.#entries.get(plan)??null;}
  // Explicit local disproof, available only to the fixture once the source has settled.
  settle(plan,committed) {
    if(!this.#entries.has(plan) || this.#entries.get(plan)!==null) fail('TEST_MODE');
    this.#entries.set(plan,committed ? Object.freeze({status:'committed',receipt:plan.receipt})
      : Object.freeze({status:'not-committed'}));
  }
}

export function matchesReceipt(expected,observed) {
  const keys=['room','epoch','uid','id','playerId','status','counter','commitId'];
  return !!observed && Object.keys(observed).length===keys.length &&
    keys.every(k=>Object.hasOwn(observed,k)&&Object.is(expected[k],observed[k]));
}

export class Session {
  #anchor; #scope; #rep; #layout; #bindings=new Map(); #receipts=new Map();
  #generation=0; #started=false; #phase='aligning'; #plans=new WeakMap(); #pending=null;
  constructor(bytes,layout) {
    if(!strategies.includes(layout)) fail('LAYOUT');
    this.#anchor=decode(bytes);
    this.#scope=makeEpoch();
    this.#layout=layout;
    this.#rep=this.#representation(engine.initial(this.#scope.epoch),this.#anchor.data.state.pingTotal);
  }
  #representation(native,total) {
    Object.freeze(native.accepted); Object.freeze(native);
    return Object.freeze(this.#layout==='base-plus' ? {native} : {native,total});
  }
  #counter(rep=this.#rep) {
    const expected=add(this.#anchor.data.state.pingTotal,rep.native.counter);
    if(this.#layout==='split-total' && rep.total!==expected) fail('DIVERGENCE');
    return this.#layout==='base-plus'?expected:rep.total;
  }
  // Trusted synthetic binding; not authentication or a recovery policy.
  bind(uid,playerId) {
    if(this.#phase!=='aligning' || this.#started || this.#pending!==null || !token(uid) ||
      !this.#anchor.data.state.players.some(p=>p.playerId===playerId) ||
      this.#bindings.has(uid) || [...this.#bindings.values()].includes(playerId)) fail('BIND');
    this.#bindings.set(uid,playerId);
  }
  publicView(){return Object.freeze({epoch:this.#scope.epoch,counter:this.#counter()});}
  alignment(){
    return Object.freeze({...this.#scope,generation:this.#generation,counter:this.#counter()});
  }
  resume(a,acked){
    const c=this.alignment();
    if(this.#phase!=='aligning' || (this.#pending && this.#pending.status!=='retryable') ||
      Object.keys(c).some(k=>a?.[k]!==c[k]) || !Array.isArray(acked) ||
      this.#bindings.size===0 || acked.length!==this.#bindings.size ||
      new Set(acked).size!==acked.length || acked.some(uid=>!this.#bindings.has(uid))) fail('ALIGN');
    this.#phase='active';this.#started=true;
  }
  pause(){
    if(this.#phase==='terminated') fail('CLOSED');
    this.#phase='aligning'; this.#generation=add(this.#generation,1);
  }
  abandon(){
    this.#phase='terminated'; this.#pending=null; this.#bindings.clear();
    this.#receipts.clear(); this.#plans=new WeakMap();
  }
  personalView(uid) {
    const playerId=this.#bindings.get(uid);
    const person=this.#anchor.data.state.players.find(p=>p.playerId===playerId);
    if(!person) fail('BIND');
    return Object.freeze({playerId:person.playerId,note:person.note});
  }
  receipt(uid,id){
    if(!this.#bindings.has(uid) || !token(id)) fail('BIND');
    const r=this.#receipts.get(uid+':'+id);
    // Viewer identity is supplied by the future trusted adapter, never by a phone payload.
    return r ? Object.freeze({id:r.id,epoch:r.epoch,status:r.status,counter:r.counter}) : null;
  }
  prepare(room,uid,input){
    if(room!==this.#scope.room || !isCommand(input) || input.epoch!==this.#scope.epoch) return {status:'stale-or-invalid'};
    if(this.#phase!=='active' || this.#pending) return {status:'blocked'};
    if(!this.#bindings.has(uid)) return {status:'unauthorized'};
    const key=uid+':'+input.id;
    const native=engine.apply(this.#rep.native,uid,input);
    if(native.result==='duplicate') {
      if(!this.#receipts.has(key)) fail('DIVERGENCE');
      return {status:'duplicate',receipt:this.receipt(uid,input.id)};
    }
    const before=this.#counter();
    const status=native.result==='accepted' && before<Number.MAX_SAFE_INTEGER?'accepted':'overflow';
    const candidate=status==='accepted'?this.#representation(native.state,add(before,1)):this.#rep;
    const handle=Object.freeze({});
    const receipt=Object.freeze({...this.#scope,uid,id:input.id,playerId:this.#bindings.get(uid),
      status,counter:this.#counter(candidate),commitId:randomUUID()});
    // Overflow never changes current generation, counter or technical ledger.
    if(status==='overflow') return {status};
    const inputCopy=Object.freeze({...input});
    const plan=Object.freeze({base:this.#rep,candidate,key,receipt,generation:this.#generation,
      request:Object.freeze({receipt,input:inputCopy})});
    this.#plans.set(handle,plan);
    return {status:'prepared',handle};
  }
  #promote(plan,proof){
    if(proof?.status!=='committed' || !matchesReceipt(plan.receipt,proof.receipt) ||
      plan.base!==this.#rep || this.#receipts.has(plan.key)) fail('PROOF');
    this.#rep=plan.candidate;
    this.#receipts.set(plan.key,plan.receipt);
    this.#pending=null;
    return 'accepted';
  }
  publish(handle,publisher,outcome='ack'){
    const plan=this.#plans.get(handle);
    if(!plan || this.#phase!=='active' ||
      (this.#pending && (this.#pending.status!=='retryable' || this.#pending.handle!==handle)) ||
      plan.base!==this.#rep || plan.generation!==this.#generation) fail('STALE_PLAN');
    this.#pending={plan,publisher,status:'sent'};
    let proof;
    try{proof=publisher.emit(plan.request,outcome);}
    catch(e){this.pause();throw e;}
    if(proof) {
      try{return this.#promote(plan,proof);}
      catch(e){this.pause();throw e;}
    }
    this.pause();return 'uncertain';
  }
  reconcile(){
    const wait=this.#pending;
    if(!wait) return 'idle';
    if(wait.status==='retryable') return 'not-committed';
    const proof=wait.publisher.proof(wait.plan.request);
    if(!proof) return 'uncertain';
    if(proof.status==='not-committed'){wait.status='retryable';return 'not-committed';}
    return this.#promote(wait.plan,proof);
  }
  retryIntent(){
    if(this.#phase!=='active' || this.#pending?.status!=='retryable') fail('RETRY');
    const handle=Object.freeze({});
    const plan=Object.freeze({...this.#pending.plan,generation:this.#generation,
      request:Object.freeze({...this.#pending.plan.request})});
    this.#plans.set(handle,plan);
    this.#pending.handle=handle;
    return {status:'prepared',handle};
  }
  #checkpointCursor=null;
  #tickets=new WeakMap();
  candidate(nextId) {
    if(this.#phase!=='active'||this.#pending) fail('BOUNDARY_BLOCKED');
    const cursor=this.#checkpointCursor??this.#anchor;
    const prev=cursor.data;
    const ticket=Object.freeze({expected:cursor.bytes,bytes:encode({...prev,checkpointId:nextId,
      previousId:prev.checkpointId,generation:add(prev.generation,1),boundary:'turn-end',
      state:{...prev.state,pingTotal:this.#counter()}})});
    this.#tickets.set(ticket,{rep:this.#rep,generation:this.#generation});
    return ticket;
  }
  save(archive,ticket) {
    const cursor=this.#checkpointCursor??this.#anchor;
    const origin=this.#tickets.get(ticket);
    if(!origin || this.#phase!=='active' || this.#pending ||
      origin.rep!==this.#rep || origin.generation!==this.#generation) fail('BOUNDARY_STALE');
    // This synchronous private adapter models CAS + confirmation, not split commits.
    if(cursor.bytes!==ticket.expected && cursor.bytes!==ticket.bytes) fail('BOUNDARY_STALE');
    const result=archive.commit(ticket.expected,ticket.bytes);
    const [current,previous]=archive.snapshot();
    if(current!==ticket.bytes||previous!==ticket.expected) fail('CHECKPOINT_UNCONFIRMED');
    // Move the save cursor but not the session's immutable baseline or marker set.
    this.#checkpointCursor=decode(current);
    return result;
  }
}
