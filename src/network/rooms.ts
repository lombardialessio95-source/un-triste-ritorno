import { token } from '../core/schema.js';
export interface Transport {
  readonly uid: string;
  read(path:string):Promise<unknown>;
  readServer(path:string,signal?:AbortSignal):Promise<unknown>;
  write(path:string,value:unknown):Promise<void>;
  update(path:string,values:Record<string,unknown>):Promise<void>;
  subscribe(path:string,next:(value:unknown)=>void,error:(error:Error)=>void):()=>void;
  close():Promise<void>;
  armDisconnect?(path:string,value:unknown):Promise<void>;
  connection?(online:boolean):void;
}
export type PlayerId = string;
export type JoinRequest = Readonly<{name:string;seat?:string;invite?:string}>;
export type Admission = Readonly<{status:'rejected'} | {status:'accepted';playerId:PlayerId}>;
// Contract for later recovery; no code, rebind operation or persistent save in F0-B.
export type PlayerIdentity = Readonly<{playerId:PlayerId;name:string;terminalUid:string}>;
export type RecoveryTarget = Readonly<{roomCode:string;playerId:PlayerId}>;
export const isRoomCode=(x:unknown):x is string=>typeof x==='string'&&/^[0-9A-F]{16}$/.test(x);
export const isPlayerId=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
export function roomCode():string{
  return Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function normalizeCode(value:string):string{
  const c=value.trim().toUpperCase();if(!isRoomCode(c))throw Error('Codice stanza non valido');return c;
}
export function playerName(value:string):string{
  const n=value.trim();if(!n||n.length>60)throw Error('Inserire un nome da 1 a 60 caratteri');return n;
}
export function roomRoot(code:string):string{if(!isRoomCode(code))throw Error('Invalid room code');return 'rooms/'+code;}
function uidPath(uid:string):string{if(!token(uid))throw Error('Invalid UID');return uid;}
export function denied(error:unknown):boolean{return /permission.denied|permission_denied/i.test(String(error));}
export async function createRoom(t:Transport,epoch:string,generate=roomCode):Promise<string>{
  if(!token(epoch)||!token(t.uid))throw Error('Invalid room identity');
  // No read-before-write: Rules serialize the create-only write, including owner and initial projection.
  for(let i=0;i<8;i++){
    const code=generate();const path=roomRoot(code);
    try{await t.write(path,{ownerUid:t.uid,public:{epoch,counter:0}});return code;}
    catch(e){if(!denied(e))throw e;}
  }
  throw Error('Creazione non riuscita dopo 8 tentativi; nessuna stanza esistente sovrascritta');
}
export async function requestJoin(t:Transport,code:string,name:string,seat?:string,invite?:string):Promise<void>{
  const path=roomRoot(code)+'/requests/'+uidPath(t.uid),n=playerName(name);
  // One immutable request per UID/room. A repeated identical request is a no-op, even after decision.
  try{await t.write(path,seat&&invite?{name:n,seat,invite}:{name:n});}
  catch(e){if(!denied(e))throw e;const prior=await t.read(path) as JoinRequest|null;if(prior?.name!==n||prior?.seat!==seat||prior?.invite!==invite)throw e;}
}
export async function decide(t:Transport,code:string,uid:string,accept:boolean,generate:()=>string=()=>crypto.randomUUID()):Promise<Admission>{
  const root=roomRoot(code),u=uidPath(uid),path=root+'/admissions/'+u;
  const prior=await t.read(path) as Admission|null;
  if(prior){if((prior.status==='accepted')===accept)return prior;throw Error('Richiesta già decisa');}
  if(!accept){try{await t.write(path,{status:'rejected'});return {status:'rejected'};}catch(e){if(!denied(e))throw e;const now=await t.read(path) as Admission|null;if(now?.status==='rejected')return now;throw e;}}
  for(let i=0;i<8;i++){
    const playerId=generate();if(!isPlayerId(playerId))throw Error('Invalid player ID');
    const result={status:'accepted',playerId} as const;
    try{await t.update(root,{['admissions/'+u]:result,['members/'+u]:true,['players/'+playerId]:u});return result;}
    catch(e){if(!denied(e))throw e;const now=await t.read(path) as Admission|null;if(now){if(now.status==='accepted')return now;throw e;}if(await t.read(root+'/players/'+playerId)===null)throw e;}
  }
  throw Error('Impossibile assegnare un identificativo unico');
}
export async function revoke(t:Transport,code:string,uid:string):Promise<void>{await t.write(roomRoot(code)+'/members/'+uidPath(uid),null);}
export type EntryStatus='pending'|'accepted'|'rejected'|'revoked';
export function entryStatus(decision:Admission|null,member:boolean):EntryStatus{
  return !decision?'pending':decision.status==='rejected'?'rejected':member?'accepted':'revoked';
}
