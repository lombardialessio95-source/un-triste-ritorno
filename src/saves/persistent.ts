import {initial,apply} from '../core/engine.js';
import {token,isCommand,type State} from '../core/schema.js';
import {decode,encode} from './checkpoint.js';

export type Boundary='initial'|'migration'|'consolidated';
export type Durable=Readonly<{schema:2;campaignId:string;checkpointId:string;previousId:string|null;generation:number;boundary:Boundary;pingTotal:number;digest:string}>;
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
function body(x:unknown):Body{
  if(!x||typeof x!=='object'||Array.isArray(x))return fail();
  const v=x as Record<string,unknown>;
  if(Object.keys(v).length!==8||v.schema!==2||!token(v.campaignId)||!token(v.checkpointId)||
     !safe(v.generation)||!safe(v.pingTotal)||
     typeof v.boundary!=='string'||!['initial','migration','consolidated'].includes(v.boundary))return fail();
  const boundary=v.boundary as Boundary;
  if(v.generation===0?(v.previousId!==null||boundary==='consolidated'):( !token(v.previousId)||v.previousId===v.checkpointId||boundary!=='consolidated'))return fail();
  if(boundary==='initial'&&v.pingTotal!==0)return fail();
  return {schema:2,campaignId:v.campaignId,checkpointId:v.checkpointId,previousId:v.previousId as string|null,generation:v.generation,boundary,pingTotal:v.pingTotal};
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
export async function migrateLegacy(json:string,campaignId:string,checkpointId:string=crypto.randomUUID()):Promise<Durable>{
  uniqueJson(json);
  const old=decode(json);
  return seal({schema:2,campaignId,checkpointId,previousId:null,generation:0,boundary:'migration',pingTotal:old.counter});
}
export function lineage(parent:Durable,child:Durable):boolean{
  return child.campaignId===parent.campaignId&&child.previousId===parent.checkpointId&&child.checkpointId!==parent.checkpointId&&
    parent.generation<Number.MAX_SAFE_INTEGER&&child.generation===parent.generation+1&&child.boundary==='consolidated'&&child.pingTotal>=parent.pingTotal;
}
export async function successor(parent:Durable,pingTotal:number,checkpointId:string=crypto.randomUUID()):Promise<Durable>{
  const p=await parseDurable(JSON.stringify(parent));
  const child=await seal({schema:2,campaignId:p.campaignId,checkpointId,previousId:p.checkpointId,generation:p.generation+1,boundary:'consolidated',pingTotal});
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
