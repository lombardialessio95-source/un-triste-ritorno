import {isPlayerId,isRoomCode,playerName,type Transport} from './rooms.js';
import {bounded,readAuthoritative} from './receipts.js';
export const isInvite=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
export const newInvite=()=>crypto.randomUUID().replaceAll('-','');
export type InviteEntry={room:string;epoch:string;seats:Record<string,string>};
export type InviteState={key:string;approved:Record<string,string>;pendingKey?:string};
function keyFor(campaign:string,owner:string){return 'utr.invite.v1:'+owner+':'+campaign;}
export function readInviteState(campaign:string,owner:string):InviteState{
 const key=keyFor(campaign,owner),raw=localStorage.getItem(key);
 if(raw!==null){
  const v=JSON.parse(raw) as InviteState;
  if(!isInvite(v.key)||(v.pendingKey!==undefined&&(!isInvite(v.pendingKey)||v.pendingKey===v.key))||typeof v.approved!=='object'||!v.approved||Array.isArray(v.approved))throw Error('Invalid local invite');
  return v;
 }
 const next={key:newInvite(),approved:{}};saveInviteState(campaign,owner,next);return next;
}
export function saveInviteState(campaign:string,owner:string,state:InviteState){localStorage.setItem(keyFor(campaign,owner),JSON.stringify(state));}
export function parseInvite(v:unknown):InviteEntry{
 const e=v as InviteEntry|null;
 if(!e||!isRoomCode(e.room)||typeof e.epoch!=='string'||!e.seats||typeof e.seats!=='object')throw Error('Room unavailable');
 const pairs=Object.entries(e.seats);
 if(pairs.length<3||pairs.length>12||pairs.some(([id,name])=>!isPlayerId(id)||typeof name!=='string'||playerName(name)!==name))throw Error('Crew unavailable');
 return e;
}
export async function publishInvite(t:Transport,key:string,campaignId:string,entry:InviteEntry,retired?:string){
 if(!isInvite(key)||retired===key)throw Error('Invalid invite');
 const path='campaignInvites/'+key,payload={ownerUid:t.uid,campaignId,entry};
 let fail:unknown;
 try{await bounded(t.write(path,payload));}catch(e){fail=e;}
 const result=await readAuthoritative(t,path) as typeof payload|null;
 if(!result||result.ownerUid!==t.uid||result.campaignId!==campaignId||result.entry?.room!==entry.room||result.entry?.epoch!==entry.epoch||
  Object.keys(result.entry.seats??{}).length!==Object.keys(entry.seats).length||
  Object.entries(entry.seats).some(([k,v])=>result.entry.seats[k]!==v))throw fail??Error('Invite not confirmed');
 if(retired){
  // The new URL stays undisclosed until retirement is verified. That transition
  // is resumable with the same locally journaled new key after a lost response.
  const old='campaignInvites/'+retired;
  try{await bounded(t.write(old,{ownerUid:t.uid,campaignId,retired:true}));}catch{/* reconcile the exact tombstone */}
  if((await readAuthoritative(t,old) as {retired?:boolean}|null)?.retired!==true)throw Error('Rotation not confirmed');
 }
}
export async function resolveInvite(t:Transport,key:string):Promise<InviteEntry>{
 if(!isInvite(key))throw Error('Invalid invite');
 return parseInvite(await readAuthoritative(t,'campaignInvites/'+key+'/entry'));
}
