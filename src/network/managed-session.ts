import {RoomOpeningError,type OpeningStage} from './room-opening.js';
import {GameplayBridge,type GameplayPort,type VerifiedBinding,type Json} from './gameplay-port.js';
import {token} from '../core/schema.js';
import {total,type Durable} from '../saves/persistent.js';
import {LocalAuthority,RetrySave,type SaveKind,type SaveBoundary} from '../saves/local-authority.js';
import {verifyRecovery} from '../saves/recovery.js';
import {roomCode,roomRoot,isRoomCode,isPlayerId,decide,type Transport,type Admission} from './rooms.js';
import {initialSession,SessionCoordinator,readyRoster,type SessionStatus,type ReadyAck,type Phase} from './session.js';
import {RoomSequencer} from './sequencer.js';
import {ConnectionPresence,currentConnection,type PresenceMap,type PresenceRecord} from './presence.js';
import {bounded,readAuthoritative} from './receipts.js';

type Registry=Readonly<{ownerUid:string;room:string;epoch:string;revision:string;previous:string}>;
const registryEqual=(x:unknown,y:Registry)=>!!x&&typeof x==='object'&&Object.keys(x).length===5&&
 Object.entries(y).every(([k,v])=>(x as Record<string,unknown>)[k]===v);
function registry(x:unknown,uid:string):Registry{
 if(!x||typeof x!=='object')throw Error('Remote authority unavailable');
 const r=x as Registry;
 if(Object.keys(r).length!==5||r.ownerUid!==uid||!isRoomCode(r.room)||!token(r.epoch)||!token(r.revision)||!token(r.previous))throw Error('Remote authority unavailable');
 return r;
}
// A managed session always starts in a fresh room/epoch. The remote campaign
// pointer fences all old-room reads/writes atomically. No takeover of a different UID.
export class ManagedSession{
 private live=true;
 private busy=false;
 private gameplay:GameplayBridge|undefined;
 private expectedDomainPlayers:readonly string[]|undefined;
 private pendingSave:SaveBoundary|undefined;
 private readonly root:string;
 private readonly registryPath:string;
 private readonly abort=new AbortController();
 private stopRegistry:()=>void=()=>{};
 readonly sequencer:RoomSequencer;
 readonly session:SessionCoordinator;
 readonly presence:ConnectionPresence;
 private constructor(private readonly transport:Transport,readonly authority:LocalAuthority,private readonly remote:Registry,
  private readonly changed:(phase:Phase,remaining:number,detail:string)=>void,private readonly timeout:number){
  this.root=roomRoot(remote.room);this.registryPath='campaignSessions/'+authority.ticket.campaignId;
  this.sequencer=new RoomSequencer(transport,remote.room,remote.epoch,(_s,status)=>{if(status==='uncertain')this.session.syncUncertain();else if(status==='ready'&&this.active)this.changed(this.session.phase,this.session.timer.remaining,'');},()=>this.active,timeout,{
   beforePublish:()=>this.check(),
   allow:s=>this.active&&Number.isSafeInteger(authority.snapshot.anchor+s.counter),
   accepted:(uid,input,next)=>authority.adoptConfirmed(uid,input,next)
  });
  this.session=new SessionCoordinator(transport,remote.room,remote.epoch,this.sequencer,(phase,remaining,detail)=>{
   if(phase!=='active')this.gameplay?.suspend();
   if(this.active)this.changed(phase,remaining,detail);
  },timeout,()=>{},()=>this.check(),authority.consolidated.schema===4,authority.consolidated.schema===4&&authority.consolidated.generation>0);
  this.presence=new ConnectionPresence(transport,this.root,id=>this.session.localConnection(id),e=>this.session.connectionError(e),timeout,true);
 }
 // Host only: factory is injected by the final application, never by a phone.
 attachGameplay(factory:(snapshot:unknown,epoch:string)=>GameplayPort,version:string):GameplayBridge{
  this.ensure();const cp=this.authority.consolidated;
  if(this.gameplay||this.session.phase!=='waiting'||cp.schema!==4||!cp.domain||cp.domain.version!==version||!cp.players)throw Error('Domain unavailable');
  const bridge=new GameplayBridge(factory(structuredClone(cp.domain.snapshot),this.remote.epoch),this.remote.epoch,new Set(cp.players.map(p=>p.playerId)));
  this.gameplay=bridge;return bridge;
 }
 async verifiedGameplayBindings():Promise<readonly VerifiedBinding[]>{
  await this.check();
  const [session,players,members,admissions,presence,acks,tablet]=await Promise.all(['session','players','members','admissions','presence','acks','tabletPresence'].map(p=>this.read(this.root+'/'+p)));
  const s=session as SessionStatus|null;
  if(this.session.phase!=='active'||s?.phase!=='active'||s.epoch!==this.remote.epoch||!token(s.generation))throw Error('Session not aligned');
  const generation=s.generation;
  const p=(players??{}) as Record<string,string>,m=(members??{}) as Record<string,boolean>,a=(admissions??{}) as Record<string,Admission>;
  if(!readyRoster(this.session.roster,m,a,p,(presence??{}) as PresenceMap,(acks??{}) as Record<string,ReadyAck>,s,this.gameplay?1:3)||currentConnection({tablet:(tablet??{}) as PresenceRecord},'tablet')!==s.ownerConnection)throw Error('Presence not verified');
  const result=this.session.roster.map(uid=>{
   const admission=a[uid];
   if(!admission||admission.status!=='accepted'||m[uid]!==true||p[admission.playerId]!==uid)throw Error('Binding not confirmed');
   return {uid,playerId:admission.playerId,epoch:this.remote.epoch,generation};
  });
  await this.check();
  if(this.session.phase!=='active')throw Error('Session changed');
  return result;
 }
 async confirmGameplayAuthority(){await this.check();}
 get code(){return this.remote.room;}
 get active(){return this.live&&this.authority.active;}
 get cumulative(){return total(this.authority.snapshot);}
 get blocked(){return !this.active||this.busy||!!this.pendingSave;}
 private ensure(){if(!this.active)throw Error('Managed session closed');}
 private read(path:string){this.ensure();return readAuthoritative(this.transport,path,this.timeout,this.abort.signal);}
 private async check(){
  this.ensure();await this.authority.assertCurrent();this.ensure();
  const actual=await this.read(this.registryPath);this.ensure();
  if(!registryEqual(actual,this.remote)){void this.close();throw Error('Remote authority superseded');}
 }
 static async open(t:Transport,a:LocalAuthority,changed:(phase:Phase,remaining:number,detail:string)=>void=()=>{},timeout=5000):Promise<ManagedSession>{
  if(!a.active||!a.consolidated.players||a.snapshot.session.counter!==0||a.saveBlocked)throw new RoomOpeningError('local',Error('A fresh verified roster is required'));
  const ticket=a.ticket,path='campaignSessions/'+ticket.campaignId;
  let managed:ManagedSession|undefined,stage:OpeningStage='local';
  try{
   await a.assertCurrent();
   // F0-D presence close deliberately takes this SDK transport offline. Reopening
   // a new session on the same tablet must explicitly reconnect it.
   stage='registry';t.connection?.(true);
   const observed=await readAuthoritative(t,path,timeout);
   const prior=observed===null?undefined:registry(observed,t.uid);
   if(prior?.epoch===ticket.epoch)throw Error('Already opened epoch');
   const remote:Registry=Object.freeze({ownerUid:t.uid,room:roomCode(),epoch:ticket.epoch,revision:crypto.randomUUID(),previous:prior?.revision??'none'});
   // One CAS; never select a new intention after an uncertain write.
   let failure:unknown;
   try{await bounded(t.write(path,remote),timeout);}catch(e){failure=e;}
   if(!registryEqual(await readAuthoritative(t,path,timeout),remote))throw failure??Error('Remote authority not confirmed');
   stage='room';
   await a.assertCurrent();
   const initial=initialSession(ticket.epoch),root=roomRoot(remote.room);
   let roomFailure:unknown;
   try{await bounded(t.write(root,{ownerUid:t.uid,campaignId:ticket.campaignId,public:{epoch:ticket.epoch,counter:0},session:initial,...(a.consolidated.schema===4?{gameMode:true,...(a.consolidated.generation>0?{gameContinuation:true}:{})}:{})}),timeout);}catch(e){roomFailure=e;}
   const [owner,pub,session,mode,current]=await Promise.all(['ownerUid','public','session','gameMode'].map(p=>readAuthoritative(t,root+'/'+p,timeout)).concat(readAuthoritative(t,path,timeout))).catch(e=>{throw roomFailure??e;});
   if(owner!==t.uid||(a.consolidated.schema===4?mode!==true:mode!==null)||!pub||typeof pub!=='object'||(pub as {epoch?:string}).epoch!==ticket.epoch||(pub as {counter?:number}).counter!==0||
      !session||typeof session!=='object'||(session as {revision?:string}).revision!==initial.revision||!registryEqual(current,remote))throw roomFailure??Error('New room not confirmed');
   await a.assertCurrent();
   managed=new ManagedSession(t,a,remote,changed,timeout);
   const m=managed;
   m.stopRegistry=t.subscribe(path,value=>{if(m.active&&!registryEqual(value,remote))void m.close();},()=>{if(m.active)m.session.connectionError('Remote authority unavailable');});
   m.session.startListening();m.presence.start();m.sequencer.start();
   return m;
  }catch(e){if(managed)await managed.close();else await a.close();throw new RoomOpeningError(stage,e);}
 }
 // Existing requests are ordinary room requests, never credentials. A recovery
 // code is entered through the private tablet workflow and is not sent to RTDB.
 async recover(uid:string,playerId:string,code:string):Promise<Admission>{
  if(!await verifyRecovery(this.authority.consolidated,playerId,code))throw Error('Recovery not authorized');
  return this.confirmPhone(uid,playerId);
 }
 // Only the authoritative tablet calls this after a physical confirmation or matching a previously confirmed terminal.
 async confirmPhone(uid:string,playerId:string):Promise<Admission>{
  this.ensure();if(this.busy||this.pendingSave||!token(uid)||!isPlayerId(playerId))throw Error('Recovery unavailable');
  this.busy=true;let held=false,mutated=false;
  try{
   if(!this.authority.consolidated.players?.some(p=>p.playerId===playerId))throw Error('Unknown seat');
   await this.check();
   const [binding,admission,member,request]=await Promise.all(['players/'+playerId,'admissions/'+uid,'members/'+uid,'requests/'+uid].map(p=>this.read(this.root+'/'+p)));
   if(binding===uid&&member===true&&(admission as {playerId?:string;status?:string}|null)?.playerId===playerId&&(admission as {status?:string}|null)?.status==='accepted')return {status:'accepted',playerId};
   if(admission!==null||member!==null||request===null||((request as {seat?:string}).seat!==undefined&&(request as {seat?:string}).seat!==playerId))throw Error('Terminal already assigned or request missing');
   if(binding===null){
    // An absent survivor may have skipped binding while restoring this epoch.
    // Registration by personal code does not grant a place in the active barrier.
    if(this.session.phase!=='waiting'&&(!this.gameplay||this.gameplay.expectedPlayers().includes(playerId)||this.session.phase==='terminated'))
      throw Error('New seat admission unavailable after start');
    mutated=true;const result=await decide(this.transport,this.code,uid,true,()=>playerId);
    if(result.status!=='accepted'||result.playerId!==playerId)throw Error('Unexpected seat');
   }else{
    if(!token(binding)||await this.read(this.root+'/members/'+binding)!==true)throw Error('Old binding unavailable');
    if(this.session.phase!=='waiting'){held=true;await this.session.holdForBoundary();}
    await this.check();
    const expected=this.session.roster,slot=expected.indexOf(binding);
    if(held&&slot<0&&!this.gameplay)throw Error('Old seat not expected');
    const patch:Record<string,unknown>={['members/'+binding]:null,['members/'+uid]:true,['admissions/'+uid]:{status:'accepted',playerId},['players/'+playerId]:uid};
    if(held&&slot>=0)patch['expected/s'+slot]=uid;
    mutated=true;
    try{await bounded(this.transport.update(this.root,patch),this.timeout,this.abort.signal);}catch{/* exact readback */}
    const oldMember=await this.read(this.root+'/members/'+binding);
    if(oldMember!==null)throw Error('Old binding not revoked');
    if(held&&slot>=0&&await this.read(this.root+'/expected/s'+slot)!==uid)throw Error('Expected seat not transferred');
   }
   const [newBinding,newAdmission,newMember]=await Promise.all(['players/'+playerId,'admissions/'+uid,'members/'+uid].map(p=>this.read(this.root+'/'+p)));
   if(newBinding!==uid||newMember!==true||(newAdmission as {playerId?:string;status?:string}|null)?.playerId!==playerId||(newAdmission as {status?:string}|null)?.status!=='accepted')throw Error('Binding not confirmed');
   await this.check();
   if(held){if(this.session.roster.includes(binding as string))this.session.replaceExpected(binding as string,uid);this.session.releaseBoundary();}
   return {status:'accepted',playerId};
  }catch(e){if(mutated||held)void this.close();throw e;}
  finally{this.busy=false;}
 }
 private async rosterBindings(ids:readonly string[]):Promise<string[]>{
  const [players,members,admissions]=await Promise.all(['players','members','admissions'].map(p=>this.read(this.root+'/'+p)));
  const p=(players??{}) as Record<string,string>,m=(members??{}) as Record<string,boolean>,a=(admissions??{}) as Record<string,Admission>;
  const uids=ids.map(id=>{
   const uid=p[id],ad=uid?a[uid]:undefined;
   if(!token(uid)||m[uid]!==true||ad?.status!=='accepted'||ad.playerId!==id)throw Error('Associa prima il terminale di ogni giocatore atteso');
   return uid;
  });
  if(new Set(uids).size!==uids.length)throw Error('Binding duplicato');
  return uids.sort();
 }
 // A player returning from declared absence must already have their own
 // verified terminal. Admission alone never returns a seat to active play.
 get canPrepareRestoredAbsences(){return this.active&&!!this.gameplay&&this.session.phase==='waiting'&&this.authority.consolidated.generation>0;}
 async prepareRestoredAbsences(action:Json){
  if(!this.canPrepareRestoredAbsences||this.blocked)throw Error('Ripresa non in preparazione');
  this.busy=true;
  try{
   await this.check();
   await this.verifyGameplayReturnBindings(action);
   if(!this.canPrepareRestoredAbsences)throw Error('La sessione è già iniziata');
   return this.gameplay!.prepareRestoredAbsences(action);
  }finally{this.busy=false;}
 }
 async verifyGameplayReturnBindings(action:Json){
  if(!this.gameplay||!action||typeof action!=='object'||Array.isArray(action))return;
  const q=action as {kind?:unknown;change?:{kind?:unknown;absent?:unknown}};
  if(q.kind!=='administration'||q.change?.kind!=='temporaryControl'||!Array.isArray(q.change.absent))return;
  const v=this.gameplay.hostView() as {administration?:{players?:{id:string;absent:boolean}[]}|null};
  const absent=q.change.absent;
  const returning=v.administration?.players?.filter(p=>p.absent&&!absent.includes(p.id)).map(p=>p.id)??[];
  if(returning.length)await this.rosterBindings(returning);
 }
 async realignGameplayRoster():Promise<boolean>{
  if(!this.gameplay||!this.expectedDomainPlayers||!this.active||this.session.phase==='waiting'||this.session.phase==='terminated')return false;
  const expected=this.gameplay.expectedPlayers().slice().sort();
  // A finalized defeat with no survivors has no next playable round. Keep
  // the last display barrier for the terminal summary and checkpoint only.
  if(!expected.length){if((this.gameplay.tabletView() as {phase?:string}).phase==='terminal')return false;throw Error('Partita senza giocatori attesi');}
  if(expected.length===this.expectedDomainPlayers.length&&expected.every((id,i)=>id===this.expectedDomainPlayers?.[i]))return false;
  if(this.busy||this.pendingSave)throw Error('Aggiornamento roster non disponibile');
  this.busy=true;
  try{
   await this.session.holdForBoundary();
   await this.check();
   const uids=await this.rosterBindings(expected);
   await this.session.replaceGameplayRoster(uids);
   this.expectedDomainPlayers=expected;
   this.session.releaseBoundary();
   return true;
  }finally{this.busy=false;}
 }
 async begin(){
  this.ensure();if(this.blocked)throw Error('Session busy');this.busy=true;
  try{
   await this.check();
   const cp=this.authority.consolidated;
   if(cp.schema===4){
    if(!this.gameplay)throw Error('Domain unavailable');
    const expected=this.gameplay.expectedPlayers().slice().sort();
    if(expected.length<3&&expected.length!==this.gameplay.livePlayerCount())throw Error('Servono almeno tre presenti, salvo che siano presenti tutti i superstiti');
    const uids=await this.rosterBindings(expected);
    await this.session.begin(new Set(),uids);
    this.expectedDomainPlayers=expected;
   }else{
    const [players,members,admissions]=await Promise.all(['players','members','admissions'].map(p=>this.read(this.root+'/'+p)));
    const p=(players??{}) as Record<string,string>,m=(members??{}) as Record<string,boolean>,ad=(admissions??{}) as Record<string,Admission>;
    const active=Object.keys(m).filter(u=>m[u]===true);
    const ids=new Set(cp.players!.map(x=>x.playerId));
    if(active.length<3||active.length>12||active.some(u=>{const a=ad[u];return a?.status!=='accepted'||!ids.has(a.playerId)||p[a.playerId]!==u;}))throw Error('Roster not verified');
    await this.session.begin();
   }
  }finally{this.busy=false;}
 }
 // End-turn / approved administration only. The future game engine must call
 // this after its mandatory procedures, never on pagehide or ordinary PING.
 async checkpoint(kind:SaveKind,checkpointId:string,proceduresComplete:true):Promise<Durable>{
  this.ensure();if(this.busy||proceduresComplete!==true||(kind!=='end-turn'&&kind!=='administrative'))throw Error('Boundary unavailable');
  this.busy=true;
  try{
   if(this.pendingSave&&(this.pendingSave.kind!==kind||this.pendingSave.checkpointId!==checkpointId))throw new RetrySave('Retry same boundary');
   await this.session.holdForBoundary();
   await this.check();
   const current=this.authority.consolidated;
   const domain=current.schema===4?this.gameplay?.boundary():undefined;
   if(current.schema===4&&!domain)throw Error('Domain boundary unavailable');
   const r=this.pendingSave??Object.freeze({kind,epoch:this.authority.ticket.epoch,checkpointId,expectedParent:current.checkpointId,expectedGeneration:current.generation,proceduresComplete:true as const,effectsResolved:true as const,...(domain&&current.domain?{domain:{version:current.domain.version,snapshot:domain.snapshot}}:{})});
   this.pendingSave=r;
   if(this.authority.snapshot.session.counter!==this.sequencer.snapshot.counter)throw Error('Local/remote session mismatch');
   const cp=await this.authority.saveBoundary(r);
   await this.check();this.pendingSave=undefined;this.session.releaseBoundary();
   return cp;
  }catch(e){
   // A network failure after a local commit must not discard its receipt.
   // Keep the immutable boundary and retry it; LocalAuthority fences unknown storage.
   if(this.active)throw e instanceof RetrySave?e:new RetrySave(e);
   throw e;
  }
  finally{this.busy=false;}
 }
 availability(visible:boolean){if(this.active)this.presence.availability(visible);}
 async terminate(){this.ensure();if(this.blocked)throw Error('Boundary unresolved');await this.session.terminate();if(this.session.phase!=='terminated')throw Error('Termination unconfirmed');await this.close();}
 async close(){
  if(!this.live){await this.authority.close();return;}
  this.live=false;this.gameplay?.suspend();this.abort.abort();this.stopRegistry();this.session.close();this.presence.close();this.sequencer.close();await this.authority.close();
 }
}
