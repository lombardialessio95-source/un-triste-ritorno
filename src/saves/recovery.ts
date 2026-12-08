import {genesisRoster,type Durable,type DurablePlayer} from './persistent.js';
import {playerName,isPlayerId} from '../network/rooms.js';
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function verifier(campaign:string,id:string,code:string):Promise<string>{
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['utr-recovery-v1',campaign,id,code])))));
}
// The tablet alone checks the code; never put codes/verifiers in the room.
export function normalizePersonalCode(input:string):string|null{
  const code=input.trim();
  return /^[A-Za-z][0-9]{4}$/.test(code)?code.toUpperCase():null;
}
export function chosenPersonalCodes(inputs:readonly string[]):string[]{
  const codes:string[]=[],seen=new Set<string>();
  for(const input of inputs){
    const code=normalizePersonalCode(input);
    if(!code)throw Error('Per ogni giocatore scegli una lettera e quattro numeri, per esempio A1234.');
    if(seen.has(code))throw Error('Due giocatori hanno scelto lo stesso codice. Scegli codici diversi.');
    seen.add(code);codes.push(code);
  }
  return codes;
}
export function normalizeRecoveryCode(input:string):string|null{
  const code=input.trim();
  return normalizePersonalCode(code)??(/^[a-fA-F0-9]{32}$/.test(code)?code.toLowerCase():null);
}
export async function prepareRoster(campaign:string,names:readonly string[],chosen?:readonly string[]):Promise<{checkpoint:Durable;codes:readonly Readonly<{playerId:string;code:string}>[]}>{
  if(names.length<3||names.length>12)throw Error('3–12 players required');
  if(chosen&&chosen.length!==names.length)throw Error('Serve un codice per ogni giocatore.');
  const checked=chosen?chosenPersonalCodes(chosen):undefined;
  const players:DurablePlayer[]=[],codes:{playerId:string;code:string}[]=[];
  for(const [i,n] of names.entries()){
    const name=playerName(n),playerId=crypto.randomUUID(),code=checked?.[i]??hex(crypto.getRandomValues(new Uint8Array(16)));
    players.push({playerId,name,verifier:await verifier(campaign,playerId,code)});
    codes.push(Object.freeze({playerId,code}));
  }
  return {checkpoint:await genesisRoster(campaign,players),codes:Object.freeze(codes)};
}
export async function verifyRecovery(c:Durable,playerId:string,code:string):Promise<boolean>{
  if(!isPlayerId(playerId)||typeof code!=='string')return false;
  const normalized=normalizeRecoveryCode(code);if(!normalized)return false;
  const player=c.players?.find(p=>p.playerId===playerId);
  return !!player&&await verifier(c.campaignId,playerId,normalized)===player.verifier;
}
