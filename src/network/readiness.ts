import {roomRoot,type Transport,type Admission} from './rooms.js';
import {bounded,readAuthoritative} from './receipts.js';
import {ConnectionPresence} from './presence.js';
import type {SessionStatus,ReadyAck} from './session.js';
export class PhoneReadiness{
 private readonly root:string;private readonly presence:ConnectionPresence;
 private session:SessionStatus|null=null;private tabletLive=false;private tabletId:string|undefined;private tabletOff?:()=>void;private tabletGeneration=0;private ack:ReadyAck|undefined;private stop?:()=>void;
 private live=true;private serial=0;private sessionFault=false;private sessionGeneration=0;private busy=false;private dirty=false;
 private readonly abort=new AbortController();
 constructor(private readonly t:Transport,code:string,private readonly playerId:string,private readonly reconcile:(session:SessionStatus)=>Promise<boolean>,
 private readonly project:(pub:unknown,priv:unknown)=>void,private readonly changed:(s:SessionStatus|null,canSend:boolean,detail:string)=>void,private readonly timeout=5000){
  this.root=roomRoot(code);this.presence=new ConnectionPresence(t,this.root,()=>{this.ack=undefined;this.serial++;this.show();this.kick();},e=>this.show(String(e)),timeout);
 }
 get generation(){return this.canSend?this.session?.generation:undefined;}
 get canSend(){return this.live&&this.session?.phase==='active'&&this.tabletLive&&!!this.presence.current&&this.ack?.connection===this.presence.current&&this.ack.generation===this.session.generation;}
 private show(detail=''){if(this.live)this.changed(this.session,!!this.canSend,detail);}
 private read(path:string){return readAuthoritative(this.t,this.root+'/'+path,this.timeout,this.abort.signal);}
 start(){this.attachSession();this.presence.start();}
 private attachSession(){
  this.sessionFault=false;const g=++this.sessionGeneration;
  this.stop=this.t.subscribe(this.root+'/session',v=>{
   const s=v as SessionStatus|null;
   if(!this.live||g!==this.sessionGeneration)return;
   if(this.session?.generation!==s?.generation){this.ack=undefined;this.serial++;}
   this.session=s;this.watchTablet(s?.ownerConnection);this.show();this.kick();
  },e=>{if(this.live&&g===this.sessionGeneration){this.sessionFault=true;this.session=null;this.ack=undefined;this.serial++;this.watchTablet(undefined);this.presence.availability(false);this.show(String(e));}});
 }
 private watchTablet(id:string|undefined){
  if(id===this.tabletId)return;
  this.tabletId=id;this.tabletLive=false;const g=++this.tabletGeneration;
  this.tabletOff?.();this.tabletOff=undefined;
  if(!id||id==='none')return;
  this.tabletOff=this.t.subscribe(this.root+'/tabletPresence/links/'+id,v=>{
   if(this.live&&g===this.tabletGeneration){this.tabletLive=v==='live';this.show();}
  },e=>{if(this.live&&g===this.tabletGeneration){this.tabletLive=false;this.show(String(e));}});
 }
 availability(v:boolean){if(v&&this.sessionFault){this.sessionGeneration++;this.stop?.();this.attachSession();}this.presence.availability(v);}
 kick(){if(!this.live)return;this.dirty=true;if(!this.busy){this.busy=true;void this.loop();}}
 private async loop(){
  try{while(this.live&&this.dirty){this.dirty=false;await this.step();}}catch(e){this.show(String(e));this.dirty=false;}finally{this.busy=false;}
 }
 private async step(){
  const s=this.session,connection=this.presence.current,serial=this.serial;
  if(!s||s.phase!=='aligning'||!connection||this.ack?.generation===s.generation)return;
  const valid=()=>this.live&&this.serial===serial&&this.session?.generation===s.generation&&this.session.phase==='aligning'&&this.presence.current===connection;
  if(!await this.reconcile(s)||!valid())return;
  const [pub,priv,member,admission]=await Promise.all(['public','private/'+this.t.uid,'members/'+this.t.uid,'admissions/'+this.t.uid].map(p=>this.read(p)));
  const p=pub as {epoch?:string;counter?:number}|null,a=admission as Admission|null;
  if(!valid()||p?.epoch!==s.epoch||p.counter!==s.counter||member!==true||a?.status!=='accepted'||a.playerId!==this.playerId)return;
  const ack:ReadyAck={epoch:s.epoch,generation:s.generation,counter:s.counter,connection,playerId:this.playerId,notice:(priv as {notice?:string}|null)?.notice??''};
  this.project(pub,priv);
  try{await bounded(this.t.write(this.root+'/acks/'+this.t.uid,ack),this.timeout,this.abort.signal);}
  catch(e){const observed=await this.read('acks/'+this.t.uid) as ReadyAck|null;if(observed?.generation!==ack.generation||observed.connection!==ack.connection)throw e;}
  // Active callback can precede the ACK response. Same generation and binding still suffice.
  if(this.live&&this.serial===serial&&this.session?.generation===s.generation&&this.presence.current===connection){this.ack=ack;this.show();}
 }
 close(){if(!this.live)return;this.live=false;this.serial++;this.sessionGeneration++;this.abort.abort();this.stop?.();this.tabletGeneration++;this.tabletOff?.();this.presence.close();}
}
