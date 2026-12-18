import {token,isCommand,type Command,type State} from '../core/schema.js';
import {parseDurable,campaignLabel,InvalidCheckpoint,openPing,proposePing,successor,total,lineage,type Durable,type LivePing} from './persistent.js';

// Local E-B/C archive. No game UI, RTDB, import/export, replay or automatic save.
export const LOCAL_DB='utr-f0-e-a-local-v1';
const STORE='authority';
export type SaveKind='end-turn'|'administrative';
export type SaveBoundary=Readonly<{kind:SaveKind;epoch:string;checkpointId:string;expectedParent:string;expectedGeneration:number;proceduresComplete:true;effectsResolved:true;domain?:Durable['domain']}>;
type Copies={schema:1;previous:string|null;kind:SaveKind|null;previousKind:SaveKind|null;boundaryEpoch:string|null;previousBoundaryEpoch:string|null;detached?:true};
type Meta={campaignId:string;incarnation:string;owner:string;fence:number;epoch:string;proof:string|null;archive?:Copies};
type Ticket=Readonly<Omit<Meta,'proof'|'archive'>>;
export type PingPlan=Readonly<{sender:string;command:Command}>;
type Pending={plan:PingPlan;base:LivePing;next:LivePing};
type SavePending={request:SaveBoundary;base:LivePing;parent:Durable;candidate:Durable;next:Meta};
export type FallbackChoice=Readonly<{checkpointId:string;digest:string}>;
export type ImportChoice=Readonly<{digest:string;replace:boolean}>;
export type ArchiveStatus='single'|'healthy'|'degraded'|'fallback';
export class FallbackRequired extends Error {
  readonly choice:FallbackChoice;
  constructor(readonly previous:Durable){super('Latest checkpoint invalid; explicit previous-copy confirmation required');this.choice=Object.freeze({checkpointId:previous.checkpointId,digest:previous.digest});}
}
export class RetrySave extends Error {
  constructor(readonly cause:unknown){super('Save not committed; retry the same immutable boundary');}
}
const invalid=()=>Error('Local authority unavailable, stale or uncertain');
const kind=(v:unknown):v is SaveKind=>v==='end-turn'||v==='administrative';
function copies(m:Meta):Copies{
  return m.archive??{schema:1,previous:null,kind:null,previousKind:null,boundaryEpoch:null,previousBoundaryEpoch:null};
}
function meta(x:unknown):Meta{
  if(!x||typeof x!=='object')throw invalid();
  const m=x as Meta,keys=Object.keys(m);
  if(keys.length!==(Object.hasOwn(m,'archive')?7:6)||keys.some(k=>!['campaignId','incarnation','owner','fence','epoch','proof','archive'].includes(k))||
     !token(m.campaignId)||!token(m.incarnation)||!token(m.owner)||!token(m.epoch)||
     !Number.isSafeInteger(m.fence)||m.fence<1||(m.proof!==null&&typeof m.proof!=='string'))throw invalid();
  if(Object.hasOwn(m,'archive')){
    const a=m.archive;
    if(!a||typeof a!=='object'||Object.keys(a).length!==(Object.hasOwn(a,'detached')?7:6)||Object.hasOwn(a,'detached')&&a.detached!==true||a.schema!==1||
       (a.previous!==null&&typeof a.previous!=='string')||(a.kind!==null&&!kind(a.kind))||
       (a.previousKind!==null&&!kind(a.previousKind))||
       (a.boundaryEpoch!==null&&!token(a.boundaryEpoch))||(a.previousBoundaryEpoch!==null&&!token(a.previousBoundaryEpoch))||
       ((a.kind===null)!==(a.boundaryEpoch===null))||((a.previousKind===null)!==(a.previousBoundaryEpoch===null)))throw invalid();
  }
  return m;
}
function same(a:Meta,b:Meta):boolean{
  const x=copies(a),y=copies(b);
  return a.campaignId===b.campaignId&&a.incarnation===b.incarnation&&a.owner===b.owner&&a.fence===b.fence&&a.epoch===b.epoch&&a.proof===b.proof&&
    Object.hasOwn(a,'archive')===Object.hasOwn(b,'archive')&&x.schema===y.schema&&x.previous===y.previous&&x.kind===y.kind&&x.previousKind===y.previousKind&&x.boundaryEpoch===y.boundaryEpoch&&x.previousBoundaryEpoch===y.previousBoundaryEpoch&&x.detached===y.detached;
}
function requestValid(r:SaveBoundary):boolean{
  return !!r&&kind(r.kind)&&token(r.epoch)&&token(r.checkpointId)&&token(r.expectedParent)&&Number.isSafeInteger(r.expectedGeneration)&&r.expectedGeneration>=0&&
    r.proceduresComplete===true&&r.effectsResolved===true&&r.checkpointId!==r.expectedParent;
}
function sameRequest(a:SaveBoundary,b:SaveBoundary):boolean{
  return a.kind===b.kind&&a.epoch===b.epoch&&a.checkpointId===b.checkpointId&&a.expectedParent===b.expectedParent&&a.expectedGeneration===b.expectedGeneration&&
    a.proceduresComplete===b.proceduresComplete&&a.effectsResolved===b.effectsResolved&&JSON.stringify(a.domain)===JSON.stringify(b.domain);
}
// A future schema is not corruption: do not roll back or overwrite it.
// Operational errors (e.g. Web Crypto failure) also do not justify fallback.
async function readCopy(json:string|null,campaign:string):Promise<Durable|undefined>{
  if(json===null)return undefined;
  let raw:unknown;
  try{raw=JSON.parse(json);}catch{return undefined;}
  if(raw&&typeof raw==='object'&&Object.hasOwn(raw,'schema')&&typeof (raw as {schema:unknown}).schema==='number'&&
      (raw as {schema:number}).schema>4)throw Error('Future checkpoint schema; archive untouched');
  try{
    const cp=await parseDurable(json);
    if(cp.campaignId!==campaign)throw Error('Checkpoint campaign mismatch');
    return cp;
  }catch(e){if(e instanceof InvalidCheckpoint)return undefined;throw e;}
}
async function inspect(m:Meta,campaign:string,choice?:FallbackChoice):Promise<{checkpoint:Durable;proof:string;archive:Copies;status:ArchiveStatus}>{
  const a=copies(m),latest=await readCopy(m.proof,campaign),previous=await readCopy(a.previous,campaign);
  if(latest&&previous&&!a.detached&&!lineage(previous,latest))throw Error('Conflicting valid checkpoint lineage; archive untouched');
  if(latest){
    if(choice)throw Error('Fallback choice no longer applicable');
    return {checkpoint:latest,proof:m.proof!,archive:a,status:previous?'healthy':a.previous!==null||latest.generation>0?'degraded':'single'};
  }
  if(!previous)throw Error('No valid checkpoint; archive untouched');
  if(!choice)throw new FallbackRequired(previous);
  if(choice.checkpointId!==previous.checkpointId||choice.digest!==previous.digest)throw Error('Fallback choice changed; archive untouched');
  // Only after explicit confirmation: retain the valid copy, discard the invalid one.
  return {checkpoint:previous,proof:a.previous!,archive:{schema:1,previous:null,kind:a.previousKind,previousKind:null,boundaryEpoch:a.previousBoundaryEpoch,previousBoundaryEpoch:null},status:'fallback'};
}
export type SaveSpace = 'ordinary'|'demo';
function openDB(space:SaveSpace):Promise<IDBDatabase>{
  return new Promise((ok,fail)=>{
    const r=indexedDB.open(space==='demo'?'utr-post12b-demo-campaigns':LOCAL_DB,1);let abandoned=false;
    r.onupgradeneeded=()=>{if(abandoned){r.transaction?.abort();return;}r.result.createObjectStore(STORE,{keyPath:'campaignId'});};
    r.onblocked=()=>{abandoned=true;fail(invalid());};
    r.onerror=()=>fail(r.error??invalid());
    r.onsuccess=()=>{if(abandoned)r.result.close();else ok(r.result);};
  });
}
// The entire cursor (current/previous), expected photo and fence share one IDB record,
// readwrite transaction and completion event. No async work inside the protected callback.
function transact<T>(db:IDBDatabase,campaign:string,track:Set<IDBTransaction>,fn:(old:unknown,store:IDBObjectStore)=>T):Promise<T>{
  return new Promise((ok,fail)=>{
    const tx=db.transaction(STORE,'readwrite',{durability:'strict'});track.add(tx);
    const store=tx.objectStore(STORE),get=store.get(campaign);let value:T,err:unknown;
    tx.oncomplete=()=>{track.delete(tx);ok(value);};
    tx.onabort=()=>{track.delete(tx);fail(err??tx.error??invalid());};
    get.onsuccess=()=>{try{value=fn(get.result,store);}catch(e){err=e;tx.abort();}};
  });
}
export type SavedCampaign=Readonly<{id:string;name?:string;createdAt?:number;turn?:number;older:boolean}>;
const catalogRecords=new WeakMap<SavedCampaign,{space:SaveSpace;record:Meta;proof:string}>();
/** Delete only the exact catalog snapshot approved by the caller, under the authority lock. */
export async function deleteSavedCampaign(row:SavedCampaign,space:SaveSpace):Promise<void>{
  const expected=catalogRecords.get(row);
  if(!expected||expected.space!==space||!navigator.locks?.request)throw invalid();
  await navigator.locks.request('utr:local-authority:'+row.id,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)throw invalid();
    const db=await openDB(space);
    try{await transact(db,row.id,new Set<IDBTransaction>(),(current,store)=>{
      if(!same(meta(current),expected.record))throw invalid();
      store.delete(row.id);
    });}finally{db.close();}
  });
  catalogRecords.delete(row);
}
export function downloadCatalogBackup(row:SavedCampaign,space:SaveSpace):void{
  const current=catalogRecords.get(row);
  if(!current||current.space!==space||space!=='ordinary')throw invalid();
  const url=URL.createObjectURL(new Blob([current.proof],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='utr-backup-'+row.id+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** Read-only local catalog. No lock, epoch, repair, or secret leaves this reader. */
export async function savedCampaigns(version:string,space:SaveSpace='ordinary'):Promise<SavedCampaign[]>{
  const db=await openDB(space);
  try{
    const rows=await new Promise<unknown[]>((ok,fail)=>{
      const tx=db.transaction(STORE,'readonly'),r=tx.objectStore(STORE).getAll();
      tx.oncomplete=()=>ok(r.result);tx.onabort=()=>fail(tx.error??invalid());
    });
    const out:SavedCampaign[]=[];
    for(const row of rows){
      if(!row||typeof row!=='object'||!token((row as Meta).campaignId))continue;
      const id=(row as Meta).campaignId;
      try{
        const m=meta(row);
        const latest=await readCopy(m.proof,id);
        const cp=latest??await readCopy(copies(m).previous,id);
        if(cp?.domain?.version!==version)continue;
        const snapshot=cp.domain.snapshot as {campaign?:{turn?:number}};
        const item=Object.freeze({id,...campaignLabel(cp),turn:Number.isSafeInteger(snapshot.campaign?.turn)?snapshot.campaign?.turn:undefined,older:!latest});
        catalogRecords.set(item,{space,record:m,proof:latest?m.proof!:copies(m).previous!});
        out.push(item);
      }catch{/* Invalid or newer saves remain untouched and can still be restored from a backup. */}
    }
    return out.sort((a,b)=>(b.createdAt??0)-(a.createdAt??0)||a.id.localeCompare(b.id));
  }finally{db.close();}
}
export async function hasSavedCampaign(id:string,space:SaveSpace='ordinary'):Promise<boolean>{
  if(!token(id))return false;
  const db=await openDB(space);
  try{return await new Promise<boolean>((ok,fail)=>{
    const tx=db.transaction(STORE,'readonly'),r=tx.objectStore(STORE).getKey(id);
    tx.oncomplete=()=>ok(r.result!==undefined);tx.onabort=()=>fail(tx.error??invalid());
  });}finally{db.close();}
}
export class LocalAuthority{
  private live=true;
  private busy=false;
  private pending:Pending|undefined;
  private savePending:SavePending|undefined;
  private readonly activeTx=new Set<IDBTransaction>();
  private readonly operations=new Set<Promise<unknown>>();
  private closing:Promise<void>|undefined;
  private record:Meta;
  private checkpoint:Durable;
  private state:LivePing;
  private status:ArchiveStatus;
  private constructor(private readonly db:IDBDatabase,record:Meta,checkpoint:Durable,state:LivePing,status:ArchiveStatus,private readonly unlock:()=>Promise<void>){
    this.record=record;this.checkpoint=checkpoint;this.state=state;this.status=status;
    db.onversionchange=()=>{void this.close();};db.onclose=()=>{void this.close();};
  }
  // A seed is an explicitly prepared initial/migration checkpoint from the trusted
  // coordinator after creation is complete. Never use it to replace an existing archive.
  static async open(campaign:string,seed?:Durable,fallback?:FallbackChoice,restore?:ImportChoice,space:SaveSpace='ordinary'):Promise<LocalAuthority>{
    if(!token(campaign)||!globalThis.isSecureContext||!navigator.locks?.request||!globalThis.indexedDB||!globalThis.crypto?.subtle||!crypto.randomUUID)throw invalid();
    const epoch=crypto.randomUUID();
    const verifiedSeed=seed?await parseDurable(JSON.stringify(seed)):undefined;
    const choice=fallback?Object.freeze({...fallback}):undefined;
    const importing=restore?Object.freeze({...restore}):undefined;
    if(verifiedSeed&&(verifiedSeed.campaignId!==campaign||!importing&&verifiedSeed.generation!==0||choice)||importing&&(!verifiedSeed||importing.digest!==verifiedSeed.digest||typeof importing.replace!=='boolean'))throw invalid();
    return new Promise((resolve,reject)=>{
      let release!:()=>void,opened=false,failure:unknown=invalid();
      const held=new Promise<void>(ok=>{release=ok;});
      const request:Promise<void>=navigator.locks.request('utr:local-authority:'+campaign,{mode:'exclusive',ifAvailable:true},async lock=>{
        if(!lock)return;
        let db:IDBDatabase|undefined,usable=true;const track=new Set<IDBTransaction>();
        const invalidate=()=>{usable=false;for(const tx of track){try{tx.abort();}catch{/* completed */}}db?.close();};
        try{
          db=await openDB(space);db.onversionchange=invalidate;db.onclose=invalidate;
          const old=await transact(db,campaign,track,x=>x===undefined?undefined:meta(x));
          if(!usable||old&&verifiedSeed&&!importing||!old&&(!verifiedSeed||choice)||old&&importing&&!importing.replace)throw invalid();
          const empty:Copies={schema:1,previous:null,kind:null,previousKind:null,boundaryEpoch:null,previousBoundaryEpoch:null};
          let selected:{checkpoint:Durable;proof:string;archive:Copies;status:ArchiveStatus};
          if(importing&&verifiedSeed){
            // Never destroy the last healthy local checkpoint. Explicit replacement is
            // not a normal successor; the prior valid copy is retained as a detached fallback.
            const c=old?copies(old):empty;
            const latest=old?await readCopy(old.proof,campaign):undefined;
            const previous=old?await readCopy(c.previous,campaign):undefined;
            if(latest&&previous&&!c.detached&&!lineage(previous,latest))throw Error('Conflicting archive; no replacement');
            const keep=latest??previous;
            if(keep?.digest===verifiedSeed.digest&&latest){
              selected={checkpoint:latest,proof:old!.proof!,archive:c,status:previous?'healthy':'degraded'};
            }else{
              const retained=keep&&keep.digest!==verifiedSeed.digest?JSON.stringify(keep):null;
              selected={checkpoint:verifiedSeed,proof:JSON.stringify(verifiedSeed),archive:{...empty,previous:retained,...(retained&&!lineage(keep!,verifiedSeed)?{detached:true as const}:{})},status:retained?'healthy':'degraded'};
            }
          }else selected=old?await inspect(old,campaign,choice):{checkpoint:verifiedSeed!,proof:JSON.stringify(verifiedSeed),archive:empty,status:'single'};
          const checkpoint=selected.checkpoint;
          if(!usable||checkpoint.campaignId!==campaign||old?.epoch===epoch)throw invalid();
          const state=await openPing(checkpoint,epoch);
          const fence=(old?.fence??0)+1;
          if(!Number.isSafeInteger(fence)||!usable)throw invalid();
          const record:Meta={campaignId:campaign,incarnation:old?.incarnation??crypto.randomUUID(),owner:crypto.randomUUID(),fence,epoch,proof:selected.proof,archive:selected.archive};
          await transact(db,campaign,track,(current,store)=>{
            if(!usable||(old?!same(meta(current),old):current!==undefined))throw invalid();
            store.put(record);
          });
          // Verify the committed photograph before adopting any RAM state.
          await transact(db,campaign,track,current=>{if(!usable||!same(meta(current),record))throw invalid();});
          if(!usable)throw invalid();
          const authority=new LocalAuthority(db,record,checkpoint,state,selected.status,()=>{release();return request;});
          opened=true;resolve(authority);await held;
        }catch(e){failure=e;invalidate();}
        finally{db?.close();}
      });
      // An unsuccessful open also waits for native release before returning the failure.
      void request.then(()=>{if(!opened)reject(failure);},reject);
    });
  }
  private ensure(){if(!this.live)throw invalid();}
  get active(){return this.live;}
  get ticket():Ticket{this.ensure();const {proof:_proof,archive:_archive,...t}=this.record;return Object.freeze(t);}
  get snapshot():LivePing{this.ensure();return this.state;}
  get consolidated():Durable{this.ensure();return this.checkpoint;}
  get archiveStatus():ArchiveStatus{this.ensure();return this.status;}
  get saveBlocked():boolean{return !this.live||this.busy||!!this.pending||!!this.savePending;}
  get pendingPlan():PingPlan|undefined{this.ensure();return this.pending?.plan;}
  get pendingCheckpoint():Durable|undefined{this.ensure();return this.savePending?.candidate;}
  plan(sender:string,input:unknown):{result:'planned'|'duplicate'|'rejected';plan?:PingPlan}{
    this.ensure();
    if(this.busy||this.savePending)throw invalid();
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
      catch(e){if(!(e instanceof RetrySave))void this.close();throw e;}
      finally{this.busy=false;}
    })();
    this.operations.add(p);
    void p.then(()=>this.operations.delete(p),()=>this.operations.delete(p));
    return p;
  }
  async assertCurrent():Promise<void>{
    this.ensure();while(this.busy){await Promise.allSettled([...this.operations]);this.ensure();}
    return this.operation(async()=>{await this.checked(()=>{});this.ensure();});
  }
  async exportConsolidated():Promise<string>{
    return this.operation(async()=>{await this.checked(()=>{});this.ensure();return JSON.stringify(this.checkpoint);});
  }
  // A room sequencer may adopt exactly one confirmed PING; no reconstruction from RTDB.
  async adoptConfirmed(sender:string,input:unknown,confirmed:State):Promise<void>{
    this.ensure();
    const equal=(x:State,y:State)=>x.epoch===y.epoch&&x.counter===y.counter&&x.accepted.length===y.accepted.length&&x.accepted.every((v,i)=>v===y.accepted[i]);
    if(equal(this.state.session,confirmed)){await this.assertCurrent();return;}
    const proposed=this.plan(sender,input);
    if(proposed.result!=='planned'||!proposed.plan||!this.pending||!equal(this.pending.next.session,confirmed)){void this.close();throw invalid();}
    await this.promote(proposed.plan);
  }
  async promote(plan:PingPlan):Promise<void>{
    this.ensure();
    const p=this.pending;
    if(this.savePending||!p||p.plan!==plan||p.base!==this.state)throw invalid();
    return this.operation(async()=>{
      await this.checked(()=>{});
      this.ensure();if(this.pending!==p||this.state!==p.base)throw invalid();
      this.state=p.next;this.pending=undefined;
    });
  }
  // Trusted local coordinator attests completed boundary procedures and resolved effects.
  // There is intentionally no manual/intermediate/pagehide save API.
  async saveBoundary(input:SaveBoundary):Promise<Durable>{
    this.ensure();
    if(!input)throw Error('Boundary not ready');
    const r:SaveBoundary=Object.freeze({kind:input.kind,epoch:input.epoch,checkpointId:input.checkpointId,expectedParent:input.expectedParent,expectedGeneration:input.expectedGeneration,proceduresComplete:input.proceduresComplete,effectsResolved:input.effectsResolved,...(input.domain?{domain:structuredClone(input.domain)}:{})});
    if(this.pending||this.busy||!requestValid(r))throw Error('Boundary not ready or intention unresolved');
    if(this.savePending&&!sameRequest(this.savePending.request,r))throw Error('Retry the pending boundary unchanged');
    const parent=this.checkpoint,a=copies(this.record);
    // Retry of the latest completed boundary is idempotent, even after reopening.
    if(!this.savePending&&parent.checkpointId===r.checkpointId&&parent.previousId===r.expectedParent&&
       parent.generation===r.expectedGeneration+1&&a.kind===r.kind&&a.boundaryEpoch===r.epoch&&JSON.stringify(parent.domain)===JSON.stringify(r.domain)){
      return this.operation(async()=>{await this.checked(()=>{});this.ensure();return this.checkpoint;});
    }
    if(r.epoch!==this.record.epoch||parent.checkpointId!==r.expectedParent||parent.generation!==r.expectedGeneration)throw Error('Stale boundary base');
    return this.operation(async()=>{
      let p=this.savePending;
      if(!p){
        const base=this.state,candidate=await successor(parent,total(base),r.checkpointId,r.domain);
        this.ensure();
        const previous=await readCopy(a.previous,this.record.campaignId);
        this.ensure();
        if(previous?.checkpointId===candidate.checkpointId)throw Error('Checkpoint ID reused');
        // Never overwrite the only healthy checkpoint: rotate it into previous atomically.
        const next:Meta={...this.record,proof:JSON.stringify(candidate),archive:{schema:1,previous:this.record.proof,kind:r.kind,previousKind:a.kind,boundaryEpoch:r.epoch,previousBoundaryEpoch:a.boundaryEpoch}};
        p={request:r,base,parent,candidate,next};this.savePending=p;
      }
      const plan=p,expected=this.record;
      let failed=false,problem:unknown;
      try{
        await this.checked(store=>{
          if(this.savePending!==plan||this.state!==plan.base||this.checkpoint!==plan.parent||!lineage(plan.parent,plan.candidate))throw invalid();
          store.put(plan.next);
        });
      }catch(e){failed=true;problem=e;}
      this.ensure();
      // Reconcile only by exact authoritative readback, never from an absent response.
      const observed=await transact(this.db,expected.campaignId,this.activeTx,old=>meta(old));
      this.ensure();
      if(same(observed,plan.next)){
        if(this.savePending!==plan||this.state!==plan.base||this.checkpoint!==plan.parent)throw invalid();
        this.record=plan.next;this.checkpoint=plan.candidate;this.savePending=undefined;this.status='healthy';
        return plan.candidate;
      }
      if(failed&&same(observed,expected))throw new RetrySave(problem);
      throw invalid();
    });
  }
  close():Promise<void>{
    if(this.closing)return this.closing;
    this.live=false;this.pending=undefined;this.savePending=undefined;
    for(const tx of this.activeTx){try{tx.abort();}catch{/* completed */}}
    this.db.close();
    this.closing=Promise.allSettled([...this.operations]).then(()=>this.unlock());
    return this.closing;
  }
}
