import {PageLifetime} from './lifecycle.js';
import {command} from '../core/schema.js';
import {normalizeCode,playerName,roomRoot,requestJoin,entryStatus,type Admission,type Transport} from '../network/rooms.js';
const scope=new PageLifetime();
const epoch=document.querySelector<HTMLInputElement>('#epoch')!;
const output=document.querySelector<HTMLPreElement>('#output')!;
document.querySelector<HTMLButtonElement>('#prepare')!.addEventListener('click',()=>{
  if(!scope.active)return;
  try{output.textContent=JSON.stringify(command(epoch.value.trim(),crypto.randomUUID()),null,2);}
  catch{output.textContent='Epoca non valida.';}
});
const join=document.querySelector<HTMLButtonElement>('#join-room')!;
const codeInput=document.querySelector<HTMLInputElement>('#join-code')!;
const nameInput=document.querySelector<HTMLInputElement>('#player-name')!;
const statusView=document.querySelector<HTMLElement>('#join-status')!;
const playerView=document.querySelector<HTMLElement>('#player-id')!;
const publicView=document.querySelector<HTMLElement>('#room-public')!;
const privateView=document.querySelector<HTMLElement>('#room-private')!;
let transport:Transport|undefined,code:string|undefined,busy=false;
let admission:Admission|null=null,member=false,gotDecision=false,gotMember=false;
let dataGeneration=0,dataFailed=false,statusFailed=false,attaching=false;
const dataOff:(()=>void)[]=[],statusOff:(()=>void)[]=[];
function clearData(){dataGeneration++;dataOff.splice(0).forEach(f=>f());publicView.textContent='';privateView.textContent='';playerView.textContent='';}
function fail(e:unknown){if(!scope.active)return;clearData();statusView.textContent=String(e);}
function failStatus(e:unknown){if(!scope.active)return;statusFailed=true;statusOff.splice(0).forEach(f=>f());fail(e);}
function renderJoin(){
  if(!scope.active||statusFailed||!gotDecision||!gotMember)return;
  const st=entryStatus(admission,member);
  if(st==='accepted'&&dataFailed){clearData();return;}
  statusView.textContent=({pending:'In attesa di autorizzazione',accepted:'Autorizzato',rejected:'Richiesta rifiutata',revoked:'Accesso revocato'}[st]);
  if(st!=='accepted'){clearData();return;}
  playerView.textContent=admission?.status==='accepted'?admission.playerId:'';
  if(dataOff.length||attaching||!transport||!code)return;
  const root=roomRoot(code),generation=dataGeneration;
  const current=()=>scope.active&&generation===dataGeneration&&member&&admission?.status==='accepted'&&!dataFailed&&!statusFailed;
  const show=(el:HTMLElement,v:unknown)=>{if(current())el.textContent=JSON.stringify(v,null,2)??'';};
  const failed=(e:unknown)=>{if(current()){dataFailed=true;fail(e);}};
  attaching=true;
  try{
    for(const [path,el] of [[root+'/public',publicView],[root+'/private/'+transport.uid,privateView]] as const){
      if(!current())break;
      const stop=transport.subscribe(path,v=>show(el,v),failed);
      if(current())dataOff.push(stop);else stop();
    }
  }catch(e){failed(e);}finally{attaching=false;}
}
join.addEventListener('click',async()=>{
  if(!scope.active||busy||code)return;busy=true;join.disabled=true;statusView.textContent='Invio…';
  try{
    const c=normalizeCode(codeInput.value),name=playerName(nameInput.value);
    if(!transport)transport=await scope.open(()=>import('../network/firebase-sdk.mjs'),'phone');
    scope.ensure();await requestJoin(transport,c,name);scope.ensure();
    code=c;codeInput.disabled=true;nameInput.disabled=true;
    const root=roomRoot(c),uid=transport.uid;
    const a=transport.subscribe(root+'/admissions/'+uid,v=>{admission=v as Admission|null;gotDecision=true;renderJoin();},failStatus);
    if(statusFailed)a();else statusOff.push(a);
    if(!statusFailed){const m=transport.subscribe(root+'/members/'+uid,v=>{member=v===true;gotMember=true;renderJoin();},failStatus);if(statusFailed)m();else statusOff.push(m);}
  }catch(e){if(scope.active){if(code)failStatus(e);else fail(e);join.disabled=!!code;}}finally{busy=false;}
});
function freezePage(){
  void scope.close();clearData();statusOff.splice(0).forEach(f=>f());admission=null;member=false;code=undefined;output.textContent='';
  document.querySelectorAll<HTMLButtonElement|HTMLInputElement>('button,input').forEach(el=>el.disabled=true);
  statusView.textContent='Pagina chiusa. Ricaricare per una nuova sessione; il recupero del posto non è automatico.';
}
window.addEventListener('pagehide',freezePage);
window.addEventListener('pageshow',event=>{if(event.persisted||!scope.active)freezePage();});
