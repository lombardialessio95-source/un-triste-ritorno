import {initial,apply} from '../core/engine.js';
import {token,isCommand,type State} from '../core/schema.js';
import {decode,encode} from './checkpoint.js';
import {immutableJson,type Json} from '../network/gameplay-port.js';

export type Boundary='initial'|'migration'|'consolidated';
export type DurablePlayer=Readonly<{playerId:string;name:string;verifier:string}>;
export type Durable=Readonly<{schema:2|3|4;domain?:Readonly<{version:string;snapshot:Json}>;players?:readonly DurablePlayer[];campaignId:string;checkpointId:string;previousId:string|null;generation:number;boundary:Boundary;pingTotal:number;digest:string}>;
type Body=Omit<Durable,'digest'>;
export type LivePing=Readonly<{campaignId:string;anchor:number;session:State}>;
const safe=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export class InvalidCheckpoint extends Error {
  constructor(){super('Invalid or incompatible persistent checkpoint');}
}
const fail=():never=>{throw new InvalidCheckpoint();};
// JSON.parse checks grammar. Scan string tokens independently to reject duplicate object keys,
// including escaped spellings; do not change the legacy codec.
function uniqueJson(json:string):unknown{
  let value:unknown;
  try{value=JSON.parse(json);}catch{return fail();}
  const stack:(Set<string>|null)[]=[];
  const tokens=json.match(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]/g)??[];
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i];
    if(t==='{')stack.push(new Set());
    else if(t==='[')stack.push(null);
    else if(t==='}'||t===']')stack.pop();
    else if(t?.startsWith('"')&&tokens[i+1]===':'){
      const keys=stack.at(-1),key=JSON.parse(t) as string;
      if(!keys||keys.has(key))throw new InvalidCheckpoint();keys.add(key);
    }
  }
  return value;
}
function roster(x:unknown):readonly DurablePlayer[]{
  if(!Array.isArray(x)||x.length<3||x.length>12)return fail();
  const ids=new Set<string>(),verifiers=new Set<string>();
  return Object.freeze(x.map(item=>{
    if(!item||typeof item!=='object'||Object.keys(item).length!==3||typeof item.playerId!=='string'||
       !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(item.playerId)||
       typeof item.name!=='string'||!item.name.length||item.name.length>60||item.name.trim()!==item.name||
       typeof item.verifier!=='string'||!/^[a-f0-9]{64}$/.test(item.verifier)||ids.has(item.playerId)||verifiers.has(item.verifier))return fail();
    ids.add(item.playerId);verifiers.add(item.verifier);
    return Object.freeze({playerId:item.playerId,name:item.name,verifier:item.verifier});
  }));
}
function domain(x:unknown,campaignId:string,players:readonly DurablePlayer[]):NonNullable<Durable['domain']>{
  if(!x||typeof x!=='object'||Object.keys(x).length!==2) return fail();
  const d=x as {version?:unknown;snapshot?:unknown};
  if(!token(d.version))return fail();
  let snapshot:Json;
  try{snapshot=immutableJson(d.snapshot);}catch{return fail();}
  // F1/F2 shape: direct campaign or a world containing campaign.
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))return fail();
  const obj=snapshot as Record<string,Json>;
  const c=(obj.campaign??obj) as Record<string,Json>;
  if(!c||c.id!==campaignId||!['boundary','terminal'].includes(String(c.phase))||!Array.isArray(c.players))return fail();
  const ids=c.players.map(p=>p&&typeof p==='object'&&!Array.isArray(p)?(p as Record<string,Json>).id:null);
  if(ids.length!==players.length||new Set(ids).size!==players.length||players.some(p=>!ids.includes(p.playerId)))return fail();
  return Object.freeze({version:d.version,snapshot});
}
// Display-only metadata in the already versioned, checksummed snapshot.
// Old readers ignore this optional key; it is never part of a public projection.
export type CampaignLabel=Readonly<{name:string;createdAt:number}>;
export function campaignLabel(cp:Durable):CampaignLabel|undefined{
  const snapshot=cp.domain?.snapshot;
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))return;
  const label=(snapshot as Record<string,Json>).campaignLabel;
  if(!label||typeof label!=='object'||Array.isArray(label))return;
  const {name,createdAt}=label as Record<string,Json>;
  if(typeof name==='string'&&name===name.trim()&&name.length>=1&&name.length<=60&&
      typeof createdAt==='number'&&Number.isSafeInteger(createdAt)&&createdAt>0&&createdAt<=8640000000000000)return {name,createdAt};
}
function body(x:unknown):Body{
  if(!x||typeof x!=='object'||Array.isArray(x))return fail();
  const v=x as Record<string,unknown>;
  if((v.schema!==2&&v.schema!==3&&v.schema!==4)||Object.keys(v).length!==(v.schema===4?10:v.schema===3?9:8)||v.schema!==4&&Object.hasOwn(v,'domain')||v.schema===2&&Object.hasOwn(v,'players')||!token(v.campaignId)||!token(v.checkpointId)||
     !safe(v.generation)||!safe(v.pingTotal)||
     typeof v.boundary!=='string'||!['initial','migration','consolidated'].includes(v.boundary))return fail();
  const boundary=v.boundary as Boundary;
  if(v.generation===0?(v.previousId!==null||boundary==='consolidated'):( !token(v.previousId)||v.previousId===v.checkpointId||boundary!=='consolidated'))return fail();
  if(boundary==='initial'&&v.pingTotal!==0)return fail();
  return {schema:v.schema,campaignId:v.campaignId,checkpointId:v.checkpointId,previousId:v.previousId as string|null,generation:v.generation,boundary,pingTotal:v.pingTotal,...(v.schema>=3?{players:roster(v.players)}:{}),...(v.schema===4?{domain:domain(v.domain,v.campaignId as string,roster(v.players))}:{})};
}
async function digest(b:Body):Promise<string>{
  if(!globalThis.crypto?.subtle)throw Error('Web Crypto unavailable');
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(b)))),n=>n.toString(16).padStart(2,'0')).join('');
}
async function seal(b:Body):Promise<Durable>{
  const normalized=body({...b,digest:''});return Object.freeze({...normalized,digest:await digest(normalized)});
}
export async function parseDurable(json:string):Promise<Durable>{
  const x=uniqueJson(json),b=body(x),d=(x as Durable).digest;
  if(typeof d!=='string'||!/^[a-f0-9]{64}$/.test(d)||d!==await digest(b))return fail();
  return Object.freeze({...b,digest:d});
}
export async function genesis(campaignId:string,checkpointId:string=crypto.randomUUID()):Promise<Durable>{
  return seal({schema:2,campaignId,checkpointId,previousId:null,generation:0,boundary:'initial',pingTotal:0});
}
export async function genesisRoster(campaignId:string,players:readonly DurablePlayer[],checkpointId:string=crypto.randomUUID()):Promise<Durable>{
  return seal({schema:3,campaignId,checkpointId,previousId:null,generation:0,boundary:'initial',pingTotal:0,players});
}
export async function genesisDomain(campaignId:string,players:readonly DurablePlayer[],version:string,snapshot:unknown,checkpointId:string=crypto.randomUUID()):Promise<Durable>{
  return seal({schema:4,campaignId,checkpointId,previousId:null,generation:0,boundary:'initial',pingTotal:0,players,domain:domain({version,snapshot},campaignId,players)});
}
export async function migrateLegacy(json:string,campaignId:string,checkpointId:string=crypto.randomUUID()):Promise<Durable>{
  uniqueJson(json);
  const old=decode(json);
  return seal({schema:2,campaignId,checkpointId,previousId:null,generation:0,boundary:'migration',pingTotal:old.counter});
}
export function lineage(parent:Durable,child:Durable):boolean{
  return child.schema===parent.schema&&child.domain?.version===parent.domain?.version&&JSON.stringify(child.players)===JSON.stringify(parent.players)&&child.campaignId===parent.campaignId&&child.previousId===parent.checkpointId&&child.checkpointId!==parent.checkpointId&&
    parent.generation<Number.MAX_SAFE_INTEGER&&child.generation===parent.generation+1&&child.boundary==='consolidated'&&child.pingTotal>=parent.pingTotal;
}
export async function successor(parent:Durable,pingTotal:number,checkpointId:string=crypto.randomUUID(),nextDomain?:Durable['domain']):Promise<Durable>{
  const p=await parseDurable(JSON.stringify(parent));
  if(p.schema===4&&(!nextDomain||nextDomain.version!==p.domain?.version)||p.schema!==4&&nextDomain) return fail();
  const label=campaignLabel(p),snapshot=nextDomain?.snapshot;
  if(label&&nextDomain&&snapshot&&typeof snapshot==='object'&&!Array.isArray(snapshot)){
    nextDomain={...nextDomain,snapshot:{...snapshot,campaignLabel:label}};
  }
  const child=await seal({schema:p.schema,...(nextDomain?{domain:nextDomain}:{}),...(p.players?{players:p.players}:{}),campaignId:p.campaignId,checkpointId,previousId:p.checkpointId,generation:p.generation+1,boundary:'consolidated',pingTotal});
  if(!lineage(p,child))return fail();return child;
}
function freezeLive(campaignId:string,anchor:number,s:State):LivePing{
  return Object.freeze({campaignId,anchor,session:Object.freeze({...s,accepted:Object.freeze([...s.accepted])})});
}
// This pure contract is only used by the local authority module. No RTDB bootstrap.
export async function openPing(checkpoint:Durable,newEpoch:string):Promise<LivePing>{
  const c=await parseDurable(JSON.stringify(checkpoint));
  return freezeLive(c.campaignId,c.pingTotal,initial(newEpoch));
}
export function total(s:LivePing):number{
  if(!token(s.campaignId)||!safe(s.anchor))return fail();
  const state=decode(encode(s.session)),n=s.anchor+state.counter;
  if(!safe(n))return fail();return n;
}
export function proposePing(s:LivePing,sender:string,input:unknown):{state:LivePing;result:'accepted'|'duplicate'|'rejected'}{
  const n=total(s);
  if(!token(sender)||!isCommand(input)||input.epoch!==s.session.epoch)return {state:s,result:'rejected'};
  if(s.session.accepted.includes(sender+':'+input.id))return {state:s,result:'duplicate'};
  if(n===Number.MAX_SAFE_INTEGER)return {state:s,result:'rejected'};
  const r=apply(s.session,sender,input);
  return {state:r.result==='accepted'?freezeLive(s.campaignId,s.anchor,r.state):s,result:r.result};
}
