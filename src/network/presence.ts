import type {Transport} from './rooms.js';
import {bounded} from './receipts.js';
export type PresenceRecord={current?:string;links?:Record<string,'live'|'gone'>};
export type PresenceMap=Record<string,PresenceRecord>;
export function currentConnection(p:PresenceMap|null,uid:string):string|undefined{
 const r=p?.[uid],id=r?.current;return id&&r?.links?.[id]==='live'?id:undefined;
}
// A tombstone is deliberately permanent for this connection ID. If an SDK write
// is buffered across disconnect, it cannot resurrect an already retired marker.
export class ConnectionPresence{
 private online=false;private live=true;private available=true;private generation=0;private stop?:()=>void;
 private marker:string|undefined;
 constructor(private readonly t:Transport,private readonly root:string,private readonly changed:(id:string|undefined)=>void,private readonly failed:(e:unknown)=>void=()=>{},private readonly timeout=5000,private readonly tablet=false){}
 get current(){return this.marker;}
 get connected(){return this.online;}
 start(){
  if(!this.live||this.stop)throw Error('Presence already started or closed');
  if(!this.t.armDisconnect||!this.t.connection)throw Error('Native presence unavailable');
  this.stop=this.t.subscribe('.info/connected',v=>this.event(v===true),e=>{this.event(false);this.failed(e);});
 }
 private event(online:boolean){
  if(!this.live||(online&&!this.available)||this.online===online)return;
  this.online=online;const g=++this.generation;
  this.marker=undefined;this.changed(undefined);
  if(online)void this.register(g);
 }
 private async register(g:number){
  const id=crypto.randomUUID(),base=this.tablet?this.root+'/tabletPresence':this.root+'/presence/'+this.t.uid;
  const valid=()=>this.live&&this.online&&g===this.generation;
  try{
   // Confirmation of the server-side onDisconnect registration precedes publication.
   await bounded(this.t.armDisconnect!(base+'/links/'+id,'gone'),this.timeout);
   if(!valid())return;
   await bounded(this.t.update(base,{['links/'+id]:'live',current:id}),this.timeout);
   if(!valid())return;
   this.marker=id;this.changed(id);
  }catch(e){if(valid()){this.event(false);try{this.t.connection!(false);}catch{}this.failed(e);}}
 }
 availability(available:boolean){
  if(!this.live)return;
  this.available=available;if(!available)this.event(false);
  this.t.connection!(available);
 }
 close(){
  if(!this.live)return;this.event(false);this.live=false;this.stop?.();this.stop=undefined;
  try{this.t.connection?.(false);}catch{}
 }
}
