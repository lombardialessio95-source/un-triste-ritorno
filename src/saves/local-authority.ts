import {token,isCommand,type Command} from '../core/schema.js';
import {parseDurable,openPing,proposePing,successor,total,lineage,type Durable,type LivePing} from './persistent.js';

// E-A only: isolated metadata + ONE proof record. Not the two-copy archive E-B.
// No game UI, Firebase, recovery, autosave, or journal is connected to this module.
export const LOCAL_DB='utr-f0-e-a-local-v1';
const STORE='authority';
type Meta={campaignId:string;incarnation:string;owner:string;fence:number;epoch:string;proof:string};
type Ticket=Readonly<Omit<Meta,'proof'>>;
export type PingPlan=Readonly<{sender:string;command:Command}>;
type Pending={plan:PingPlan;base:LivePing;next:LivePing};
const invalid=()=>Error('Local authority unavailable, stale or uncertain');
function meta(x:unknown):Meta{
  if(!x||typeof x!=='object')throw invalid();
  const m=x as Meta;
  if(Object.keys(m).length!==6||!token(m.campaignId)||!token(m.incarnation)||!token(m.owner)||!token(m.epoch)||
     !Number.isSafeInteger(m.fence)||m.fence<1||typeof m.proof!=='string')throw invalid();
  return m;
}
function same(a:Meta,b:Meta):boolean{
  return a.campaignId===b.campaignId&&a.incarnation===b.incarnation&&a.owner===b.owner&&a.fence===b.fence&&a.epoch===b.epoch&&a.proof===b.proof;
}
function openDB():Promise<IDBDatabase>{
  return new Promise((ok,fail)=>{
    const r=indexedDB.open(LOCAL_DB,1);let abandoned=false;
    r.onupgradeneeded=()=>{if(abandoned){r.transaction?.abort();return;}r.result.createObjectStore(STORE,{keyPath:'campaignId'});};
    r.onblocked=()=>{abandoned=true;fail(invalid());};
    r.onerror=()=>fail(r.error??invalid());
    r.onsuccess=()=>{if(abandoned)r.result.close();else ok(r.result);};
  });
}
// No await in the protected callback: fence/CAS check and write share one transaction.
function transact<T>(db:IDBDatabase,campaign:string,track:Set<IDBTransaction>,fn:(old:unknown,store:IDBObjectStore)=>T):Promise<T>{
  return new Promise((ok,fail)=>{
    const tx=db.transaction(STORE,'readwrite',{durability:'strict'});track.add(tx);
    const store=tx.objectStore(STORE),get=store.get(campaign);let value:T,err:unknown;
    tx.oncomplete=()=>{track.delete(tx);ok(value);};
    tx.onabort=()=>{track.delete(tx);fail(err??tx.error??invalid());};
    get.onsuccess=()=>{try{value=fn(get.result,store);}catch(e){err=e;tx.abort();}};
  });
}
export class LocalAuthority{
  private live=true;
  private busy=false;
  private pending:Pending|undefined;
  private readonly activeTx=new Set<IDBTransaction>();
  private readonly operations=new Set<Promise<unknown>>();
  private closing:Promise<void>|undefined;
  private record:Meta;
  private checkpoint:Durable;
  private state:LivePing;
  private constructor(private readonly db:IDBDatabase,record:Meta,checkpoint:Durable,state:LivePing,private readonly unlock:()=>Promise<void>){
    this.record=record;this.checkpoint=checkpoint;this.state=state;
    db.onversionchange=()=>{void this.close();};db.onclose=()=>{void this.close();};
  }
  static async open(campaign:string,seed?:Durable):Promise<LocalAuthority>{
    if(!token(campaign)||!globalThis.isSecureContext||!navigator.locks?.request||!globalThis.indexedDB||!globalThis.crypto?.subtle||!crypto.randomUUID)throw invalid();
    const epoch=crypto.randomUUID();
    const verifiedSeed=seed?await parseDurable(JSON.stringify(seed)):undefined;
    if(verifiedSeed&&(verifiedSeed.campaignId!==campaign||verifiedSeed.generation!==0))throw invalid();
    return new Promise((resolve,reject)=>{
      let release!:()=>void;
      const held=new Promise<void>(ok=>{release=ok;});
      const request:Promise<void>=navigator.locks.request('utr:local-authority:'+campaign,{mode:'exclusive',ifAvailable:true},async lock=>{
        if(!lock){reject(invalid());return;}
        let db:IDBDatabase|undefined,usable=true;const track=new Set<IDBTransaction>();
        const invalidate=()=>{usable=false;for(const tx of track){try{tx.abort();}catch{/* already completed */}}db?.close();};
        try{
          db=await openDB();db.onversionchange=invalidate;db.onclose=invalidate;
          const old=await transact(db,campaign,track,x=>x===undefined?undefined:meta(x));
          if(!usable)throw invalid();
          if(old&&verifiedSeed||!old&&!verifiedSeed)throw invalid();
          const checkpoint=old?await parseDurable(old.proof):verifiedSeed!;
          if(!usable||checkpoint.campaignId!==campaign||old?.epoch===epoch)throw invalid();
          const state=await openPing(checkpoint,epoch);
          const fence=(old?.fence??0)+1;
          if(!Number.isSafeInteger(fence)||!usable)throw invalid();
          const record:Meta={campaignId:campaign,incarnation:old?.incarnation??crypto.randomUUID(),owner:crypto.randomUUID(),fence,epoch,proof:JSON.stringify(checkpoint)};
          await transact(db,campaign,track,(current,store)=>{
            if(!usable|| (old?!same(meta(current),old):current!==undefined))throw invalid();
            store.put(record);
          });
          if(!usable)throw invalid();
          const authority=new LocalAuthority(db,record,checkpoint,state,()=>{release();return request;});
          resolve(authority);await held;
        }catch(e){invalidate();reject(e);}
        finally{db?.close();}
      });
      void request.catch(reject);
    });
  }
  private ensure(){if(!this.live)throw invalid();}
  get active(){return this.live;}
  get ticket():Ticket{this.ensure();const {proof:_proof,...t}=this.record;return Object.freeze(t);}
  get snapshot():LivePing{this.ensure();return this.state;}
  get consolidated():Durable{this.ensure();return this.checkpoint;}
  get pendingPlan():PingPlan|undefined{this.ensure();return this.pending?.plan;}
  plan(sender:string,input:unknown):{result:'planned'|'duplicate'|'rejected';plan?:PingPlan}{
    this.ensure();
    if(this.busy)throw invalid();
    if(this.pending){
      const p=this.pending.plan;
      if(isCommand(input)&&sender===p.sender&&input.id===p.command.id&&input.epoch===p.command.epoch&&input.kind===p.command.kind)return {result:'planned',plan:p};
      throw Error('Previous local intention unresolved');
    }
    const next=proposePing(this.state,sender,input);
    if(next.result!=='accepted')return {result:next.result};
    if(!isCommand(input))throw invalid();
    const plan=Object.freeze({sender,command:Object.freeze({...input})});
    this.pending={plan,base:this.state,next:next.state};return {result:'planned',plan};
  }
  private checked<T>(fn:(store:IDBObjectStore)=>T):Promise<T>{
    this.ensure();const expected=this.record;
    return transact(this.db,expected.campaignId,this.activeTx,(old,store)=>{
      this.ensure();if(!same(meta(old),expected))throw invalid();return fn(store);
    });
  }
  private operation<T>(fn:()=>Promise<T>):Promise<T>{
    this.ensure();if(this.busy)throw invalid();this.busy=true;
    const p=(async()=>{
      try{return await fn();}
      catch(e){void this.close();throw e;}
      finally{this.busy=false;}
    })();
    this.operations.add(p);
    void p.then(()=>this.operations.delete(p),()=>this.operations.delete(p));
    return p;
  }
  async promote(plan:PingPlan):Promise<void>{
    this.ensure();
    const p=this.pending;
    if(!p||p.plan!==plan||p.base!==this.state)throw invalid();
    return this.operation(async()=>{
      // No journal: prove the active fence at the local promotion boundary.
      await this.checked(()=>{});
      this.ensure();if(this.pending!==p||this.state!==p.base)throw invalid();
      this.state=p.next;this.pending=undefined;
    });
  }
  async consolidateProof(checkpointId=crypto.randomUUID()):Promise<Durable>{
    this.ensure();if(this.pending)throw Error('Previous local intention unresolved');
    return this.operation(async()=>{
      const parent=this.checkpoint,base=this.state;
      const candidate=await successor(parent,total(base),checkpointId);
      this.ensure();
      const next={...this.record,proof:JSON.stringify(candidate)};
      await this.checked(store=>{
        if(this.state!==base||this.checkpoint!==parent||!lineage(parent,candidate))throw invalid();
        // THIS put and the persistent fence/expected checkpoint comparison are atomic.
        store.put(next);
      });
      this.ensure();this.record=next;this.checkpoint=candidate;
      // Same epoch: neither anchor nor accepted markers are reset.
      return candidate;
    });
  }
  close():Promise<void>{
    if(this.closing)return this.closing;
    this.live=false;this.pending=undefined;
    for(const tx of this.activeTx){try{tx.abort();}catch{/* already completed */}}
    this.db.close();
    // The native request resolves only when the Web Lock is actually released.
    this.closing=Promise.allSettled([...this.operations]).then(()=>this.unlock());
    return this.closing;
  }
}
