import {genesisRoster,type Durable,type DurablePlayer} from './persistent.js';
import {playerName,isPlayerId} from '../network/rooms.js';
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function verifier(campaign:string,id:string,code:string):Promise<string>{
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['utr-recovery-v1',campaign,id,code])))));
}
// Called only by trusted tablet creation, after roster is chosen. Deliver each code
// privately once; no codes/verifiers in room, logs or public projection.
export async function prepareRoster(campaign:string,names:readonly string[]):Promise<{checkpoint:Durable;codes:readonly Readonly<{playerId:string;code:string}>[]}>{
  if(names.length<3||names.length>12)throw Error('3–12 players required');
  const players:DurablePlayer[]=[],codes:{playerId:string;code:string}[]=[];
  for(const n of names){
    const name=playerName(n),playerId=crypto.randomUUID(),code=hex(crypto.getRandomValues(new Uint8Array(16)));
    players.push({playerId,name,verifier:await verifier(campaign,playerId,code)});
    codes.push(Object.freeze({playerId,code}));
  }
  return {checkpoint:await genesisRoster(campaign,players),codes:Object.freeze(codes)};
}
export async function verifyRecovery(c:Durable,playerId:string,code:string):Promise<boolean>{
  if(!isPlayerId(playerId)||typeof code!=='string'||!/^[a-f0-9]{32}$/.test(code))return false;
  const player=c.players?.find(p=>p.playerId===playerId);
  return !!player&&await verifier(c.campaignId,playerId,code)===player.verifier;
}
