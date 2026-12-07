import {TabletLab,ReceiptView} from './recovery.mjs';
const $=id=>document.getElementById(id);
let lab, checkpoint, samples, request, tag=0, ping=0, lastOldCommand=null, finishReceipt=null;
const receiptView=new ReceiptView();
const newUid=seat=>seat==='p1'?'replacement':'replacement-'+seat;
function board() {
  const view=lab.publicView(), labels={active:'attiva',paused:'sospesa',aligning:'riallineamento'};
  $('board').textContent=`Partita ${labels[view.phase]} · ${view.playerCount} posti · ${view.effects} azioni consolidate`;
}
function clearEntry() { $('code').value='';$('code').disabled=true;$('apply').disabled=true;request=null; }
function message(t) {$('status').textContent=t;}
async function start() {
  const mark=++tag, next=new TabletLab(Number($('size').value));
  const localSamples=new Map(), seats=next.publicView().playerCount;
  for(let i=1;i<=seats;i++) await next.issueFixture('p'+i,code=>localSamples.set('p'+i,code));
  const localCheckpoint=await next.checkpointFixture();
  if (tag!==mark) return;
  lab=next;samples=localSamples;checkpoint=localCheckpoint;clearEntry();ping=0;lastOldCommand=null;
  receiptView.invalidate();finishReceipt?.();$('receipt').textContent='';
  $('seat').replaceChildren(...Array.from({length:seats},(_,i)=>new Option('Posto '+(i+1),'p'+(i+1))));
  $('phone').textContent='';message('Partita dimostrativa inizializzata.');board();
}
function pair() {
  const seat=$('seat').value,result=lab.pair(newUid(seat));
  request=result.ticket?lab.request(result.ticket,seat):null;
  $('code').disabled=!request;$('apply').disabled=!request;
  message(request?'Telefono sostitutivo abbinato.':'Abbinamento non disponibile.');
}
async function recover(secret) {
  const mark=tag,current=lab,attempt=request;
  if (!attempt) {message('Abbina prima il telefono sostitutivo.');return;}
  const permit=await current.authorize(attempt,secret);
  if (tag!==mark||lab!==current||request!==attempt) return;
  if (!permit) {message('Recupero non autorizzato.');return;}
  const result=current.transfer(permit);
  if(result.status==='committed'&&attempt.playerId==='p1') {receiptView.invalidate();$('receipt').textContent='';}
  clearEntry();$('phone').textContent='';board();
  message(result.status==='committed'?'Posto trasferito. In attesa del riallineamento.':'Trasferimento non confermato.');
}
$('restart').addEventListener('click',start);
$('ping').addEventListener('click',()=>{
  const uid=lab.privateView('replacement')?'replacement':'phone1',scope=lab.privateView(uid),id='demo-'+(++ping);
  lab.enqueue(scope,id);if(lab.commit(scope,id).status==='committed'&&uid==='phone1') lastOldCommand=id;board();
});
$('pause').addEventListener('click',()=>{lab.disconnect(lab.privateView('replacement')?'replacement':'phone1');clearEntry();board();message('Caduta simulata. Nessun nuovo effetto durante la pausa.');});
$('prepare').addEventListener('click',pair);
$('recover').addEventListener('submit',async e=>{e.preventDefault();const secret=$('code').value;$('code').value='';await recover(secret);});
$('fixture').addEventListener('click',()=>recover(samples.get(request?.playerId)));
$('align').addEventListener('click',()=>{
  const p=lab.publicView();
  for (const uid of [...Array.from({length:p.playerCount},(_,i)=>'phone'+(i+1)),...Array.from({length:p.playerCount},(_,i)=>newUid('p'+(i+1)))]) {
    const view=lab.privateView(uid);
    if(view) lab.ack(view,view.barrier,view.revision);
  }
  message(lab.resume()?'Tutti i partecipanti attesi sono allineati.':'Mancano conferme dei partecipanti attesi.');board();
});
$('live').addEventListener('click',()=>{lab.pause();clearEntry();board();message('La RAM resta intatta. Attendo le conferme correnti.');});
$('cold').addEventListener('click',async ()=>{
  const mark=++tag;
  clearEntry(); $('phone').textContent='';receiptView.invalidate();finishReceipt?.();$('receipt').textContent='';lastOldCommand=null;
  const r=await TabletLab.coldStart(checkpoint);
  if(mark!==tag) return;
  if(r.lab) {lab=r.lab;board(); message('Ripresa dal checkpoint iniziale con una nuova epoca e senza vecchie autorizzazioni.');}
  else {message('Checkpoint non valido: ripresa bloccata.');}
});
for (const [id,uid] of [['old','phone1'],['new','replacement']]) $(id).addEventListener('click',()=>{
  const view=lab.privateView(uid);
  $('phone').textContent=view?`Accesso autorizzato al posto ${view.playerId}. I dettagli riservati non sono mostrati in questa plancia.`:'Accesso negato.';
});
$('seat').addEventListener('change',clearEntry);
$('read-receipt').addEventListener('click',async ()=>{
  if(finishReceipt) return;
  const scope=lab.privateView('phone1'), source=lab, command=lastOldCommand;
  if(!scope||!command){$('receipt').textContent='Nessuna ricevuta autorizzata.';return;}
  const value=lab.terminalReceipt(scope,command), delayed=new Promise(resolve=>{
    finishReceipt=()=>{finishReceipt=null;resolve(value);};
  });
  receiptView.enable(scope);receiptView.intend(command);
  $('receipt').textContent='Lettura in corso…';
  const ok=await receiptView.verify(()=>delayed,s=>lab===source&&lab.privateView(s.uid)?.generation===s.generation);
  if(ok)$('receipt').textContent=receiptView.state().receipt.status==='committed'?'Ricevuta confermata.':'Ricevuta non verificata.';
});
$('deliver-receipt').addEventListener('click',()=>finishReceipt?.());
window.addEventListener('pagehide',()=>{receiptView.invalidate();finishReceipt?.();$('receipt').textContent='';});
await start();
