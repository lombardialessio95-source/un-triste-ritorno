import {initial,apply,project} from '../core/engine.js';
import {isCommand,token,type State} from '../core/schema.js';
import {roomRoot,isPlayerId,denied,type Admission,type Transport} from './rooms.js';
import {bounded,isReceipt,sameReceipt,type Receipt} from './receipts.js';
type Entry={uid:string;id:string;input:unknown};
type Pending={entry:Entry;next:State;receipt:Receipt;patch:Record<string,unknown>};
export type SyncStatus='ready'|'processing'|'uncertain'|'stopped';
// One owner instance per freshly created room. No recovery of existing rooms in F0-C.
export class RoomSequencer{
  private readonly root:string;
  private state:State;
  private readonly seen=new Set<string>();
  private readonly resolved=new Map<string,Receipt>();
  private readonly queue:Entry[]=[];
  private pending:Pending|undefined;
  private working:Promise<void>|undefined;
  private live=true;
  private blocked=false;
  private listenerFailed=false;
  private stopListener:(()=>void)|undefined;
  private status:SyncStatus='ready';
  constructor(private readonly t:Transport,code:string,epoch:string,private readonly changed:(s:State,status:SyncStatus)=>void=()=>{},private readonly active:()=>boolean=()=>true,private readonly timeout=5000){
    this.root=roomRoot(code);this.state=initial(epoch);
  }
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
    this.stopListener=this.t.subscribe(this.root+'/commands',v=>{if(this.current())this.ingest(v);},()=>{if(this.current()){this.listenerFailed=true;this.blocked=true;this.notify('uncertain');}});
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
  close(){if(!this.live)return;this.live=false;this.stopListener?.();this.stopListener=undefined;this.status='stopped';}
  private drain():Promise<void>{
    if(this.working)return this.working;
    if(!this.current()||this.blocked)return Promise.resolve();
    this.working=this.run().finally(()=>{this.working=undefined;if(this.current()&&!this.blocked&&(this.queue.length||this.pending))void this.drain();});
    return this.working;
  }
  private async server(path:string){this.ensure();const v=await this.t.readServer(this.root+'/'+path);this.ensure();return v;}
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
    let reason:Receipt['reason']='invalid',next=this.state;
    if(!allowed)reason='revoked';
    else if(!isCommand(e.input)||e.input.id!==e.id)reason='invalid';
    else if(e.input.epoch!==this.state.epoch)reason='stale';
    else{
      const result=apply(this.state,e.uid,e.input);
      if(result.result==='duplicate')throw Error('Accepted ID missing terminal receipt');
      if(result.result==='accepted'){reason='ok';next=result.state;}
    }
    const receipt:Receipt={id:e.id,epoch,status:reason==='ok'?'accepted':'rejected',reason,counter:next.counter,notice:reason==='ok'?'PING accettato: '+e.id:'PING rifiutato: '+reason};
    const patch:Record<string,unknown>={[this.path(e)]:receipt};
    if(reason==='ok'){patch.public=project(next);patch['private/'+e.uid]={notice:receipt.notice};}
    return {entry:e,next,receipt,patch};
  }
  private finish(p:Pending){
    this.ensure();this.state=p.next;this.resolved.set(this.key(p.entry),p.receipt);this.pending=undefined;this.queue.shift();this.notify(this.blocked?'uncertain':'processing');
  }
  private async reconcile(p:Pending):Promise<boolean>{
    const r=await this.server(this.path(p.entry));
    if(r===null)return false;
    if(!sameReceipt(r,p.receipt))throw Error('Unexpected terminal receipt; stop');
    const remote=await this.server('public') as {epoch?:unknown;counter?:unknown}|null;
    if(remote?.epoch!==p.next.epoch||remote.counter!==p.next.counter)throw Error('Projection mismatch; stop');
    this.finish(p);return true;
  }
  private async run(){
    try{
      while(this.current()&&!this.blocked&&this.queue.length){
        this.notify('processing');
        if(!this.pending){
          const e=this.queue[0];if(!e)break;
          const prior=await this.server(this.path(e));
          // Existing receipt on a new owner instance is not permission to reconstruct state.
          if(prior!==null)throw Error('Unexpected existing receipt; recovery not implemented');
          this.pending=await this.plan(e);
        }else if(await this.reconcile(this.pending))continue;
        let p=this.pending;this.ensure();
        try{await bounded(this.t.update(this.root,p.patch),this.timeout);this.ensure();this.finish(p);}
        catch(error){
          this.ensure();
          if(await this.reconcile(p))continue;
          // Membership revocation is irreversible within this room. The accepted patch
          // can no longer commit; an absent receipt allows a terminal revoked rejection.
          if(denied(error)&&p.receipt.status==='accepted'&&!await this.authorized(p.entry.uid)){
            this.pending=await this.plan(p.entry);p=this.pending;this.ensure();
            try{await bounded(this.t.update(this.root,p.patch),this.timeout);this.ensure();this.finish(p);continue;}
            catch{this.ensure();if(await this.reconcile(p))continue;}
          }
          this.blocked=true;this.notify('uncertain');
        }
      }
    }catch{if(this.current()){this.blocked=true;this.notify('uncertain');}}
    if(this.current()&&!this.blocked)this.notify('ready');
  }
}
