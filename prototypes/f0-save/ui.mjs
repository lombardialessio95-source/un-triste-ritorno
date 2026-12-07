import {examine,LIMIT,publicSummary,fail} from './schema.mjs';
import {synthetic} from './fixture.mjs';
import {openSaves,localSaves,startSession} from './store.mjs';

const $=id=>document.getElementById(id);
let saves, current, session, candidate, picked, busy=false;
let unavailable=false, invalidated=false;
const lifetime=new AbortController();
const downloadUrls=new Map();
async function live(promise){
  const value=await promise;
  if(invalidated)fail('storage-invalidated');
  return value;
}
function clearSession(){
  session?.close();session=null;candidate=null;picked=null;$('preview').textContent='';
}
function invalidate(reason) {
  if(invalidated)return;
  invalidated=true;unavailable=true;
  clearSession();saves=null;current=null;
  for(const [url,timer] of downloadUrls){clearTimeout(timer);URL.revokeObjectURL(url);}
  downloadUrls.clear();
  window.removeEventListener('pagehide',onHide);
  lifetime.abort();
  status(messages[reason]);
  view();
}
function onHide(){invalidate('storage-invalidated');}
window.addEventListener('pagehide',onHide,{once:true});
// A cached historic DOM must not resurrect the database connection or RAM.
window.addEventListener('pageshow',e=>{if(e.persisted&&invalidated)location.reload();});
function status(s){$('status').textContent=s;}
function view() {
  const local=session?.status();
  $('view').textContent=local
    ? 'Turno in RAM '+local.turn+' · carburante dimostrativo '+local.fuel+' · consolidato '+current?.value?.state.turn
    : current?.value ? 'Ultimo turno disponibile: '+current.value.state.turn+' · generazione '+current.value.generation
      : 'Nessun checkpoint disponibile.';
  const ready=!!saves&&!busy;
  $('new').disabled=!ready||unavailable||!!session||current?.status!=='empty'||!!candidate;
  $('load').disabled=!ready||unavailable||!!session||!current?.value||!!candidate;
  for(const id of ['action','close','pause']) $(id).disabled=!ready||!session||session.paused||!!candidate;
  $('drop').disabled=!ready||!session||!!candidate;
  $('resume').disabled=!ready||!session?.paused||!!candidate;
  $('export').disabled=!ready||!current?.value||!!candidate;
  $('retry').disabled=!ready||!candidate;
  $('import').disabled=!ready||!!session||!!candidate;
  $('confirm').disabled=!ready||!!session||!picked||!!candidate;
}
const messages={
  'quota':'Spazio esaurito. Nessuna copia sana è stata eliminata.',
  'storage-denied':'Archivio non accessibile in questo contesto.',
  'storage-abort':'Scrittura non completata. La copia precedente è rimasta disponibile.',
  'storage-blocked':'Archivio bloccato da una scheda con una versione diversa.',
  'stale':'Un’altra scheda ha aggiornato il checkpoint. Riapri la sessione dal consolidato.',
  'storage-versionchange':'Versione dell’archivio cambiata. Riapri il laboratorio aggiornato.',
  'storage-invalidated':'Archivio chiuso: la sessione non può proseguire.',
  'outcome-unknown':'Conferma non disponibile. Riconciliare lo stesso candidato, senza ripetere il turno.',
  'no-valid-copy':'Nessuna copia valida. Verifica e importa un backup sintetico.',
  'version-on-device':'Versione più nuova o non supportata già presente: nessuna sovrascrittura.',
  'future-schema':'File creato con una versione futura: nessuna modifica.',
  'digest':'File danneggiato: nessuna modifica.',
  'json':'Il file non è un JSON valido.',
  'too-large':'File troppo grande per il banco.',
  'schema':'Schema o riferimenti non validi: nessuna modifica.',
};
function action(task){return async()=>{
  if(busy||invalidated)return;
  busy=true;view();
  try{await task();}
  catch(e){
    if(e?.code==='stale'&&!invalidated){
      clearSession();
      try{await refresh();}catch{current=null;unavailable=true;}
    }
    // Never let an old completion overwrite the invalidation or echo a payload.
    if(!invalidated)status(messages[e?.code]??'Operazione non completata.');
  }finally{busy=false;view();}
};}
async function refresh(){
  const snapshot=await live(saves.read());
  await live(saves.assertCurrent(snapshot));
  current=snapshot;
  unavailable=false;
  if(current.status==='fallback')status('Copia precedente usata: cursore o copia attiva incoerenti.');
}
function restoreSession(){
  session?.close();
  session=startSession(current);
}
async function finalize(){
  const target=candidate;
  await live(saves.commit(target));
  // Preserve candidate if post-commit read fails: retry checks IDB before writing.
  await refresh();
  if(current.value?.checkpointId!==target.checkpointId||current.value.generation!==target.generation)fail('stale');
  candidate=null;
  status('Checkpoint confermato da IndexedDB.');
}
$('new').onclick=action(async()=>{
  candidate=await live(saves.prepare(synthetic(),{kind:'initial',expected:current}));
  await finalize(); restoreSession();
});
$('load').onclick=action(async()=>{
  await refresh();restoreSession();
  if(current.status==='ready')status('Sessione ripresa dall’ultimo consolidato, con una nuova epoca.');
});
$('action').onclick=action(async()=>{
  await live(saves.assertCurrent(current));
  if(session.apply({epoch:session.epoch,turn:session.status().turn,id:crypto.randomUUID(),kind:'demo-consume'})==='applied')
    status('Azione eseguita solo in RAM: nessun checkpoint intermedio.');
});
$('close').onclick=action(async()=>{
  const state=session.checkpointState();
  state.turn++; state.events=state.events.filter(e=>e.expires>=state.turn);
  state.journal.push({id:'j-'+state.journal.length,turn:state.turn,event:'fine-turno'});
  state.randomness.cursor++;
  candidate=await live(saves.prepare(state,{kind:'end-turn',expected:current}));
  await finalize();
  session.advance(current);
});
$('retry').onclick=action(async()=>{
  const hadSession=!!session;const initial=!current?.value&&!picked;
  await finalize();
  if(hadSession)session.advance(current);
  else if(initial)restoreSession();
  picked=null;$('preview').textContent='';
});
$('pause').onclick=action(async()=>{session.pause();status('Pausa di rete simulata: il tablet conserva la RAM.');});
$('resume').onclick=action(async()=>{await live(saves.assertCurrent(current));session.resumeAfterAlignment(true);status('Riallineamento dimostrativo: stessa sessione e stesso stato in RAM.');});
$('drop').onclick=action(async()=>{session.close();session=null;await refresh();status('Sessione chiusa: le azioni non consolidate non sono state salvate.');});
$('export').onclick=action(async()=>{
  const raw=await live(saves.exportLatest());
  const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
  const link=document.createElement('a'); link.href=url;link.download='utr-backup-riservato-demo.json';link.click();
  downloadUrls.set(url,setTimeout(()=>{URL.revokeObjectURL(url);downloadUrls.delete(url);},2000));
  status('Scaricato l’ultimo checkpoint, non lo stato corrente in RAM.');
});
$('import').onchange=action(async()=>{
  const f=$('import').files[0];
  picked=null;$('preview').textContent='';
  if(!f)return;
  if(f.size>LIMIT){status(messages['too-large']);return;}
  const raw=await live(f.text());
  const p=publicSummary(await live(examine(raw,{allowLegacy:true})));
  // Bind the confirmation to the currently observed destination, not a later DB head.
  const expected=await live(saves.read({forImport:true}));
  await live(saves.assertCurrent(expected));
  picked={raw,expected};
  $('preview').textContent='Turno '+p.turn+' · personaggi '+p.crew+' · versione '+p.schema
    +(p.migrationRequired?' · verrà migrata una copia dimostrativa':'')
    + (expected.value?' · sarà sostituita la copia corrente conservando quella precedente':'');
  status('File verificato, nessuna scrittura. Conferma solo a sessione chiusa.');
});
$('confirm').onclick=action(async()=>{
  candidate=await live(saves.prepareImport(picked.raw,{expected:picked.expected,confirmed:true}));
  await finalize();picked=null;$('preview').textContent='';$('import').value='';
});
await action(async()=>{
  try{saves=localSaves(await live(openSaves(undefined,{signal:lifetime.signal,onInvalidated:invalidate})));await refresh();}
  catch(e){unavailable=true;throw e;}
  if(current.status==='empty')status('Nessuna campagna locale. Puoi creare una campagna sintetica o importare un backup.');
  if(current.status==='ready')status('Checkpoint integro trovato. Nessun turno è in corso.');
})();
