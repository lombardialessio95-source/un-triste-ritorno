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
type Pending={uid:string;id:string;receipt:string;boundary:boolean};
export class GameplayWire{
 private live=true;private busy=false;private dirty=false;private fault=false;
 private offs:(()=>void)[]=[];private current:Photo|undefined;
 private pending:Pending|undefined;private acknowledged=false;private needsSave=false;private work:Promise<void>|undefined;
 private readonly root:string;
 private hostInFlight=false;
 private clockAt:number|undefined;private clockGeneration:string|undefined;private clockTimer:ReturnType<typeof setTimeout>|undefined;
 constructor(private readonly t:Transport,private readonly managed:ManagedSession,private readonly bridge:GameplayBridge,private readonly changed:()=>void=()=>{}){
  this.root=roomRoot(managed.code);
 }
 get ready(){return this.live&&!this.fault&&!this.busy&&!this.pending&&!this.needsSave&&this.managed.session.phase==='active'&&!!this.current&&this.acknowledged;}
 get view(){return this.bridge.tabletView();}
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
 private read(path:string){return readAuthoritative(this.t,this.root+'/'+path,5000);}
 start(){
  for(const path of ['gameInbox','gameAcks','session'])this.offs.push(this.t.subscribe(this.root+'/'+path,()=>this.kick(),()=>this.fail()));
  this.kick();
 }
 private fail(){this.stopClock();this.fault=true;this.bridge.suspend();this.managed.session.syncUncertain();this.changed();}
 close(){this.stopClock();this.live=false;this.bridge.suspend();this.offs.splice(0).forEach(f=>f());}
 kick(){
  if(!this.live||this.fault)return;
  if(this.managed.session.phase!=='active')this.stopClock();
  this.dirty=true;
  if(!this.busy){this.busy=true;this.work=this.loop();}
 }
 private async loop(){
  try{while(this.live&&!this.fault&&this.dirty){this.dirty=false;await this.step();}}
  catch{if(this.pending||this.needsSave||this.hostInFlight||this.managed.session.phase==='active')this.fail();else{this.bridge.suspend();this.current=undefined;this.acknowledged=false;}}
  finally{this.busy=false;this.changed();this.scheduleClock();}
 }
 private async align():Promise<readonly VerifiedBinding[]>{
  const bindings=await this.managed.verifiedGameplayBindings();
  const generation=bindings[0]?.generation;
  if(!generation||!this.live||this.managed.session.phase!=='active')throw Error('Gameplay gate closed');
  this.bridge.align(generation,bindings);return bindings;
 }
 private async publish(bindings:readonly VerifiedBinding[],receipt?:Pending){
  const first=bindings[0];if(!first)throw Error('No roster');
  const stamp=crypto.randomUUID(),base={epoch:first.epoch,generation:first.generation,stamp,revision:this.bridge.revision};
  const pub={...base,payload:canonical(this.bridge.tabletView())};
  const patch:Record<string,unknown>={gamePublic:pub};
  for(const b of bindings)patch['gamePrivate/'+b.uid]={...base,payload:canonical(this.bridge.phoneView(b))};
  if(receipt)patch['gameReceipts/'+receipt.uid+'/'+receipt.id]=receipt.receipt;
  try{await bounded(this.t.update(this.root,patch),5000);}catch{/* exact readback below */}
  const actual=photo(await this.read('gamePublic'));
  if(!actual||canonical(actual)!==canonical(pub))throw Error('Uncertain gameplay publication');
  for(const b of bindings){
   if(canonical(await this.read('gamePrivate/'+b.uid))!==canonical(patch['gamePrivate/'+b.uid]))throw Error('Private view uncertain');
  }
  if(receipt&&await this.read('gameReceipts/'+receipt.uid+'/'+receipt.id)!==receipt.receipt)throw Error('Receipt uncertain');
  this.current=pub;this.acknowledged=false;this.dirty=true;
 }
 private async saveBoundary(){
  this.needsSave=true;await this.managed.checkpoint('end-turn',crypto.randomUUID(),true);
  this.needsSave=false;this.current=undefined;
 }
 private async step(){
  if(this.managed.session.phase!=='active'){this.bridge.suspend();this.current=undefined;this.acknowledged=false;return;}
  const bindings=await this.align();
  if(!this.current||this.current.generation!==bindings[0]?.generation){
   await this.publish(bindings);return;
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
     r=action===undefined?{status:'invalid',revision:this.bridge.revision}:this.bridge.submit(now,{epoch:q.epoch,id,revision:q.revision,action});
    }
    const boundary=r.status==='accepted'&&this.isBoundary();
    this.pending={uid:b.uid,id,receipt:canonical(r),boundary};
    await this.publish(verified,this.pending);this.pending=undefined;
    if(boundary){await this.saveBoundary();return;}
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
  if(!this.ready||!this.current)throw Error('Gameplay not ready');
  this.busy=true;
  try{
   const b=await this.align(),first=b[0]!;
   const a=(await this.read('gameAcks')??{}) as Record<string,string>;
   if(!b.every(x=>a[x.uid]===this.current?.stamp)){this.acknowledged=false;return {status:'stale',revision:this.bridge.revision};}
   this.hostInFlight=true;
   const r=this.bridge.host(first.generation,{epoch:first.epoch,id:crypto.randomUUID(),revision:this.bridge.revision,action});
   await this.publish(b);
   if(r.status==='accepted'&&this.isBoundary())await this.saveBoundary();
   this.hostInFlight=false;return r;
  }catch(e){if(this.hostInFlight||this.managed.session.phase==='active')this.fail();else this.bridge.suspend();throw e;}
  finally{this.busy=false;this.changed();this.kick();this.scheduleClock();}
 }
}
