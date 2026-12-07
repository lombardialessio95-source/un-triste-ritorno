import {roomRoot,roomCode,denied,type Transport,type Admission} from './rooms.js';
import {bounded,readAuthoritative} from './receipts.js';
import {currentConnection,type PresenceMap,type PresenceRecord} from './presence.js';
import type {RoomSequencer} from './sequencer.js';
export type Phase='waiting'|'active'|'suspended'|'aligning'|'terminated';
export type SessionStatus={phase:Phase;epoch:string;generation:string;revision:string;previous:string;counter:number;count:number;ownerConnection:string};
export type ReadyAck={generation:string;epoch:string;counter:number;playerId:string;connection:string;notice:string};
const uuid=()=>crypto.randomUUID();
export function initialSession(epoch:string):SessionStatus{return {phase:'waiting',epoch,generation:uuid(),revision:uuid(),previous:'none',counter:0,count:0,ownerConnection:'none'};}
export async function createSessionRoom(t:Transport,epoch:string):Promise<string>{
 for(let i=0;i<8;i++){const code=roomCode();try{await t.write(roomRoot(code),{ownerUid:t.uid,public:{epoch,counter:0},session:initialSession(epoch)});return code;}catch(e){if(!denied(e))throw e;}}
 throw Error('Creazione stanza F0-D non riuscita');
}
export function readyRoster(uids:string[],members:Record<string,boolean>,admissions:Record<string,Admission>,players:Record<string,string>,presence:PresenceMap,acks:Record<string,ReadyAck>,session:SessionStatus):boolean{
 return uids.length>=3&&uids.length<=12&&new Set(uids).size===uids.length&&uids.every(uid=>{
  const a=admissions[uid],ack=acks[uid],connection=currentConnection(presence,uid);
  return members[uid]===true&&a?.status==='accepted'&&players[a.playerId]===uid&&!!connection&&ack?.connection===connection&&ack.generation===session.generation&&ack.epoch===session.epoch&&ack.counter===session.counter&&ack.playerId===a.playerId;
 });
}
// Demo timer measures active sampled time. A late callback never adds more than
// the interval that was scheduled; visibility/freeze explicitly closes the gate.
export class ActiveTimer{
 private left:number;private last:number|undefined;private run=0;
 constructor(duration=60000,private readonly now=()=>performance.now(),private readonly quantum=1000){this.left=duration;}
 get remaining(){return this.left;}
 get generation(){return this.run;}
 start(){if(this.last===undefined){this.last=this.now();this.run++;}}
 sample(generation=this.run){if(generation!==this.run)return this.left;if(this.last!==undefined){const t=this.now();this.left=Math.max(0,this.left-Math.max(0,Math.min(this.quantum,t-this.last)));this.last=t;}return this.left;}
 pause(){if(this.last!==undefined){this.sample();this.last=undefined;this.run++;}}
}
export class SessionCoordinator{
 private readonly root:string;private status:SessionStatus;
 private expected:string[]=[];private present:PresenceMap={};private members:Record<string,boolean>={};
 private connection:string|undefined;private signature='';private localVersion=0;
 private live=true;private running=false;private dirty=false;private needsFence=true;private starting=false;private ending=false;private terminalCandidate:SessionStatus|undefined;private terminalUncertain=false;private terminalResult:'none'|'pending'|'denied'|'uncertain'|'confirmed'='none';private work:Promise<void>|undefined;
 private offs:(()=>void)[]=[];private listenerGeneration=0;private listenerFault=false;private observed=new Set<string>();private readonly abort=new AbortController();
 readonly timer=new ActiveTimer();
 constructor(private readonly t:Transport,code:string,epoch:string,private readonly seq:RoomSequencer,private readonly changed:(phase:Phase,remaining:number,detail:string)=>void=()=>{},private readonly timeout=5000,private readonly rosterChanged:(members:Record<string,boolean>)=>void=()=>{}){
  this.root=roomRoot(code);this.status=initialSession(epoch);seq.pause();
 }
 get phase(){return this.status.phase;}
 get termination(){return this.terminalResult;}
 get roster(){return [...this.expected];}
 private read(path:string){return readAuthoritative(this.t,this.root+'/'+path,this.timeout,this.abort.signal);}
 private show(detail=''){if(this.live)this.changed(this.status.phase,this.timer.remaining,detail);}
 private setPhase(phase:Phase){this.status={...this.status,phase};this.show();}
 tick(generation=this.timer.generation){if(this.phase==='active'&&generation===this.timer.generation){this.timer.sample(generation);this.show();}}
 startListening(){
  if(!this.live||this.offs.length)throw Error('Session closed or already listening');
  this.attachListeners();
 }
 private attachListeners(){
  if(!this.live)return;
  this.listenerFault=false;this.observed.clear();const generation=++this.listenerGeneration;
  const valid=()=>this.live&&this.listenerGeneration===generation;
  for(const path of ['presence','members','acks']){
   if(!valid())break;
   const stop=this.t.subscribe(this.root+'/'+path,v=>{
    if(!valid()||this.listenerFault)return;this.observed.add(path);
    if(path==='presence'){this.present=(v??{}) as PresenceMap;this.observe();}
    else if(path==='members'){this.members=(v??{}) as Record<string,boolean>;this.rosterChanged(this.members);this.observe();}
    else this.kick();
   },e=>{if(valid()){this.listenerFault=true;this.invalidate(String(e));}});
   this.offs.push(stop);
  }
 }
 retry(){
  if(!this.live)return;
  if(this.listenerFault){this.listenerGeneration++;this.offs.splice(0).forEach(f=>f());this.attachListeners();}
  this.kick();
 }
 connectionError(e:unknown){this.invalidate(String(e));}
 localConnection(id:string|undefined){
  if(!this.live||id===this.connection)return;
  this.connection=id;this.observe();if(id&&this.listenerFault)this.retry();
 }
 private fingerprint(p=this.present,m=this.members){
  return JSON.stringify([this.connection,...this.expected.map(uid=>[uid,m[uid]===true,currentConnection(p,uid)??null])]);
 }
 private observe(){
  const signature=this.fingerprint();
  if(signature!==this.signature){this.signature=signature;this.localVersion++;
   if(this.phase==='active'||this.phase==='aligning')this.invalidate('Connessione o appartenenza cambiata');}
  this.kick();
 }
 private invalidate(detail:string){
  if(!this.live||this.phase==='terminated')return;
  this.seq.pause();this.timer.pause();this.localVersion++;this.needsFence=true;
  if(this.phase!=='waiting')this.setPhase('suspended');this.show(detail);this.kick();
 }
 syncUncertain(){if(this.phase==='active'||this.phase==='aligning')this.invalidate('Comando o listener incerto');}
 async begin(absent:ReadonlySet<string>=new Set()){
  if(!this.live||this.phase!=='waiting'||this.starting||!this.connection)throw Error('Avvio non disponibile');
  this.starting=true;
  try{
   const members=(await this.read('members')??{}) as Record<string,boolean>;
   const uids=Object.keys(members).filter(u=>members[u]===true&&!absent.has(u)).sort();
   if(uids.length<3||uids.length>12)throw Error('Servono da 3 a 12 partecipanti attesi');
   const expected=Object.fromEntries(uids.map((u,i)=>['s'+i,u]));
   if(!this.live)throw Error('Session closed');
   const existing=await this.read('expected');
   if(existing===null){try{await bounded(this.t.write(this.root+'/expected',expected),this.timeout,this.abort.signal);}catch(e){const remote=await this.read('expected');if(JSON.stringify(remote)!==JSON.stringify(expected))throw e;}}
   else if(JSON.stringify(existing)!==JSON.stringify(expected))throw Error('Roster già fissato');
   if(!this.live)throw Error('Session closed');
   this.expected=uids;this.members=members;this.rosterChanged(members);this.signature=this.fingerprint();this.setPhase('suspended');this.needsFence=true;this.kick();
  }finally{this.starting=false;}
 }
 private async publish(phase:Phase,generation:string,counter:number,version?:number):Promise<SessionStatus>{
  const remote=await this.read('session') as SessionStatus|null;
  if(!this.live||this.ending||!this.connection||!remote||remote.epoch!==this.status.epoch||remote.phase==='terminated')throw Error('Stato sessione non verificabile');
  if(version!==undefined&&version!==this.localVersion)throw Error('Transizione obsoleta');
  const candidate:SessionStatus={phase,generation,epoch:remote.epoch,revision:uuid(),previous:remote.revision,counter,count:this.expected.length,ownerConnection:this.connection};
  try{await bounded(this.t.write(this.root+'/session',candidate),this.timeout,this.abort.signal);}
  catch(e){const actual=await this.read('session') as SessionStatus|null;if(actual?.revision!==candidate.revision)throw e;}
  const actual=await this.read('session') as SessionStatus|null;
  if(!this.live||actual?.revision!==candidate.revision)throw Error('Transizione non confermata');
  return candidate;
 }
 kick(){
  if(!this.live||this.phase==='waiting'||this.phase==='terminated')return;
  this.dirty=true;if(this.running)return;
  this.running=true;this.work=this.loop();
 }
 private async loop(){
  try{while(this.live&&this.dirty){this.dirty=false;try{if(this.ending)await this.finishTermination();else await this.step();}catch(e){if(this.live){this.seq.pause();this.timer.pause();this.needsFence=true;this.setPhase('suspended');this.show(String(e));}}}}
  finally{this.running=false;}
 }
 private async step(){
  if(!this.connection||this.phase==='active'||this.phase==='terminated'||!this.expected.length)return;
  if(this.needsFence){
   const version=this.localVersion;
   const paused=await this.publish('suspended',uuid(),this.seq.snapshot.counter);
   if(!this.live)return;this.status=paused;
   // All D-room effects carry the old generation in their atomic fence path.
   // Confirmed suspended status with a new generation fences out any delayed old batch.
   if(!await this.seq.settlePaused(true))throw Error('Pubblicazione ancora incerta');
   if(version!==this.localVersion){this.needsFence=true;return;}
   this.needsFence=false;this.show();
  }
  if(this.listenerFault||this.observed.size!==3)return;
  const version=this.localVersion,connection=this.connection;
  const [presence,members,admissions,players,pub,tablet]=await Promise.all(['presence','members','admissions','players','public','tabletPresence'].map(p=>this.read(p)));
  if(!this.live||this.ending||version!==this.localVersion||!connection||connection!==this.connection)return;
  const p=(presence??{}) as PresenceMap,m=(members??{}) as Record<string,boolean>,a=(admissions??{}) as Record<string,Admission>,pl=(players??{}) as Record<string,string>;
  if(currentConnection({tablet:(tablet??{}) as PresenceRecord},'tablet')!==connection||!this.expected.every(uid=>m[uid]===true&&currentConnection(p,uid)))return;
  const projection=pub as {epoch?:string;counter?:number}|null;
  if(projection?.epoch!==this.seq.snapshot.epoch||projection.counter!==this.seq.snapshot.counter||this.seq.inFlight)throw Error('Stato non riconciliato');
  if(this.phase!=='aligning'){
   const aligning=await this.publish('aligning',uuid(),this.seq.snapshot.counter,version);
   if(!this.live||this.ending)return;
   if(version!==this.localVersion){this.needsFence=true;return;}
   this.status=aligning;this.show();this.dirty=true;return;
  }
  const acks=(await this.read('acks')??{}) as Record<string,ReadyAck>;
  if(!readyRoster(this.expected,m,a,pl,p,acks,this.status))return;
  for(const uid of this.expected){
   const data=await this.read('private/'+uid) as {notice?:string}|null;
   if((data?.notice??'')!==acks[uid]?.notice)return;
  }
  if(!this.live||this.ending||version!==this.localVersion||connection!==this.connection)return;
  const active=await this.publish('active',this.status.generation,this.seq.snapshot.counter,version);
  if(!this.live||this.ending)return;
  if(version!==this.localVersion||connection!==this.connection){this.needsFence=true;return;}
  this.status=active;this.seq.resume(active.generation);this.timer.start();this.show();
 }
 async terminate(){
  if(!this.live||this.phase==='terminated')return;
  if(this.phase==='waiting')throw Error('Sessione non avviata');
  this.ending=true;this.seq.pause();this.timer.pause();this.localVersion++;
  if(this.terminalResult==='none'||this.terminalResult==='denied')this.terminalResult='pending';
  this.setPhase('suspended');this.show('Terminazione in verifica');
  this.kick();await this.work;
 }
 private async finishTermination(){
  if(!this.live||!this.ending)return;
  this.seq.pause();this.timer.pause();
  try{
   if(!this.connection)throw Error('Tablet offline');
   let remote=await this.read('session') as SessionStatus|null;
   if(!this.live||!remote||remote.epoch!==this.status.epoch)throw Error('Stato terminale non verificabile');
   if(remote.phase!=='terminated'){
    if(this.terminalCandidate&&this.terminalCandidate.previous!==remote.revision){
     // CAS predecessor has changed: old candidate can no longer commit.
     this.terminalCandidate=undefined;this.terminalUncertain=false;
    }
    const candidate=this.terminalCandidate??{phase:'terminated',generation:uuid(),epoch:remote.epoch,revision:uuid(),previous:remote.revision,counter:this.seq.snapshot.counter,count:this.expected.length,ownerConnection:this.connection};
    this.terminalCandidate=candidate;
    if(!this.live||!this.connection)throw Error('Tablet offline');
    let error:unknown;const wasUncertain=this.terminalUncertain;
    this.terminalUncertain=true;
    try{await bounded(this.t.write(this.root+'/session',candidate),this.timeout,this.abort.signal);}
    catch(e){error=e;}
    remote=await this.read('session') as SessionStatus|null;
    if(!this.live||!remote||remote.epoch!==candidate.epoch)throw Error('Stato terminale non verificabile');
    if(remote.phase!=='terminated'){
     if(remote.revision!==candidate.previous||(!wasUncertain&&denied(error))){
      this.terminalUncertain=false;this.terminalResult='denied';this.show('Terminazione non avvenuta; ripetere esplicitamente');return;
     }
     throw Error('Pubblicazione terminale non confermata');
    }
   }
   this.terminalResult='confirmed';this.terminalUncertain=false;this.show('Terminazione confermata; riconciliazione');
   if(!await this.seq.settlePaused(true))throw Error('Pubblicazione ancora incerta');
   if(!this.live)return;
   this.status=remote;this.seq.close();this.listenerGeneration++;this.offs.splice(0).forEach(f=>f());this.dirty=false;this.show();
  }catch(e){if(this.live){if(this.terminalResult!=='confirmed')this.terminalResult='uncertain';this.setPhase('suspended');this.show((this.terminalResult==='confirmed'?'Terminazione confermata; riconciliazione incompleta: ':'Terminazione incerta: ')+String(e));}}
 }
 close(){if(!this.live)return;this.live=false;this.listenerGeneration++;this.seq.pause();this.timer.pause();this.abort.abort();this.offs.splice(0).forEach(f=>f());this.seq.close();}
}
