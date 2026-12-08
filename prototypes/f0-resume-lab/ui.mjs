import {ResumeLab} from './lab.mjs';
let lab, codes={}, connected=new Set(),busy=false;
const $=id=>document.getElementById(id);
function download(name,data){const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function annotate(status){
  const b=lab?.board();
  $('board').textContent=b?'Turno '+b.turn+' · '+b.phase+' · azioni '+b.effects+' · carburante demo '+b.fuel+' · generazione '+b.generation+' · tempo residuo '+Math.round(b.remainingMs/1000)+' s'+(b.storage==='fallback'?' · copia precedente':''):'Nessuna sessione aperta.';
  $('status').textContent=status;
}
function on(id,doIt){
  $(id).onclick=async()=>{if(busy)return;busy=true;try{annotate(await doIt());}catch(e){annotate(({
    'stale':'Il consolidato è cambiato in un’altra scheda. Riapri e rileggi.',
    'storage-blocked':'Archivio bloccato: chiudi le altre schede del laboratorio.',
    'storage-versionchange':'Archivio aggiornato: riapri il laboratorio.',
    'storage-abort':'Scrittura interrotta; il checkpoint precedente resta disponibile.',
    'quota':'Spazio insufficiente. Il checkpoint precedente non è stato sostituito.',
    'no-valid-copy':'Nessuna copia sana: importare un backup.',
    'version-on-device':'Versione incompatibile: nessuna scrittura.',
    'outcome-unknown':'Conferma incerta: ritentare la stessa chiusura.',
    'live':'Sessione ancora aperta: nessun ripristino.',
    'empty':'Nessun checkpoint.',
    'confirmation':'Serve conferma e sessione chiusa.'
  })[e?.code??e?.message]??'Operazione non completata.');}finally{busy=false;}};
}
async function associate(player,uid,code){
 const p=await lab.permit(uid,player,code);if(!p)return false;
 const result=lab.recover(p);
 if(result.status==='committed')connected.add(uid);
 return result.status==='committed';
}
const read=async(id,max=8*1024*1024)=>{const f=$(id).files[0];if(!f||f.size>max)throw Error('file');return f.text();};
on('create',async()=>{await lab.create(+$('count').value,(id,code)=>{codes[id]=code;});return 'Checkpoint iniziale scritto. Associa i terminali.';});
on('restore',async()=>{await lab.restore();return 'Checkpoint verificato, nuova epoca. Recupera i posti.';});
on('phones',()=>{if(!Object.keys(codes).length)throw Error('empty');download('telefoni-sintetici-riservati.json',JSON.stringify(codes));return 'File privato dei telefoni scaricato.';});
on('pause',()=>{lab.pause();return 'Pausa: RAM ed epoca conservate.';});
on('resume',()=>lab.resume()?'Riallineamento completato.':'Mancano conferme attuali. Sessione sospesa.');
on('save',async()=>{await lab.consolidate();return 'Checkpoint fine turno confermato.';});
on('action',()=>lab.command(lab.scope($('uid').value),crypto.randomUUID())==='committed'?'Azione solo in RAM.':'Azione negata.');
on('backup',async()=>{download('consolidato-riservato-demo.json',await lab.exportBackup());return 'Scaricato soltanto il consolidato.';});
on('import',async()=>{await lab.importBackup(await read('backupfile'),$('confirm').checked);$('confirm').checked=false;return 'Backup importato; ora puoi riprenderlo.';});
on('transfer',async()=>{const code=$('code').value;$('code').value='';return await associate($('player').value,$('uid').value,code)?'Terminale associato.':'Codice o richiesta non validi.';});
on('all',async()=>{
 const file=$('phonefile').files[0]?JSON.parse(await read('phonefile',2048)):codes;
 if(!file||Array.isArray(file)||Object.keys(file).length>12)throw Error('format');
 let count=0;for(const [id,secret] of Object.entries(file)){if(!/^p(?:[1-9]|1[0-2])$/.test(id)||typeof secret!=='string')throw Error('format');
   if(await associate(id,'nuovo-'+id.slice(1),secret))count++;}
 return count+' terminali associati.';
});
on('ack',()=>lab.ack($('uid').value)?'Conferma accettata.':'Conferma non valida.');
on('ackall',()=>{let n=0;for(const uid of connected)if(lab.ack(uid))n++;return n+' conferme attuali.';});
const invalidate=()=>{
  lab=null;codes={};connected.clear();
  document.querySelectorAll('button').forEach(button=>{button.disabled=true;});
  annotate('Archivio non più disponibile. Riapri il laboratorio.');
};
try{lab=await ResumeLab.connect(undefined,{onInvalidated:invalidate});annotate('Laboratorio pronto.');}
catch(e){invalidate();if(e.code==='storage-blocked')annotate('Archivio bloccato: chiudi le altre schede e ricarica.');}
