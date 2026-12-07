import {isCommand,type Command} from '../core/schema.js';
import {roomRoot,type Transport} from './rooms.js';
import {isReceipt,receiptPath,readAuthoritative,type Receipt} from './receipts.js';
import type {SessionStatus} from './session.js';
export type IntentResolution={kind:'terminal';receipt:Receipt}|{kind:'queued'|'not-queued'|'uncertain'};
// No persistence: caller retains original intention in the current live page.
export async function reconcileIntent(t:Transport,code:string,c:Command,fence:string|undefined,s:SessionStatus,active:()=>boolean,signal?:AbortSignal,timeout=5000):Promise<IntentResolution>{
 const root=roomRoot(code),path=root+'/commands/'+t.uid+'/'+c.id;
 const read=async(p:string)=>{if(!active()||signal?.aborted)throw Error('Obsolete intention');const v=await readAuthoritative(t,p,timeout,signal);if(!active()||signal?.aborted)throw Error('Obsolete intention');return v;};
 const same=(v:unknown)=>isCommand(v)&&v.id===c.id&&v.epoch===c.epoch&&v.kind===c.kind;
 try{
  const receipt=await read(receiptPath(code,t.uid,c.id));
  if(isReceipt(receipt)&&receipt.id===c.id&&receipt.epoch===c.epoch)return {kind:'terminal',receipt};
  const command=await read(path);
  if(same(command))return {kind:'queued'};
  if(command!==null||!fence||fence===s.generation||s.phase!=='aligning')return {kind:'uncertain'};
  const actual=await read(root+'/session') as SessionStatus|null;
  if(actual?.phase!=='aligning'||actual.generation!==s.generation||actual.epoch!==c.epoch)return {kind:'uncertain'};
  const after=await read(path);
  if(same(after))return {kind:'queued'};
  if(after!==null)return {kind:'uncertain'};
  return {kind:'not-queued'};
 }catch{return {kind:'uncertain'};}
}
