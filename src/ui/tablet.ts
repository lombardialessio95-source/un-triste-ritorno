import { initial, apply, project } from '../core/engine.js';
import { command } from '../core/schema.js';
import { encode } from '../saves/checkpoint.js';
let state = initial(crypto.randomUUID());
const view = document.querySelector<HTMLPreElement>('#state')!;
function render() { view.textContent = JSON.stringify(project(state), null, 2); }
document.querySelector<HTMLButtonElement>('#ping')!.addEventListener('click', () => {
  state = apply(state, 'tablet-demo', command(state.epoch, crypto.randomUUID())).state;
  render();
});
document.querySelector<HTMLButtonElement>('#snapshot')!.addEventListener('click', () => {
  document.querySelector<HTMLPreElement>('#json')!.textContent = encode(state);
});
render();

import {createRoom,decide,revoke,roomRoot,entryStatus,type Admission,type JoinRequest,type Transport} from '../network/rooms.js';
const create=document.querySelector<HTMLButtonElement>('#create-room')!;
const roomCodeView=document.querySelector<HTMLElement>('#room-code')!;
const statusView=document.querySelector<HTMLElement>('#room-status')!;
const roster=document.querySelector<HTMLElement>('#roster')!;
let transport:Transport|undefined,code:string|undefined,busy=false,closed=false;
let requests:Record<string,JoinRequest>={},admissions:Record<string,Admission>={},members:Record<string,boolean>={};
const off:(()=>void)[]=[];
function err(e:unknown){statusView.textContent=String(e);}
function drawRoster(){
  roster.replaceChildren();
  for(const [uid,request] of Object.entries(requests)){
    const d=admissions[uid]??null,st=entryStatus(d,members[uid]===true);
    const li=document.createElement('li'),label=document.createElement('span');
    label.textContent=request.name+' — '+({pending:'in attesa',accepted:'autorizzato',rejected:'rifiutato',revoked:'revocato'}[st])+(d?.status==='accepted'?' — '+d.playerId:'');
    li.dataset.status=st;li.append(label);
    const action=(title:string,fn:()=>Promise<unknown>)=>{const b=document.createElement('button');b.textContent=title;b.disabled=busy;b.addEventListener('click',async()=>{if(busy)return;busy=true;drawRoster();try{await fn();statusView.textContent='Operazione confermata';}catch(e){err(e);}finally{busy=false;drawRoster();}});li.append(b);};
    if(st==='pending'){action('Accetta',()=>decide(transport!,code!,uid,true));action('Rifiuta',()=>decide(transport!,code!,uid,false));}
    if(st==='accepted')action('Revoca',()=>revoke(transport!,code!,uid));
    roster.append(li);
  }
  document.querySelector<HTMLElement>('#player-count')!.textContent=String(Object.values(members).filter(x=>x===true).length);
}
create.addEventListener('click',async()=>{
  if(busy||code||closed)return;busy=true;create.disabled=true;statusView.textContent='Creazione…';
  try{
    if(!transport){const {openEmulator}=await import('../network/firebase-sdk.mjs');transport=await openEmulator('tablet');}
    code=await createRoom(transport,state.epoch);roomCodeView.textContent=code;statusView.textContent='Stanza creata';
    const root=roomRoot(code);
    off.push(transport.subscribe(root+'/requests',v=>{requests=(v??{}) as Record<string,JoinRequest>;drawRoster();},err),
      transport.subscribe(root+'/admissions',v=>{admissions=(v??{}) as Record<string,Admission>;drawRoster();},err),
      transport.subscribe(root+'/members',v=>{members=(v??{}) as Record<string,boolean>;drawRoster();},err));
  }catch(e){err(e);create.disabled=!!code;}finally{busy=false;drawRoster();}
});
window.addEventListener('pagehide',()=>{closed=true;off.splice(0).forEach(f=>f());void transport?.close();},{once:true});
