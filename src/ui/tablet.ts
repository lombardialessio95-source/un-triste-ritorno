import {SessionCoordinator,createSessionRoom,type Phase} from '../network/session.js';
import {ConnectionPresence} from '../network/presence.js';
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
let session:SessionCoordinator|undefined,presence:ConnectionPresence|undefined;
const sessionView=document.querySelector<HTMLElement>('#session-state'),timerView=document.querySelector<HTMLElement>('#active-timer');
const begin=document.querySelector<HTMLButtonElement>('#begin-session'),end=document.querySelector<HTMLButtonElement>('#end-session'),retrySession=document.querySelector<HTMLButtonElement>('#retry-session');
let timer:ReturnType<typeof setTimeout>|undefined,lastPhase:Phase|undefined;
function drawSession(phase:Phase,remaining:number,detail:string){
 if(!scope.active||!sessionView)return;
 const label=({waiting:'Attesa iniziale',active:'Attiva',suspended:'Sospesa',aligning:'Riallineamento',terminated:'Terminata'}[phase]);
 const message=label+(detail?' — '+detail:'');if(sessionView.textContent!==message)sessionView.textContent=message;
 const time=Math.ceil(remaining/1000)+' s';if(timerView&&timerView.textContent!==time)timerView.textContent=time;
 if(lastPhase!==phase){lastPhase=phase;drawRoster();if(phase==='terminated'){presence?.close();void scope.close();}}
 if(begin)begin.disabled=phase!=='waiting'||!presence?.current;
 if(end)end.disabled=phase==='waiting'||phase==='terminated';
 if(retrySession)retrySession.disabled=phase==='waiting'||phase==='active'||phase==='terminated';
 if(phase==='active'&&remaining>0&&timer===undefined&&session){const generation=session.timer.generation;const handle=setTimeout(()=>{if(timer!==handle||!scope.active||session?.timer.generation!==generation)return;timer=undefined;session.tick(generation);},1000);timer=handle;}
 else if(phase!=='active'&&timer!==undefined){clearTimeout(timer);timer=undefined;}
}
begin?.addEventListener('click',()=>{if(scope.active)void session?.begin().catch(err);});
end?.addEventListener('click',()=>{if(scope.active)void session?.terminate().catch(err);});
retrySession?.addEventListener('click',()=>{if(scope.active){if(presence&&!presence.connected&&document.visibilityState==='visible')presence.availability(true);session?.retry();}});
function availability(visible:boolean){if(!scope.active||!presence)return;presence.availability(visible);}
document.addEventListener('visibilitychange',()=>availability(document.visibilityState==='visible'));
document.addEventListener('freeze',()=>availability(false));document.addEventListener('resume',()=>availability(document.visibilityState==='visible'));
const syncView=document.querySelector<HTMLElement>('#sync-state')!,syncStatus=document.querySelector<HTMLElement>('#sync-status')!,retrySync=document.querySelector<HTMLButtonElement>('#retry-sync')!;
retrySync.addEventListener('click',()=>{if(scope.active&&sync?.phase==='uncertain'){if(session)session.retry();else void sync.retry().catch(err);}});
let requests:Record<string,JoinRequest>={},admissions:Record<string,Admission>={},members:Record<string,boolean>={};
function err(e:unknown){if(scope.active)statusView.textContent=String(e);}
function drawRoster(){
  if(!scope.active)return;roster.replaceChildren();
  for(const [uid,request] of Object.entries(requests)){
    const d=admissions[uid]??null,st=entryStatus(d,members[uid]===true);
    const li=document.createElement('li'),label=document.createElement('span');
    label.textContent=request.name+' — '+({pending:'in attesa',accepted:'autorizzato',rejected:'rifiutato',revoked:'revocato'}[st])+(d?.status==='accepted'?' — '+d.playerId:'');
    li.dataset.status=st;li.append(label);
    const action=(title:string,fn:()=>Promise<unknown>)=>{const b=document.createElement('button');b.textContent=title;b.disabled=busy||sync?.phase==='uncertain'||sync?.phase==='processing'||!!session&&(session.termination!=='none'||session.phase!=='waiting'&&title!=='Revoca');b.addEventListener('click',async()=>{
      if(!scope.active||busy||!transport||!code||sync?.phase==='uncertain'||sync?.phase==='processing'||!!session&&session.phase!=='waiting'&&title!=='Revoca')return;busy=true;drawRoster();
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
    scope.ensure();const roomEpoch=crypto.randomUUID();const created=await (sessionView?createSessionRoom(transport,roomEpoch):createRoom(transport,roomEpoch));scope.ensure();
    code=created;roomCodeView.textContent=code;statusView.textContent='Stanza creata';
    const root=roomRoot(code);
    transport.subscribe(root+'/requests',v=>{requests=(v??{}) as Record<string,JoinRequest>;drawRoster();},err);
    transport.subscribe(root+'/admissions',v=>{admissions=(v??{}) as Record<string,Admission>;drawRoster();},err);
    if(!sessionView)transport.subscribe(root+'/members',v=>{members=(v??{}) as Record<string,boolean>;drawRoster();},err);
    sync=new RoomSequencer(transport,code,roomEpoch,(s,status)=>{
      if(!scope.active)return;
      const rendered=JSON.stringify(project(s),null,2);if(syncView.textContent!==rendered)syncView.textContent=rendered;
      const label=({ready:'Sincronizzato',processing:'Elaborazione PING',uncertain:'Esito incerto: elaborazione bloccata',stopped:'Chiuso'}[status]);
      if(syncStatus.textContent!==label){syncStatus.textContent=label;drawRoster();}
      retrySync.disabled=status!=='uncertain';if(status==='uncertain')session?.syncUncertain();
    },()=>scope.active);
    syncView.textContent=JSON.stringify(project(sync.snapshot),null,2);syncStatus.textContent='Sincronizzato';
    if(sessionView){session=new SessionCoordinator(transport,code,roomEpoch,sync,drawSession,5000,m=>{members=m;drawRoster();});session.startListening();presence=new ConnectionPresence(transport,root,id=>{session?.localConnection(id);if(begin)begin.disabled=!id||session?.phase!=='waiting';},e=>session?.connectionError(e),5000,true);presence.start();if(document.visibilityState!=='visible')presence.availability(false);drawSession('waiting',session.timer.remaining,'');}
    sync.start();
  }catch(e){err(e);if(scope.active)create.disabled=!!code;}finally{busy=false;if(scope.active)drawRoster();}
});
function freezePage(){
  session?.close();presence?.close();sync?.close();if(timer!==undefined)clearTimeout(timer);timer=undefined;void scope.close();if(sessionView)sessionView.textContent='Terminata localmente; recupero non disponibile';if(timerView)timerView.textContent='';syncView.textContent='';syncStatus.textContent='Chiuso';requests={};admissions={};members={};code=undefined;
  roster.replaceChildren();roomCodeView.textContent='';count.textContent='0';
  view.textContent='';document.querySelector<HTMLElement>('#json')!.textContent='';
  document.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);
  statusView.textContent='Pagina chiusa. Ricaricare per una nuova sessione; la stanza precedente non viene recuperata.';
}
window.addEventListener('pagehide',freezePage);
window.addEventListener('pageshow',event=>{if(event.persisted||!scope.active)freezePage();});
