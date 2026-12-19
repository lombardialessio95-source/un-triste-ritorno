import {denied} from './rooms.js';

/** Reconcile one unchanged projection without reopening the command gate. */
export async function confirmGameAck(
 stamp:string,current:()=>boolean,write:()=>Promise<unknown>,read:()=>Promise<unknown>,
):Promise<boolean>{
 if(!current())return false;
 try{await write();}
 catch(error){
  if(!current()||denied(error))throw error;
  const observed=await read().catch(()=>null);
  if(!current())return false;
  if(observed!==stamp)await write();
 }
 return current();
}
