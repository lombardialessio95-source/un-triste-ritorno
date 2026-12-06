import {command,isCommand,token,type Command} from '../core/schema.js';
import {roomRoot,denied,type Transport} from './rooms.js';
export type Receipt=Readonly<{id:string;epoch:string;status:'accepted'|'rejected';reason:'ok'|'revoked'|'stale'|'invalid';counter:number;notice:string}>;
export function isReceipt(x:unknown):x is Receipt{
  if(!x||typeof x!=='object')return false;
  const r=x as Receipt;
  return Object.keys(x).length===6&&token(r.id)&&token(r.epoch)&&Number.isSafeInteger(r.counter)&&r.counter>=0&&typeof r.notice==='string'&&r.notice.length<=256&&
    ((r.status==='accepted'&&r.reason==='ok')||(r.status==='rejected'&&['revoked','stale','invalid'].includes(r.reason)));
}
export function sameReceipt(a:unknown,b:Receipt):boolean{
  return isReceipt(a)&&a.id===b.id&&a.epoch===b.epoch&&a.status===b.status&&a.reason===b.reason&&a.counter===b.counter&&a.notice===b.notice;
}
export class UncertainError extends Error{constructor(){super('Esito incerto: risposta non ricevuta');}}
export async function bounded<T>(p:Promise<T>,ms=5000,signal?:AbortSignal):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined,abort:(()=>void)|undefined;
  try{return await Promise.race([p,new Promise<never>((_,fail)=>{
    abort=()=>fail(new UncertainError());timer=setTimeout(abort,ms);
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
  })]);}
  finally{clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);}
}
export async function readAuthoritative(t:Transport,path:string,ms=5000,signal?:AbortSignal):Promise<unknown>{
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,ms);
  try{
    if(controller.signal.aborted)throw new UncertainError();
    return await bounded(t.readServer(path,controller.signal),ms,controller.signal);
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();}
}
export type SendResult='queued'|'repeat'|'denied'|'uncertain';
export function newPing(epoch:string):Command{return command(epoch,crypto.randomUUID());}
export function receiptPath(code:string,uid:string,id:string):string{
  if(!token(uid)||!token(id))throw Error('Invalid receipt key');return roomRoot(code)+'/receipts/'+uid+'/'+id;
}
// History is scoped to the live transport and retained for its lifetime. No post-crash recovery.
type Attempt={payload:Command;attempts:number};
const attempts=new WeakMap<Transport,Map<string,Attempt>>();
export async function sendPing(t:Transport,code:string,c:Command,timeout=5000,active=()=>true,signal?:AbortSignal):Promise<SendResult>{
  if(!token(t.uid)||!isCommand(c))throw Error('Invalid PING');
  const path=roomRoot(code)+'/commands/'+t.uid+'/'+c.id;
  if(!active()||signal?.aborted)return 'uncertain';
  let history=attempts.get(t);if(!history){history=new Map();attempts.set(t,history);}
  let attempt=history.get(path);
  if(!attempt){attempt={payload:Object.freeze({...c}),attempts:0};history.set(path,attempt);}
  if(attempt.payload.epoch!==c.epoch||attempt.payload.id!==c.id||attempt.payload.kind!==c.kind)throw Error('Cannot replace PING payload');
  const first=++attempt.attempts===1;
  try{await bounded(t.write(path,attempt.payload),timeout,signal);return active()&&!signal?.aborted?'queued':'uncertain';}
  catch(e){
    if(!active()||signal?.aborted)return 'uncertain';
    try{
      const prior=await readAuthoritative(t,path,timeout,signal);
      if(!active()||signal?.aborted)return 'uncertain';
      if(isCommand(prior)&&prior.id===c.id&&prior.epoch===c.epoch&&prior.kind===c.kind)return 'repeat';
      // An absent/conflicting snapshot cannot disprove a previous operation still in flight.
      return first&&denied(e)?'denied':'uncertain';
    }catch{return 'uncertain';}
  }
}
