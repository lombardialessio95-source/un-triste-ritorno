import {roomRoot,denied,type Transport,type Admission} from './rooms.js';
import {bounded,readAuthoritative} from './receipts.js';
import {ConnectionPresence} from './presence.js';
import type {SessionStatus,ReadyAck} from './session.js';
export class PhoneReadiness{
 private readonly root:string;private readonly presence:ConnectionPresence;
 private session:SessionStatus|null=null;private desiredAvailable=true;private readonly obsoleteTabletIds=new Set<string>();private tabletLive=false;private tabletFault=false;private readinessFault=false;private faultGeneration:string|undefined;private outsideRosterGeneration:string|undefined;private tabletId:string|undefined;private tabletOff?:()=>void;private tabletGeneration=0;private ack:ReadyAck|undefined;private stop?:()=>void;
 private live=true;private serial=0;private sessionFault=false;private sessionGeneration=0;private busy=false;private dirty=false;
 private readonly abort=new AbortController();
 constructor(private readonly t:Transport,code:string,private readonly playerId:string,private readonly reconcile:(session:SessionStatus)=>Promise<boolean>,
 private readonly project:(pub:unknown,priv:unknown)=>void,private readonly changed:(s:SessionStatus|null,canSend:boolean,detail:string)=>void,private readonly timeout=5000,private readonly managedGameplay=false){
  this.root=roomRoot(code);this.presence=new ConnectionPresence(t,this.root,()=>{this.ack=undefined;this.serial++;this.show();this.kick();},e=>this.fault(e),timeout);
 }
 get generation(){return this.canSend?this.session?.generation:undefined;}
 get canSend(){return this.live&&!this.tabletFault&&!this.readinessFault&&!this.sessionFault&&this.session?.phase==='active'&&this.tabletLive&&!!this.presence.current&&this.ack?.connection===this.presence.current&&this.ack.generation===this.session.generation;}
 private show(detail=''){if(this.live)this.changed(this.session,!!this.canSend,detail);}
 private read(path:string){return readAuthoritative(this.t,this.root+'/'+path,this.timeout,this.abort.signal);}
 start(){this.attachSession();this.presence.start();}
 private attachSession(){
  this.sessionFault=false;const g=++this.sessionGeneration;
  this.stop=this.t.subscribe(this.root+'/session',v=>{
   const s=v as SessionStatus|null;
   if(!this.live||g!==this.sessionGeneration||this.sessionFault||s&&this.obsoleteTabletIds.has(s.ownerConnection))return;
   if(this.session?.generation!==s?.generation){this.ack=undefined;this.serial++;}
   this.session=s;if(!this.tabletFault)this.watchTablet(s?.ownerConnection);this.show();if(s?.phase==='terminated'){this.close();return;}this.kick();
  },e=>{if(this.live&&g===this.sessionGeneration){this.sessionFault=true;this.session=null;this.watchTablet(undefined);this.fault(e);}});
 }
 private fault(e:unknown){
  if(!this.live)return;this.faultGeneration=this.session?.generation??this.faultGeneration;this.readinessFault=true;this.ack=undefined;this.serial++;this.presence.availability(false);this.show(String(e));
 }
 private watchTablet(id:string|undefined){
  if(id===this.tabletId)return;
  this.tabletId=id;this.tabletLive=false;const g=++this.tabletGeneration;
  this.tabletOff?.();this.tabletOff=undefined;
  if(!id||id==='none')return;
  const off=this.t.subscribe(this.root+'/tabletPresence/links/'+id,v=>{
   if(this.live&&g===this.tabletGeneration&&!this.tabletFault){this.tabletLive=v==='live';this.show();this.kick();}
  },e=>{if(this.live&&g===this.tabletGeneration){this.tabletLive=false;this.tabletFault=true;this.tabletGeneration++;this.tabletOff?.();this.tabletOff=undefined;this.tabletId=undefined;this.fault(e);if(denied(e))void this.recoverRetiredMarker(id,this.tabletGeneration);}});
  if(this.live&&g===this.tabletGeneration)this.tabletOff=off;else off();
 }
 private async recoverRetiredMarker(id:string,generation:number){
  // The old tablet marker becomes unreadable when the ownerConnection rotates.
  // Fail closed first. Only an authoritative DIFFERENT marker permits automatic
  // reattachment; same marker, revoked membership or failed read stays offline.
  try{
   const actual=await this.read('session') as SessionStatus|null;
   if(!this.live||!this.desiredAvailable||!this.tabletFault||generation!==this.tabletGeneration||!actual||actual.ownerConnection===id||actual.epoch!==this.session?.epoch)return;
   this.obsoleteTabletIds.add(id);this.session=actual;
   if(actual.phase==='terminated'){this.show();this.close();return;}
   this.availability(true);
  }catch{/* explicit recovery only */}
 }
 availability(v:boolean){
  if(!this.live)return;this.desiredAvailable=v;
  if(v){this.readinessFault=false;if(this.sessionFault){this.sessionGeneration++;this.stop?.();this.attachSession();}if(this.tabletFault){this.tabletFault=false;this.watchTablet(this.session?.ownerConnection);}}
  this.presence.availability(v&&!this.readinessFault&&!this.tabletFault&&!this.sessionFault);this.kick();
 }
 kick(){if(!this.live)return;this.dirty=true;if(!this.busy){this.busy=true;void this.loop();}}
 private async loop(){
  try{while(this.live&&this.dirty){this.dirty=false;try{await this.step();}catch(e){if(!this.live)break;this.show(String(e));if(!this.dirty){this.fault(e);break;}}}}finally{this.busy=false;}
 }
 private async step(){
  const s=this.session,connection=this.presence.current,serial=this.serial;
  if(!s||s.phase!=='aligning'||!connection||(s.generation===this.faultGeneration||s.generation===this.outsideRosterGeneration)||!this.tabletLive||this.tabletFault||this.readinessFault||this.sessionFault||this.ack?.generation===s.generation)return;
  const sameBinding=()=>this.live&&this.tabletLive&&!this.tabletFault&&!this.readinessFault&&!this.sessionFault&&this.serial===serial&&this.session?.generation===s.generation&&this.presence.current===connection;
  const valid=()=>sameBinding()&&this.session?.phase==='aligning';
  if(!await this.reconcile(s)||!valid())return;
  const [pub,priv,member,admission]=await Promise.all(['public','private/'+this.t.uid,'members/'+this.t.uid,'admissions/'+this.t.uid].map(p=>this.read(p)));
  const p=pub as {epoch?:string;counter?:number}|null,a=admission as Admission|null;
  if(!valid()||p?.epoch!==s.epoch||p.counter!==s.counter||member!==true||a?.status!=='accepted'||a.playerId!==this.playerId)return;
  const ack:ReadyAck={epoch:s.epoch,generation:s.generation,counter:s.counter,connection,playerId:this.playerId,notice:(priv as {notice?:string}|null)?.notice??''};
  this.project(pub,priv);
  try{await bounded(this.t.write(this.root+'/acks/'+this.t.uid,ack),this.timeout,this.abort.signal);}
  catch(e){
   if(!sameBinding())return;
   try{
    const observed=await this.read('acks/'+this.t.uid) as ReadyAck|null;
    if(observed?.generation!==ack.generation||observed.connection!==ack.connection||observed.epoch!==ack.epoch||observed.counter!==ack.counter||observed.playerId!==ack.playerId||observed.notice!==ack.notice){
     // For managed gameplay, a still-verified member may be voluntarily
     // absent. A definitive denial grants no ACK or ability to send, but
     // does not drop presence; a newly fenced roster can admit them again.
     if(this.managedGameplay&&denied(e)&&sameBinding()){
      this.outsideRosterGeneration=s.generation;this.show('Terminale non atteso in questo riallineamento');return;
     }
     throw e;
    }
   }catch(error){if(sameBinding())this.fault(error);return;}
  }
  // Active callback can precede the ACK response. Same generation and binding still suffice.
  if(this.live&&this.tabletLive&&!this.readinessFault&&!this.tabletFault&&this.serial===serial&&this.session?.generation===s.generation&&this.presence.current===connection){this.ack=ack;this.show();}
 }
 close(){if(!this.live)return;this.live=false;this.serial++;this.sessionGeneration++;this.abort.abort();this.stop?.();this.tabletGeneration++;this.tabletOff?.();this.presence.close();}
}
