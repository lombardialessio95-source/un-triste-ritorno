import {PageLifetime} from './lifecycle.js';
import {newPing,sendPing,receiptPath,isReceipt,readAuthoritative,type Receipt} from '../network/receipts.js';
import {token,type Command} from '../core/schema.js';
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
const send=document.querySelector<HTMLButtonElement>('#send-ping')!,receiptView=document.querySelector<HTMLElement>('#receipt-status')!;
let liveEpoch:string|undefined,pending:Command|undefined,receiptOff:(()=>void)|undefined,sending=false;
let listenerGeneration=0,listenerFailed=false,terminal:Receipt|undefined;
let publicCounter:number|undefined,privateNotice:string|undefined;
const alignment=document.querySelector<HTMLElement>('#projection-status')!;
function refreshSend(){send.disabled=!scope.active||!member||admission?.status!=='accepted'||!liveEpoch||sending||dataFailed||statusFailed;send.textContent=pending?'Ripeti stesso PING':'Invia PING';}
function renderAlignment(){
  if(!terminal){alignment.textContent='';return;}
  if(terminal.status==='rejected'){alignment.textContent='Azione rifiutata; nessun incremento per questo PING';return;}
  const publicOK=liveEpoch===terminal.epoch&&publicCounter!==undefined&&publicCounter>=terminal.counter;
  const privateOK=privateNotice===terminal.notice;
  alignment.textContent=publicOK&&privateOK?'Proiezioni riallineate':'Azione confermata; proiezioni non ancora verificate o successive';
}
function stopReceipt(){listenerGeneration++;const stop=receiptOff;receiptOff=undefined;stop?.();}
function clearReceipt(){
  stopReceipt();if(!scope.active)pending=undefined;
  liveEpoch=undefined;publicCounter=undefined;privateNotice=undefined;terminal=undefined;sending=false;listenerFailed=false;
  receiptView.textContent='';alignment.textContent='';refreshSend();
}
send.addEventListener('click',async()=>{
  if(send.disabled||!scope.active||!transport||!code||!liveEpoch)return;
  const generation=dataGeneration,t=transport,room=code,wasPending=!!pending;
  if(!pending){pending=newPing(liveEpoch);terminal=undefined;renderAlignment();receiptView.textContent='In attesa di ricevuta';}
  const c=pending;
  const current=()=>scope.active&&generation===dataGeneration&&pending===c&&member&&!statusFailed&&!dataFailed;
  const receive=(v:unknown)=>{
    if(!current()||!isReceipt(v)||v.id!==c.id||v.epoch!==c.epoch)return;
    terminal=v;receiptView.textContent=(v.status==='accepted'?'Accettato':'Rifiutato')+' — '+v.reason+' — '+v.id;
    pending=undefined;stopReceipt();listenerFailed=false;renderAlignment();refreshSend();
  };
  sending=true;refreshSend();
  try{
    if(!receiptOff){
      const version=++listenerGeneration;listenerFailed=false;
      const stop=t.subscribe(receiptPath(room,t.uid,c.id),v=>{if(version===listenerGeneration)receive(v);},e=>{
        if(version===listenerGeneration&&current()){listenerFailed=true;stopReceipt();receiptView.textContent='Esito incerto: '+String(e);}
      });
      if(current()&&version===listenerGeneration)receiptOff=stop;else stop();
    }
    if(!current())return;
    if(wasPending){
      try{receive(await readAuthoritative(t,receiptPath(room,t.uid,c.id),5000,scope.signal));}catch{/* absence/error cannot resolve an intention */}
      if(!current())return;
    }
    const result=await sendPing(t,room,c,5000,current,scope.signal);
    if(!current())return;
    if(result==='denied'){receiptView.textContent='Invio rifiutato';pending=undefined;stopReceipt();}
    else if(!listenerFailed)receiptView.textContent=({queued:'In attesa di ricevuta',repeat:'Ripetizione dello stesso comando: in attesa di ricevuta',uncertain:'Esito incerto: ripetere lo stesso comando'}[result]);
  }catch(e){if(current())receiptView.textContent='Esito incerto: '+String(e);}
  finally{if(scope.active&&generation===dataGeneration){sending=false;refreshSend();}}
});
const dataOff:(()=>void)[]=[],statusOff:(()=>void)[]=[];
function clearData(){dataGeneration++;clearReceipt();dataOff.splice(0).forEach(f=>f());publicView.textContent='';privateView.textContent='';playerView.textContent='';}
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
  const show=(el:HTMLElement,v:unknown)=>{if(current()){const rendered=JSON.stringify(v,null,2)??'';if(el.textContent!==rendered)el.textContent=rendered;if(el===publicView){const p=v as {epoch?:unknown;counter?:unknown}|null;liveEpoch=token(p?.epoch)?p.epoch:undefined;publicCounter=typeof p?.counter==='number'?p.counter:undefined;refreshSend();}else if(el===privateView){const n=(v as {notice?:unknown}|null)?.notice;privateNotice=typeof n==='string'?n:undefined;}renderAlignment();}};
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
