import {PageLifetime} from './lifecycle.js';
import {RoomSequencer} from '../network/sequencer.js';
import {initial, apply, project} from '../core/engine.js';
import {command} from '../core/schema.js';
import {encode} from '../saves/checkpoint.js';
import {createRoom,decide,revoke,roomRoot,entryStatus,type Admission,type JoinRequest,type Transport} from '../network/rooms.js';
const scope=new PageLifetime();
let state=initial(crypto.randomUUID());
const view=document.querySelector<HTMLPreElement>('#state')!;
function render(){if(scope.active)view.textContent=JSON.stringify(project(state),null,2);}
document.querySelector<HTMLButtonElement>('#ping')!.addEventListener('click',()=>{
  if(!scope.active)return;state=apply(state,'tablet-demo',command(state.epoch,crypto.randomUUID())).state;render();
});
document.querySelector<HTMLButtonElement>('#snapshot')!.addEventListener('click',()=>{
  if(scope.active)document.querySelector<HTMLPreElement>('#json')!.textContent=encode(state);
});
render();
const create=document.querySelector<HTMLButtonElement>('#create-room')!;
const roomCodeView=document.querySelector<HTMLElement>('#room-code')!;
const statusView=document.querySelector<HTMLElement>('#room-status')!;
const roster=document.querySelector<HTMLElement>('#roster')!;
const count=document.querySelector<HTMLElement>('#player-count')!;
let transport:Transport|undefined,code:string|undefined,busy=false;
let sync:RoomSequencer|undefined;
const syncView=document.querySelector<HTMLElement>('#sync-state')!,syncStatus=document.querySelector<HTMLElement>('#sync-status')!,retrySync=document.querySelector<HTMLButtonElement>('#retry-sync')!;
retrySync.addEventListener('click',()=>{if(scope.active&&sync?.phase==='uncertain')void sync.retry().catch(err);});
let requests:Record<string,JoinRequest>={},admissions:Record<string,Admission>={},members:Record<string,boolean>={};
function err(e:unknown){if(scope.active)statusView.textContent=String(e);}
function drawRoster(){
  if(!scope.active)return;roster.replaceChildren();
  for(const [uid,request] of Object.entries(requests)){
    const d=admissions[uid]??null,st=entryStatus(d,members[uid]===true);
    const li=document.createElement('li'),label=document.createElement('span');
    label.textContent=request.name+' — '+({pending:'in attesa',accepted:'autorizzato',rejected:'rifiutato',revoked:'revocato'}[st])+(d?.status==='accepted'?' — '+d.playerId:'');
    li.dataset.status=st;li.append(label);
    const action=(title:string,fn:()=>Promise<unknown>)=>{const b=document.createElement('button');b.textContent=title;b.disabled=busy||sync?.phase==='uncertain'||sync?.phase==='processing';b.addEventListener('click',async()=>{
      if(!scope.active||busy||!transport||!code||sync?.phase==='uncertain'||sync?.phase==='processing')return;busy=true;drawRoster();
      try{await fn();if(scope.active)statusView.textContent='Operazione confermata';}
      catch(e){err(e);}finally{busy=false;if(scope.active)drawRoster();}
    });li.append(b);};
    if(st==='pending'){action('Accetta',()=>decide(transport!,code!,uid,true));action('Rifiuta',()=>decide(transport!,code!,uid,false));}
    if(st==='accepted')action('Revoca',()=>revoke(transport!,code!,uid));
    roster.append(li);
  }
  count.textContent=String(Object.values(members).filter(x=>x===true).length);
}
create.addEventListener('click',async()=>{
  if(!scope.active||busy||code)return;busy=true;create.disabled=true;statusView.textContent='Creazione…';
  try{
    if(!transport)transport=await scope.open(()=>import('../network/firebase-sdk.mjs'),'tablet');
    scope.ensure();const roomEpoch=crypto.randomUUID();const created=await createRoom(transport,roomEpoch);scope.ensure();
    code=created;roomCodeView.textContent=code;statusView.textContent='Stanza creata';
    const root=roomRoot(code);
    transport.subscribe(root+'/requests',v=>{requests=(v??{}) as Record<string,JoinRequest>;drawRoster();},err);
    transport.subscribe(root+'/admissions',v=>{admissions=(v??{}) as Record<string,Admission>;drawRoster();},err);
    transport.subscribe(root+'/members',v=>{members=(v??{}) as Record<string,boolean>;drawRoster();},err);
    sync=new RoomSequencer(transport,code,roomEpoch,(s,status)=>{
      if(!scope.active)return;
      const rendered=JSON.stringify(project(s),null,2);if(syncView.textContent!==rendered)syncView.textContent=rendered;
      const label=({ready:'Sincronizzato',processing:'Elaborazione PING',uncertain:'Esito incerto: elaborazione bloccata',stopped:'Chiuso'}[status]);
      if(syncStatus.textContent!==label){syncStatus.textContent=label;drawRoster();}
      retrySync.disabled=status!=='uncertain';
    },()=>scope.active);
    syncView.textContent=JSON.stringify(project(sync.snapshot),null,2);syncStatus.textContent='Sincronizzato';sync.start();
  }catch(e){err(e);if(scope.active)create.disabled=!!code;}finally{busy=false;if(scope.active)drawRoster();}
});
function freezePage(){
  sync?.close();void scope.close();syncView.textContent='';syncStatus.textContent='Chiuso';requests={};admissions={};members={};code=undefined;
  roster.replaceChildren();roomCodeView.textContent='';count.textContent='0';
  view.textContent='';document.querySelector<HTMLElement>('#json')!.textContent='';
  document.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);
  statusView.textContent='Pagina chiusa. Ricaricare per una nuova sessione; la stanza precedente non viene recuperata.';
}
window.addEventListener('pagehide',freezePage);
window.addEventListener('pageshow',event=>{if(event.persisted||!scope.active)freezePage();});
