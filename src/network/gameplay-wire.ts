import {canonical,copyJson,type Json,type GameplayBridge,type GameReceipt,type VerifiedBinding} from './gameplay-port.js';
import type {ManagedSession} from './managed-session.js';
import {bounded,readAuthoritative} from './receipts.js';
import {roomRoot,type Transport} from './rooms.js';
import {token} from '../core/schema.js';

export type Photo=Readonly<{epoch:string;generation:string;stamp:string;revision:number;payload:string}>;
export function photo(x:unknown):Photo|null{
 const p=x as Photo|null;
 if(!p||typeof p!=='object'||!token(p.epoch)||!token(p.generation)||!token(p.stamp)||!Number.isSafeInteger(p.revision)||p.revision<0||typeof p.payload!=='string')return null;
 return p;
}
export function unpack(p:Photo):Json{return copyJson(JSON.parse(p.payload));}
type PublicPhoto=Photo&Readonly<{previous:string}>;
type Receipt={uid:string;id:string;receipt:string};
type Publication={previous:Photo|null;photo:Photo;patch:Readonly<Record<string,unknown>>;receipt?:Receipt;boundary:boolean;players:readonly string[];receiptOnly?:true};
const equal=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
export class GameplayWire{
 private live=true;private busy=false;private dirty=false;private fault=false;
 private offs:(()=>void)[]=[];private current:Photo|undefined;
 private pending:Publication|undefined;private acknowledged=false;private boundaryId:string|undefined;private work:Promise<void>|undefined;
 private callbacks=0;private disposition:'retry'|'restore'='retry';
 private readonly root:string;
 private hostInFlight=false;
 private restorePrepared=false;
 private readonly abort=new AbortController();
 private clockAt:number|undefined;private clockGeneration:string|undefined;private clockTimer:ReturnType<typeof setTimeout>|undefined;
 constructor(private readonly t:Transport,private readonly managed:ManagedSession,private readonly bridge:GameplayBridge,private readonly changed:()=>void=()=>{},private readonly timeout=5000){
  this.root=roomRoot(managed.code);
 }
 get ready(){return this.live&&!this.fault&&!this.busy&&!this.pending&&!this.boundaryId&&this.managed.session.phase==='active'&&!!this.current&&this.acknowledged;}
 get view(){return this.bridge.tabletView();}
 // This is the read-back-confirmed public payload, not the speculative motor.
 private voicePhoto:Photo|undefined;
 private voiceView:Readonly<{epoch:string;view:Json}>|undefined;
 get confirmedVoice(){
  if(!this.live||!this.current)return undefined;
  if(this.voicePhoto!==this.current){
   this.voiceView={epoch:this.current.epoch,view:unpack(this.current)};
   this.voicePhoto=this.current;
  }
  return this.voiceView;
 }
 get hostView(){return this.bridge.hostView();}
 private stopClock(){if(this.clockTimer!==undefined)clearTimeout(this.clockTimer);this.clockTimer=undefined;this.clockAt=undefined;this.clockGeneration=undefined;}
 private scheduleClock(){
  const configured=(this.hostView as {clockActive?:boolean}).clockActive===true;
  if(!this.live||this.fault||this.managed.session.phase!=='active'||!configured||!this.current){this.stopClock();return;}
  const generation=this.current.generation;
  if(this.clockGeneration!==generation){this.stopClock();this.clockGeneration=generation;}
  this.clockAt??=performance.now();
  if(this.clockTimer!==undefined)return;
  this.clockTimer=setTimeout(()=>{
   this.clockTimer=undefined;
   if(this.managed.session.phase!=='active'||this.current?.generation!==generation||this.clockAt===undefined){this.stopClock();return;}
   if(!this.ready){this.scheduleClock();return;}
   const elapsedMs=Math.floor(performance.now()-this.clockAt);this.clockAt=undefined;
   if(elapsedMs>0)void this.hostAction({kind:'tick',elapsedMs}).catch(()=>{});
   else this.scheduleClock();
  },1000);
 }
 get failed(){return this.fault;}
 get canPrepareRestoredAbsences(){return this.live&&!this.unresolved&&this.managed.canPrepareRestoredAbsences;}
 async prepareRestoredAbsences(action:Json){
  if(!this.canPrepareRestoredAbsences)throw Error('Preparazione assenze non disponibile');
  const r=await this.managed.prepareRestoredAbsences(action);
  if(r.status==='accepted')this.restorePrepared=true;
  this.changed();return r;
 }
 get unresolved(){return this.fault||!!this.pending||!!this.boundaryId||this.hostInFlight;}
 get restoreRequired(){return this.fault&&(this.disposition==='restore'||!this.managed.active);}
 retry(){
  if(!this.live||this.restoreRequired||this.busy)return;
  if(this.fault){this.fault=false;this.attachListeners();}
  this.managed.session.retry();this.kick();
 }
 async restore(){
  if(!this.live||this.busy||(!this.fault&&!this.unresolved))throw Error('Ripristino non disponibile');
  this.close();await this.managed.close();
 }
 private read(path:string){return readAuthoritative(this.t,this.root+'/'+path,this.timeout,this.abort.signal);}
 start(){
  this.attachListeners();this.kick();
 }
 private attachListeners(){
  this.offs.splice(0).forEach(f=>f());
  const version=++this.callbacks;
  for(const path of ['gameInbox','gameAcks','session'])this.offs.push(this.t.subscribe(this.root+'/'+path,()=>{
   if(this.live&&version===this.callbacks)this.kick();
  },()=>{if(this.live&&version===this.callbacks)this.fail();}));
 }
 private fail(restore=false){
  if(!this.live)return;
  if(restore)this.disposition='restore';
  this.stopClock();this.fault=true;this.bridge.suspend();this.managed.session.syncUncertain();this.changed();
 }
 close(){this.stopClock();this.live=false;this.abort.abort();this.callbacks++;this.bridge.suspend();this.offs.splice(0).forEach(f=>f());}
 kick(){
  if(!this.live||this.fault)return;
  if(this.managed.session.phase!=='active')this.stopClock();
  this.dirty=true;
  if(!this.busy){this.busy=true;this.work=this.loop();}
 }
 private async loop(){
  try{while(this.live&&!this.fault&&this.dirty){this.dirty=false;await this.step();}}
  catch{if(this.pending||this.boundaryId||this.hostInFlight||this.managed.session.phase==='active')this.fail();else{this.bridge.suspend();this.current=undefined;this.acknowledged=false;}}
  finally{this.busy=false;this.changed();this.scheduleClock();}
 }
 private async align(expected?:readonly string[]):Promise<readonly VerifiedBinding[]>{
  const bindings=await this.managed.verifiedGameplayBindings();
  const generation=bindings[0]?.generation;
  if(!generation||!this.live||this.managed.session.phase!=='active')throw Error('Gameplay gate closed');
  this.bridge.align(generation,bindings,expected);return bindings;
 }
 private capture(bindings:readonly VerifiedBinding[],previous:Photo|null,receipt:Receipt|undefined,boundary:boolean):Publication{
  const first=bindings[0];if(!first)throw Error('No roster');
  const base={epoch:first.epoch,generation:first.generation,stamp:crypto.randomUUID(),revision:this.bridge.revision};
  const pub={...base,previous:previous?.stamp??'none',payload:canonical(this.bridge.tabletView())};
  const patch:Record<string,unknown>={gamePublic:pub};
  for(const b of bindings)patch['gamePrivate/'+b.uid]={...base,payload:canonical(this.bridge.phoneView(b))};
  if(receipt)patch['gameReceipts/'+receipt.uid+'/'+receipt.id]=receipt.receipt;
  return {previous,photo:pub,patch:Object.freeze(patch),receipt,boundary,players:bindings.map(b=>b.playerId)};
 }
 private async publish(bindings:readonly VerifiedBinding[],previous:Photo|null,receipt?:Receipt,boundary=false){
  if(this.pending)throw Error('Publication already pending');
  this.pending=this.capture(bindings,previous,receipt,boundary);
  await this.settle(bindings);
  if(this.pending)throw Error('Pubblicazione in attesa di riallineamento');
 }
 private async settle(bindings?:readonly VerifiedBinding[]){
  let p=this.pending;if(!p) return;
  await this.managed.confirmGameplayAuthority();
  const observed=await this.read('gamePublic');
  if(p.receiptOnly){
   if(!equal(observed,p.previous)){this.fail(true);throw Error('Conflitto sulla ricevuta');}
   const r=p.receipt!,epoch=p.photo.epoch,path='gameReceipts/'+r.uid+'/'+r.id;
   const before=await this.read(path);
   if(before!==r.receipt){
    if(before!==null){this.fail(true);throw Error('Ricevuta incoerente');}
    if(this.managed.session.phase!=='active')return;
    bindings??=await this.align();
    if(!bindings.some(b=>b.uid===r.uid&&b.epoch===epoch)){
     this.fail(true);throw Error('Destinatario ricevuta non allineato');
    }
    try{await bounded(this.t.update(this.root,p.patch),this.timeout,this.abort.signal);}catch{/* exact readback */}
    if(await this.read(path)!==r.receipt)throw Error('Ricevuta non confermata');
   }
   await this.managed.confirmGameplayAuthority();
   if(!this.live)throw Error('Gameplay closed');
   this.pending=undefined;this.dirty=true;
   return;
  }
  if(!equal(observed,p.photo)){
   if(!equal(observed,p.previous)){this.fail(true);throw Error('Conflitto sulla pubblicazione');}
   if(this.managed.session.phase!=='active')return;
   bindings??=await this.align(p.players);
   const first=bindings[0];
   if(!first||first.epoch!==p.photo.epoch){this.fail(true);throw Error('Epoca diversa');}
   if(first.generation!==p.photo.generation){
    // A new verified generation fences the old patch. Only the
    // envelope changes: never execute the domain action again.
    const fresh=await this.read('gamePublic');
    if(equal(fresh,p.photo)){await this.complete(p);return;}
    if(!equal(fresh,p.previous)||this.bridge.revision!==p.photo.revision||
       (p.receipt&&!bindings.some(b=>b.uid===p!.receipt!.uid))){
     this.fail(true);throw Error('Intenzione non riconciliabile');
    }
    this.pending=p=this.capture(bindings,p.previous,p.receipt,p.boundary);
   }
   try{await bounded(this.t.update(this.root,p.patch),this.timeout,this.abort.signal);}catch{/* authoritative readback below */}
   const result=await this.read('gamePublic');
   if(!equal(result,p.photo)){
    if(!equal(result,p.previous))this.fail(true);
    throw Error('Pubblicazione non confermata');
   }
  }
  await this.complete(p);
 }
 private async complete(p:Publication){
  // Public projection, private views and receipt are one atomic patch,
  // and all required nodes are read back with the tablet's credentials.
  for(const [path,value] of Object.entries(p.patch)){
   if(path!=='gamePublic'&&!equal(await this.read(path),value)){this.fail(true);throw Error('Proiezione o ricevuta incoerente');}
  }
  await this.managed.confirmGameplayAuthority();
  if(!this.live)throw Error('Gameplay closed');
  this.pending=undefined;this.current=p.photo;this.acknowledged=false;
  if(p.boundary){this.boundaryId??=crypto.randomUUID();this.restorePrepared=false;}
  this.dirty=true;
 }
 private async saveBoundary(){
  if(!this.boundaryId)return;
  await this.managed.checkpoint('end-turn',this.boundaryId,true);
  this.boundaryId=undefined;this.current=undefined;
 }
 private async step(){
  if(this.pending){
   await this.settle();
   if(this.pending)return;
  }
  if(this.boundaryId)await this.saveBoundary();
  try{await this.managed.realignGameplayRoster();}catch(e){this.fail();throw e;}
  if(this.managed.session.phase!=='active'){this.bridge.suspend();this.current=undefined;this.acknowledged=false;return;}
  const bindings=await this.align();
  if(!this.current||this.current.generation!==bindings[0]?.generation){
   const previous=await this.read('gamePublic'),checked=photo(previous);
   if(previous!==null&&!checked){this.fail(true);throw Error('Proiezione preesistente non valida');}
   if(this.managed.session.phase!=='active')return;
   await this.publish(bindings,checked,undefined,this.restorePrepared&&this.isBoundary());return;
  }
  const [inbox,receipts,acks]=await Promise.all(['gameInbox','gameReceipts','gameAcks'].map(p=>this.read(p)));
  const entries=(inbox??{}) as Record<string,Record<string,unknown>>;
  const done=(receipts??{}) as Record<string,Record<string,unknown>>;
  const ack=(acks??{}) as Record<string,string>;
  this.acknowledged=bindings.every(b=>ack[b.uid]===this.current?.stamp);
  for(const b of bindings){
   for(const [id,raw] of Object.entries(entries[b.uid]??{})){
    if(done[b.uid]?.[id]!==undefined)continue;
    const q=photo(raw);if(!q||!token(id))continue;
    let r:GameReceipt={status:'stale',revision:this.bridge.revision};
    const verified=await this.align(),now=verified.find(v=>v.uid===b.uid);
    if(!now||now.generation!==b.generation)return;
    if(q.epoch===b.epoch&&q.generation===b.generation&&q.stamp===this.current.stamp&&ack[b.uid]===q.stamp){
     let action:Json|undefined;try{action=unpack(q);}catch{/* invalid JSON */}
     try{r=action===undefined?{status:'invalid',revision:this.bridge.revision}:this.bridge.submit(now,{epoch:q.epoch,id,revision:q.revision,action});}catch(e){this.fail(true);throw e;}
    }
    const boundary=r.status==='accepted'&&this.isBoundary();
    const receipt={uid:b.uid,id,receipt:canonical(r)};
    try{
     if((r.status==='stale'||r.status==='invalid'||r.status==='collision')&&this.bridge.revision===this.current.revision){
      // These are pre-effect rejections. An immutable receipt closes only
      // this command; publishing a new stamp would invalidate unrelated
      // choices against the still-current decision and force fresh ACKs.
      this.pending={previous:this.current,photo:this.current,patch:Object.freeze({['gameReceipts/'+b.uid+'/'+id]:receipt.receipt}),
        receipt,boundary:false,players:verified.map(v=>v.playerId),receiptOnly:true};
      await this.settle(verified);
     }else await this.publish(verified,this.current,receipt,boundary);
    }catch(e){if(!this.pending&&!this.boundaryId)this.fail(true);throw e;}
    if(this.boundaryId)await this.saveBoundary();
    this.dirty=true;return;
   }
  }
 }
 private isBoundary(){
  const v=this.bridge.tabletView() as {phase?:string;turn?:number};
  return (v.phase==='terminal'||v.phase==='boundary')&&this.bridge.canCheckpoint;
 }
 async host(id:string){return this.hostAction({id});}
 async hostAction(action:Json){
  // A click on an enabled control can coincide with a read-only ACK
  // refresh. Wait for that pass, never for another pending action, and
  // do not apply the click against a different published snapshot.
  const seen=this.current;
  if(this.busy&&this.work&&!this.hostInFlight&&!this.pending&&!this.boundaryId)await this.work;
  if(!this.ready||!this.current||this.current!==seen)throw Error('Vista in riallineamento: riprova la scelta');
  this.busy=true;
  let preflight=false;
  try{
   const b=await this.align(),first=b[0]!;
   const a=(await this.read('gameAcks')??{}) as Record<string,string>;
   if(this.fault||this.managed.session.phase!=='active')throw Error('Sessione non allineata');
   if(!b.every(x=>a[x.uid]===this.current?.stamp)){this.acknowledged=false;return {status:'stale',revision:this.bridge.revision};}
   preflight=true;
   await this.managed.verifyGameplayReturnBindings(action);
   preflight=false;
   if(this.fault||this.managed.session.phase!=='active')throw Error('Sessione non allineata');
   this.hostInFlight=true;
   const r=this.bridge.host(first.generation,{epoch:first.epoch,id:crypto.randomUUID(),revision:this.bridge.revision,action});
   await this.publish(b,this.current,undefined,r.status==='accepted'&&this.isBoundary());
   if(this.boundaryId)await this.saveBoundary();
   return r;
  }catch(e){
   if(this.hostInFlight||(!preflight&&this.managed.session.phase==='active'))this.fail(this.hostInFlight&&!this.pending&&!this.boundaryId);
   else if(!preflight)this.bridge.suspend();
   throw e;
  }
  finally{this.hostInFlight=false;this.busy=false;this.changed();this.kick();this.scheduleClock();}
 }
}
