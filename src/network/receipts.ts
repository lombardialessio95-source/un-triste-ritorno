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
export async function bounded<T>(p:Promise<T>,ms=5000):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([p,new Promise<never>((_,fail)=>{timer=setTimeout(()=>fail(new UncertainError()),ms);})]);}
  finally{clearTimeout(timer);}
}
export type SendResult='queued'|'repeat'|'denied'|'uncertain';
export function newPing(epoch:string):Command{return command(epoch,crypto.randomUUID());}
export function receiptPath(code:string,uid:string,id:string):string{
  if(!token(uid)||!token(id))throw Error('Invalid receipt key');return roomRoot(code)+'/receipts/'+uid+'/'+id;
}
export async function sendPing(t:Transport,code:string,c:Command,timeout=5000):Promise<SendResult>{
  if(!token(t.uid)||!isCommand(c))throw Error('Invalid PING');
  const path=roomRoot(code)+'/commands/'+t.uid+'/'+c.id;
  try{await bounded(t.write(path,c),timeout);return 'queued';}
  catch(e){
    try{
      const prior=await t.readServer(path);
      if(isCommand(prior)&&prior.id===c.id&&prior.epoch===c.epoch&&prior.kind===c.kind)return 'repeat';
      if(prior!==null)return 'denied';
      return denied(e)?'denied':'uncertain';
    }catch{return 'uncertain';}
  }
}
