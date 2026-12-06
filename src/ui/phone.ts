import { command } from '../core/schema.js';
const epoch = document.querySelector<HTMLInputElement>('#epoch')!;
const output = document.querySelector<HTMLPreElement>('#output')!;
document.querySelector<HTMLButtonElement>('#prepare')!.addEventListener('click', () => {
  try { output.textContent = JSON.stringify(command(epoch.value.trim(), crypto.randomUUID()), null, 2); }
  catch { output.textContent = 'Epoca non valida.'; }
});

import {normalizeCode,playerName,roomRoot,requestJoin,entryStatus,type Admission,type Transport} from '../network/rooms.js';
const join=document.querySelector<HTMLButtonElement>('#join-room')!;
const codeInput=document.querySelector<HTMLInputElement>('#join-code')!;
const nameInput=document.querySelector<HTMLInputElement>('#player-name')!;
const statusView=document.querySelector<HTMLElement>('#join-status')!;
const playerView=document.querySelector<HTMLElement>('#player-id')!;
const publicView=document.querySelector<HTMLElement>('#room-public')!;
const privateView=document.querySelector<HTMLElement>('#room-private')!;
let transport:Transport|undefined,code:string|undefined,busy=false,closed=false;
let admission:Admission|null=null,member=false,gotDecision=false,gotMember=false;
const off:(()=>void)[]=[],dataOff:(()=>void)[]=[];
function clearData(){dataOff.splice(0).forEach(f=>f());publicView.textContent='';privateView.textContent='';}
function fail(e:unknown){clearData();statusView.textContent=String(e);}
function renderJoin(){
  if(!gotDecision||!gotMember||closed)return;
  const st=entryStatus(admission,member);
  statusView.textContent=({pending:'In attesa di autorizzazione',accepted:'Autorizzato',rejected:'Richiesta rifiutata',revoked:'Accesso revocato'}[st]);
  playerView.textContent=st==='accepted'&&admission?.status==='accepted'?admission.playerId:'';
  if(st!=='accepted'){clearData();return;}
  if(dataOff.length||!transport||!code)return;
  const root=roomRoot(code);
  const show=(el:HTMLElement,v:unknown)=>{if(member&&admission?.status==='accepted')el.textContent=JSON.stringify(v,null,2)??'';};
  dataOff.push(transport.subscribe(root+'/public',v=>show(publicView,v),fail),transport.subscribe(root+'/private/'+transport.uid,v=>show(privateView,v),fail));
}
join.addEventListener('click',async()=>{
  if(busy||code||closed)return;busy=true;join.disabled=true;statusView.textContent='Invio…';
  try{
    const c=normalizeCode(codeInput.value),name=playerName(nameInput.value);
    if(!transport){const {openEmulator}=await import('../network/firebase-sdk.mjs');transport=await openEmulator('phone');}
    await requestJoin(transport,c,name);code=c;codeInput.disabled=true;nameInput.disabled=true;
    const root=roomRoot(c),uid=transport.uid;
    off.push(transport.subscribe(root+'/admissions/'+uid,v=>{admission=v as Admission|null;gotDecision=true;renderJoin();},fail),
      transport.subscribe(root+'/members/'+uid,v=>{member=v===true;gotMember=true;renderJoin();},fail));
  }catch(e){fail(e);join.disabled=!!code;}finally{busy=false;}
});
window.addEventListener('pagehide',()=>{closed=true;clearData();off.splice(0).forEach(f=>f());void transport?.close();},{once:true});
