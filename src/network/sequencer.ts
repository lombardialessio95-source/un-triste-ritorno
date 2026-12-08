import {initial,apply,project} from '../core/engine.js';
import {isCommand,token,type State} from '../core/schema.js';
import {roomRoot,isPlayerId,type Admission,type Transport} from './rooms.js';
import {bounded,readAuthoritative,sameReceipt,type Receipt} from './receipts.js';
type Entry={uid:string;id:string;input:unknown};
type Pending={entry:Entry;next:State;receipt:Receipt;patch:Record<string,unknown>;playerId?:string};
export interface SessionPersistence {beforePublish():Promise<void>;allow(next:State):boolean;accepted(uid:string,input:unknown,next:State):Promise<void>;}
export type SyncStatus='ready'|'processing'|'uncertain'|'stopped';
// One owner instance per freshly created room. No recovery of existing rooms in F0-C.
export class RoomSequencer{
  private readonly root:string;
  private state:State;
  private readonly seen=new Set<string>();
  private readonly stableAccepted=new Set<string>();
  private readonly resolved=new Map<string,Receipt>();
  private readonly queue:Entry[]=[];
  private pending:Pending|undefined;
  private readonly sent:Pending[]=[];
  private readonly abort=new AbortController();
  private listenerGeneration=0;
  private working:Promise<void>|undefined;
  private live=true;
  private blocked=false;
  private paused=false;
  private fence:string|undefined;
  private listenerFailed=false;
  private stopListener:(()=>void)|undefined;
  private status:SyncStatus='ready';
  constructor(private readonly t:Transport,code:string,epoch:string,private readonly changed:(s:State,status:SyncStatus)=>void=()=>{},private readonly active:()=>boolean=()=>true,private readonly timeout=5000,private readonly persistence?:SessionPersistence){
    this.root=roomRoot(code);this.state=initial(epoch);
  }
  get inFlight(){return this.sent.length>0;}
  get isPaused(){return this.paused;}
  pause(){this.paused=true;}
  // Caller must have confirmed the newer server fence; an old in-flight batch
  // cannot commit after that transition. Never infer absence solely from timeout.
  async settlePaused(fenced=false):Promise<boolean>{
    this.pause();await this.working;this.ensure();
    if(this.sent.length&&this.pending){
      if(!await this.reconcile(this.pending.entry)){
        if(!fenced)return false;
        this.sent.length=0;this.pending=undefined;
      }
    }else this.pending=undefined;
    if(this.listenerFailed){this.stopListener?.();this.stopListener=undefined;this.listenerFailed=false;this.start();}
    this.blocked=this.listenerFailed;
    if(!this.blocked){const observed=await this.server('commands');this.ingest(observed);this.notify('ready');}
    return !this.blocked&&!this.sent.length;
  }
  resume(fence:string){this.ensure();if(this.sent.length||this.listenerFailed||this.blocked)throw Error('Unresolved publication');this.fence=fence;this.paused=false;void this.drain();}
  get snapshot():State{return this.state;}
  get phase():SyncStatus{return this.status;}
  get stats(){return {seen:this.seen.size,resolved:this.resolved.size,accepted:this.state.accepted.length,queued:this.queue.length,pending:!!this.pending};}
  private current(){return this.live&&this.active();}
  private ensure(){if(!this.current())throw Error('Sequencer closed');}
  private notify(status:SyncStatus){this.status=status;if(this.current())this.changed(this.state,status);}
  private path(e:Entry){return 'receipts/'+e.uid+'/'+e.id;}
  private key(e:Entry){return e.uid+':'+e.id;}
  start(){
    this.ensure();if(this.stopListener)throw Error('Already started');
    const generation=++this.listenerGeneration;
    try{
      this.stopListener=this.t.subscribe(this.root+'/commands',v=>{if(this.current()&&generation===this.listenerGeneration&&!this.listenerFailed)this.ingest(v);},()=>{if(this.current()&&generation===this.listenerGeneration){this.listenerFailed=true;this.blocked=true;this.notify('uncertain');}});
    }catch(e){this.listenerFailed=true;this.blocked=true;this.notify('uncertain');throw e;}
  }
  ingest(value:unknown){
    if(!this.current()||!value||typeof value!=='object')return;
    // Lexical order within each observed snapshot; earlier queued batches retain FIFO order.
    for(const uid of Object.keys(value).sort()){
      const entries=(value as Record<string,unknown>)[uid];if(!entries||typeof entries!=='object'||!token(uid))continue;
      for(const id of Object.keys(entries).sort()){
        if(!token(id))continue;
        const e={uid,id,input:(entries as Record<string,unknown>)[id]},key=this.key(e);
        if(this.seen.has(key))continue;this.seen.add(key);this.queue.push(e);
      }
    }
    void this.drain();
  }
  async idle(){await this.working;}
  async retry(){
    this.ensure();
    if(this.working)await this.working;
    this.ensure();this.blocked=false;if(this.listenerFailed){this.stopListener?.();this.stopListener=undefined;this.listenerFailed=false;this.start();}await this.drain();
  }
  close(){if(!this.live)return;this.live=false;this.listenerGeneration++;this.abort.abort();this.stopListener?.();this.stopListener=undefined;this.status='stopped';}
  private drain():Promise<void>{
    if(this.working)return this.working;
    if(!this.current()||this.blocked||this.paused)return Promise.resolve();
    this.working=this.run().finally(()=>{this.working=undefined;if(this.current()&&!this.blocked&&!this.paused&&(this.queue.length||this.pending))void this.drain();});
    return this.working;
  }
  private async server(path:string){this.ensure();const v=await readAuthoritative(this.t,this.root+'/'+path,this.timeout,this.abort.signal);this.ensure();return v;}
  private async authorized(uid:string):Promise<boolean>{
    const member=await this.server('members/'+uid);
    if(member!==true)return false;
    const a=await this.server('admissions/'+uid) as Admission|null;
    if(a?.status!=='accepted'||!isPlayerId(a.playerId))return false;
    return await this.server('players/'+a.playerId)===uid;
  }
  private async plan(e:Entry):Promise<Pending>{
    const allowed=await this.authorized(e.uid),input=e.input as {epoch?:unknown}|null;
    const epoch=token(input?.epoch)?input.epoch:this.state.epoch;
    let reason:Receipt['reason']='invalid',next=this.state,playerId:string|undefined;
    if(!allowed)reason='revoked';
    else if(!isCommand(e.input)||e.input.id!==e.id)reason='invalid';
    else if(e.input.epoch!==this.state.epoch)reason='stale';
    else{
      if(this.persistence){const a=await this.server('admissions/'+e.uid) as Admission|null;if(a?.status==='accepted')playerId=a.playerId;}
      const result=apply(this.state,e.uid,e.input);
      if(result.result==='duplicate')throw Error('Accepted ID missing terminal receipt');
      if(result.result==='accepted'&&(!this.persistence||!!playerId&&!this.stableAccepted.has(playerId+':'+e.id)&&this.persistence.allow(result.state))){reason='ok';next=result.state;}
    }
    const receipt:Receipt={id:e.id,epoch,status:reason==='ok'?'accepted':'rejected',reason,counter:next.counter,notice:reason==='ok'?'PING accettato: '+e.id:'PING rifiutato: '+reason};
    const patch:Record<string,unknown>={[this.path(e)]:receipt};
    if(reason==='ok'){patch.public=project(next);patch['private/'+e.uid]={notice:receipt.notice};}
    return {entry:e,next,receipt,patch,playerId};
  }
  private async finish(p:Pending){
    this.ensure();if(p.receipt.status==='accepted'&&this.persistence){await this.persistence.accepted(p.entry.uid,p.entry.input,p.next);this.ensure();if(p.playerId)this.stableAccepted.add(p.playerId+':'+p.entry.id);}
    this.state=p.next;this.resolved.set(this.key(p.entry),p.receipt);this.pending=undefined;this.sent.length=0;this.queue.shift();this.notify(this.blocked?'uncertain':'processing');
  }
  private async reconcile(entry:Entry):Promise<boolean>{
    const r=await this.server(this.path(entry));
    if(r===null)return false;
    const winner=this.sent.find(p=>sameReceipt(r,p.receipt));
    if(!winner)throw Error('Unexpected terminal receipt; stop');
    const remote=await this.server('public') as {epoch?:unknown;counter?:unknown}|null;
    if(remote?.epoch!==winner.next.epoch||remote.counter!==winner.next.counter)throw Error('Projection mismatch; stop');
    if(winner.receipt.status==='accepted'){
      const privateData=await this.server('private/'+entry.uid) as {notice?:unknown}|null;
      if(privateData?.notice!==winner.receipt.notice)throw Error('Private projection mismatch; stop');
    }
    await this.finish(winner);return true;
  }
  private async publish(p:Pending){
    this.ensure();
    if(this.paused||this.blocked||this.listenerFailed)throw Error('Publication gate closed');
    if(this.persistence){await this.persistence.beforePublish();this.ensure();if(this.paused||this.blocked||this.listenerFailed)throw Error('Publication gate closed');}
    if(this.fence)p.patch.fence={generation:this.fence,uid:p.entry.uid,id:p.entry.id};
    if(!this.sent.some(x=>sameReceipt(x.receipt,p.receipt)))this.sent.push(p);
    await bounded(this.t.update(this.root,p.patch),this.timeout,this.abort.signal);
    this.ensure();await this.finish(p);
  }
  private async run(){
    try{
      while(this.current()&&!this.blocked&&!this.paused&&this.queue.length){
        this.notify('processing');
        if(!this.pending){
          const e=this.queue[0];if(!e)break;
          const prior=await this.server(this.path(e));
          if(prior!==null)throw Error('Unexpected existing receipt; recovery not implemented');
          this.pending=await this.plan(e);
        }else if(await this.reconcile(this.pending.entry))continue;
        let p=this.pending;this.ensure();
        if(this.paused||this.blocked){if(!this.sent.length)this.pending=undefined;break;}
        try{await this.publish(p);}
        catch(error){
          this.ensure();
          if(this.sent.length&&await this.reconcile(p.entry))continue;
          if(this.paused||this.listenerFailed){if(!this.sent.length)this.pending=undefined;this.blocked=this.sent.length>0||this.listenerFailed;if(this.blocked)this.notify('uncertain');break;}
          if(p.receipt.status==='accepted'&&!await this.authorized(p.entry.uid)){
            // Revocation cannot erase an accepted receipt committed just before it.
            // Recheck AFTER the membership evidence; retain all transmitted candidates.
            if(await this.reconcile(p.entry))continue;
            const revoked=await this.plan(p.entry);
            if(await this.reconcile(p.entry))continue;
            this.pending=revoked;p=revoked;
            try{await this.publish(p);continue;}
            catch{this.ensure();if(await this.reconcile(p.entry))continue;}
          }
          this.blocked=true;this.notify('uncertain');
        }
      }
    }catch{if(this.current()){this.blocked=true;this.notify('uncertain');}}
    if(this.current()&&!this.blocked)this.notify('ready');
  }
}
