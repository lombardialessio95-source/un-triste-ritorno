import {PhoneReadiness} from '../network/readiness.js';
import {reconcileIntent} from '../network/intent.js';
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
const sessionView=document.querySelector<HTMLElement>('#session-state');
let readiness:PhoneReadiness|undefined,sendTransport:Transport|undefined,pendingFence:string|undefined;
const retryPresence=document.querySelector<HTMLButtonElement>('#retry-presence');
retryPresence?.addEventListener('click',()=>{if(scope.active&&document.visibilityState==='visible')readiness?.availability(true);});
function sessionAllows(){return !sessionView||!!readiness?.canSend;}
function available(visible:boolean){if(scope.active)readiness?.availability(visible);}
document.addEventListener('visibilitychange',()=>available(document.visibilityState==='visible'));document.addEventListener('freeze',()=>available(false));document.addEventListener('resume',()=>available(document.visibilityState==='visible'));
let listenerGeneration=0,listenerFailed=false,terminal:Receipt|undefined;
let publicCounter:number|undefined,privateNotice:string|undefined;
const alignment=document.querySelector<HTMLElement>('#projection-status')!;
function refreshSend(){send.disabled=!scope.active||!member||admission?.status!=='accepted'||!liveEpoch||sending||dataFailed||statusFailed||!sessionAllows();send.textContent=pending?'Ripeti stesso PING':'Invia PING';}
function renderAlignment(){
  if(!terminal){alignment.textContent='';return;}
  if(terminal.status==='rejected'){alignment.textContent='Azione rifiutata; nessun incremento per questo PING';return;}
  const publicOK=liveEpoch===terminal.epoch&&publicCounter!==undefined&&publicCounter>=terminal.counter;
  const privateOK=privateNotice===terminal.notice;
  alignment.textContent=publicOK&&privateOK?'Proiezioni riallineate':'Azione confermata; proiezioni non ancora verificate o successive';
}
let endingPhone=false;
async function finishPhone(sessionEpoch:string){
 if(endingPhone||!scope.active||!transport||!code)return;endingPhone=true;
 const t=transport,c=pending,room=code,generation=dataGeneration,source=readiness,receiptGeneration=listenerGeneration;
 const playerId=admission?.status==='accepted'?admission.playerId:undefined;
 const current=()=>scope.active&&dataGeneration===generation&&member&&admission?.status==='accepted'&&admission.playerId===playerId&&
  !statusFailed&&!dataFailed&&listenerGeneration===receiptGeneration&&pending===c&&transport===t&&code===room&&readiness===source&&
  c!==undefined&&c.epoch===sessionEpoch&&liveEpoch===sessionEpoch;
 if(c&&current()){
  let received:unknown;
  try{received=await readAuthoritative(t,receiptPath(room,t.uid,c.id),5000,scope.signal);}catch{}
  // A read already authorized at the server may complete after local revocation.
  // Never repopulate invalidated UI; keep the original intention and run cleanup.
  if(current()){
   acceptTerminal(received,c);
   if(current())receiptView.textContent='Sessione terminata; intenzione senza ricevuta verificata';
  }
 }
 if(!scope.active)return;stopReceipt();dataOff.splice(0).forEach(f=>f());statusOff.splice(0).forEach(f=>f());void scope.close();refreshSend();if(retryPresence)retryPresence.disabled=true;
}
function stopReceipt(){listenerGeneration++;const stop=receiptOff;receiptOff=undefined;stop?.();}
function clearReceipt(){
  stopReceipt();readiness?.close();readiness=undefined;sendTransport=undefined;if(!scope.active)pending=undefined;
  liveEpoch=undefined;publicCounter=undefined;privateNotice=undefined;terminal=undefined;sending=false;listenerFailed=false;
  receiptView.textContent='';alignment.textContent='';refreshSend();
}
function acceptTerminal(v:unknown,c:Command){
 if(!isReceipt(v)||v.id!==c.id||v.epoch!==c.epoch||pending!==c)return;
 terminal=v;receiptView.textContent=(v.status==='accepted'?'Accettato':'Rifiutato')+' — '+v.reason+' — '+v.id;
 pending=undefined;pendingFence=undefined;stopReceipt();listenerFailed=false;renderAlignment();refreshSend();
}
send.addEventListener('click',async()=>{
  if(send.disabled||!scope.active||!transport||!code||!liveEpoch)return;
  const generation=dataGeneration,t=transport,room=code,wasPending=!!pending;
  if(!pending){pending=newPing(liveEpoch);pendingFence=readiness?.generation;terminal=undefined;renderAlignment();receiptView.textContent='In attesa di ricevuta';}
  const c=pending;
  const current=()=>scope.active&&generation===dataGeneration&&pending===c&&member&&!statusFailed&&!dataFailed;
  const receive=(v:unknown)=>{
    if(!current()||!isReceipt(v)||v.id!==c.id||v.epoch!==c.epoch)return;
    acceptTerminal(v,c);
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
    const result=await sendPing(sendTransport??t,room,c,5000,()=>current()&&sessionAllows(),scope.signal);
    if(!current())return;
    if(result==='denied'){receiptView.textContent='Invio rifiutato';pending=undefined;pendingFence=undefined;stopReceipt();}
    else if(!listenerFailed)receiptView.textContent=({queued:'In attesa di ricevuta',repeat:'Ripetizione dello stesso comando: in attesa di ricevuta',uncertain:'Esito incerto: ripetere lo stesso comando'}[result]);
  }catch(e){if(current())receiptView.textContent='Esito incerto: '+String(e);}
  finally{if(scope.active&&generation===dataGeneration){sending=false;refreshSend();readiness?.kick();}}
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
    if(sessionView&&current()&&admission?.status==='accepted'&&!readiness){
      const t=transport,room=code,uid=t.uid;
      // Immutable companion generation written atomically with the unchanged F0-C command.
      sendTransport={...t,write:(path,value)=>{
        if(!sessionAllows()||!pendingFence||readiness?.generation!==pendingFence)throw Error('Session paused');
        const c=value as Command;return t.update(root,{['commands/'+uid+'/'+c.id]:c,['submissionFences/'+uid+'/'+c.id]:pendingFence});
      }};
      readiness=new PhoneReadiness(t,room,admission.playerId,async s=>{
        if(!current())return false;
        if(!pending)return true;
        const c=pending;
        try{
          const result=await reconcileIntent(t,room,c,pendingFence,s,()=>current()&&pending===c,scope.signal);
          if(!current())return false;
          // A listener may already have consumed the receipt while authoritative reads ran.
          if(pending!==c)return !pending;
          if(result.kind==='terminal'){acceptTerminal(result.receipt,c);return !pending;}
          if(result.kind==='queued')return true;
          if(result.kind==='not-queued'){
            pending=undefined;pendingFence=undefined;stopReceipt();receiptView.textContent='Invio precedente non accodato: generazione chiusa';return true;
          }
          return false;
        }catch{return false;}
      },(pub,priv)=>{if(current()){show(publicView,pub);show(privateView,priv);}},(s,canSend,detail)=>{
        if(!current())return;
        sessionView.textContent=(s?({waiting:'Attesa iniziale',active:canSend?'Attiva':'Attesa riallineamento',suspended:'Sospesa',aligning:'Riallineamento',terminated:'Terminata'}[s.phase]):'Sessione non verificata')+(detail?' — '+detail:'');
        if(retryPresence)retryPresence.disabled=canSend||s?.phase==='terminated';if(s?.phase==='terminated')void finishPhone(s.epoch);
        refreshSend();
      });
      readiness.start();if(document.visibilityState!=='visible')readiness.availability(false);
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
  readiness?.close();void scope.close();clearData();if(sessionView)sessionView.textContent='Terminata localmente';statusOff.splice(0).forEach(f=>f());admission=null;member=false;code=undefined;output.textContent='';
  document.querySelectorAll<HTMLButtonElement|HTMLInputElement>('button,input').forEach(el=>el.disabled=true);
  statusView.textContent='Pagina chiusa. Ricaricare per una nuova sessione; il recupero del posto non è automatico.';
}
window.addEventListener('pagehide',freezePage);
window.addEventListener('pageshow',event=>{if(event.persisted||!scope.active)freezePage();});
