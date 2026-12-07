import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {gzipSync} from 'node:zlib';
import {catalog} from './catalog.mjs';
import {Narrator,publicMessage,localItalian,browserAdapter} from './narrator.mjs';
const italian={name:'Alfa',lang:'it-IT',voiceURI:'it1',localService:true};
const google={name:'Google Italiano',lang:'it_IT',voiceURI:'it2',localService:true};
const remote={name:'Google remoto',lang:'it-IT',voiceURI:'bad',localService:false};
const english={name:'English',lang:'en-US',voiceURI:'en',localService:true};
const wrap=(occurrence='a',rest={})=>({scope:'public',confirmed:true,epoch:'epoch1',occurrence,key:'P01',line:0,phase:'intro',args:{},...rest});
function fixture(device='tablet',available=[italian,google,remote,english],limit=4096){
  const events=[],texts=[],statuses=[],timers=new Map;let k=0;
  const port={voices:()=>available,say:x=>{events.push(x);return ()=>events.push('unbind');},cancel:()=>events.push('cancel'),
    pause:()=>events.push('pause'),resume:()=>events.push('resume')};
  const n=new Narrator({device,epoch:'epoch1',port,limit,render:x=>texts.push(x),status:x=>statuses.push(x),
    setTimer:x=>{timers.set(++k,x);return k;},clearTimer:x=>timers.delete(x)});
  return {n,events,texts,timers,statuses,says:()=>events.filter(x=>typeof x==='object')};
}
test('catalogo: 45 eventi, categorie, esclusi respinti, previe autorizzazioni',()=>{
  const counts=Object.keys(catalog).reduce((a,k)=>{if(/^[PNDS]\d\d$/.test(k))a[k[0]]++;return a;},{P:0,N:0,D:0,S:0});
  assert.deepEqual(counts,{P:10,N:10,D:15,S:10});assert.equal(catalog.D08.texts.every(t=>t.phase==='outcome'),true);
  assert.equal(catalog.S08.texts.every(t=>t.phase==='outcome'),true);assert.equal(catalog.S09.texts.every(t=>t.phase==='outcome'),true);
});
test('confine pubblico e nessun campo libero/privato',()=>{
  for(const patch of [{scope:'private'},{confirmed:false},{secret:'NON DIRE'},{args:{private:'NON DIRE'}},{key:'__proto__'},{phase:'outcome'}])
    assert.equal(publicMessage(wrap('a',patch)),null);
  const event=wrap('x',{key:'D15',args:{oggetto:'item1',personaggio:'crew2'}});
  assert.match(publicMessage(event).text,/analizzatore.*Lio/);
  assert.equal(publicMessage({...event,args:{...event.args,personaggio:'ALIBI NASCOSTO'}}),null);
  assert.equal(publicMessage(wrap('x',{key:'S03',args:{quantità:'CODICE'}})),null);
});
test('voce italiana locale, Google locale preferita, nessuna divinazione del genere',()=>{
  assert.deepEqual(localItalian([english,italian,remote,google]),[google,italian]);
  assert.deepEqual(localItalian([remote,english]),[]);
});
test('telefono e nessuna voce: sempre solo testo, nessuna chiamata audio',()=>{
  for(const f of [fixture('phone'),fixture('tablet',[english,remote])]){
    assert.equal(f.n.enableFromGesture(),false);assert.equal(f.n.ingest(wrap()),true);
    assert.equal(f.texts.length,1);assert.equal(f.events.length,0);
  }
  const f=new Narrator({device:'tablet',epoch:'epoch1'});assert.equal(f.enableFromGesture(),false);
});
test('gesto esplicito, no arretrato da testo, voce e controlli',()=>{
  const {n,says}=fixture();assert.equal(n.ingest(wrap()),true);assert.equal(says().length,0);
  n.settings({voiceURI:'it1',volume:1.9,rate:.1});assert.equal(n.enableFromGesture(),true);assert.equal(says().length,0);
  n.ingest(wrap('b'));assert.equal(says()[0].voice,italian);assert.equal(says()[0].volume,1);assert.equal(says()[0].rate,.5);
});
test('coda seriale, dedup causale e riascolto volontario',()=>{
  const {n,says,texts}=fixture();n.enableFromGesture();
  const a=wrap(), b=wrap('b',{key:'S02'});assert.equal(n.ingest(a),true);assert.equal(n.ingest(a),false);n.ingest(b);
  assert.equal(says().length,1);says()[0].end();assert.equal(says().length,2);
  says()[1].end();assert.equal(n.repeatFromGesture(),true);
  assert.equal(says().length,3);assert.equal(texts.length,2);
  assert.equal(says()[1].text,says()[2].text);
});
test('skip invalida callback obsolete prima di cancellare',()=>{
  const {n,says,events}=fixture();n.enableFromGesture();n.ingest(wrap());n.ingest(wrap('b'));n.ingest(wrap('c'));
  const [old]=says();assert.equal(n.skip(),true);assert.deepEqual(events.slice(1,3),['unbind','cancel']);
  old.end();old.error();old.start();assert.equal(says().length,2);says()[1].end();assert.equal(says().length,3);
});
test('pausa normale e drop di sessione: nessun replay',()=>{
  const {n,says,events}=fixture();n.enableFromGesture();n.ingest(wrap());n.ingest(wrap('b'));
  assert.equal(n.pause(),true);assert.equal(n.resume(),true);
  assert.deepEqual(events.slice(1,3),['pause','resume']);
  n.suspend();assert.equal(n.ingest(wrap('c')),false);says()[0].end();
  assert.equal(n.repeatFromGesture(),false);n.release();assert.equal(n.ingest(wrap()),false);
  assert.equal(n.ingest(wrap('new')),true);assert.equal(says().length,1);
});
test('timeout avvio disattiva e pulisce; nessun retry indefinito',()=>{
  const {n,timers,says,statuses}=fixture();n.enableFromGesture();n.ingest(wrap());n.ingest(wrap('b'));
  assert.equal(timers.size,1);[...timers.values()][0]();assert.equal(timers.size,0);
  assert.match(statuses.at(-1),/Resta il testo|resta il testo/);assert.equal(n.queue.length,0);assert.equal(says().length,1);
  n.ingest(wrap('c'));assert.equal(says().length,1);
});
test('annullamento, errore, dispose e nuova epoca',()=>{
  const {n,says,timers}=fixture();n.enableFromGesture();n.ingest(wrap());says()[0].start();assert.equal(timers.size,0);
  n.cancel();says()[0].end();assert.equal(n.ingest(wrap()),false);
  n.ingest(wrap('b'));says()[1].error();assert.equal(n.enabled,false);
  assert.equal(n.changeEpoch('epoch2'),true);assert.equal(n.ingest(wrap()),false);
  assert.equal(n.ingest(wrap('a',{epoch:'epoch2'})),true);n.dispose();assert.equal(n.ingest(wrap('new',{epoch:'epoch2'})),false);
});
test('raffica: coda audio bounded, identità non espulse, un timer attivo',()=>{
  const {n,says,texts,timers}=fixture('tablet',[italian],64);n.enableFromGesture();
  for(let k=0;k<64;k++)assert.equal(n.ingest(wrap('msg'+k)),true);
  assert.equal(n.queue.length,32);assert.equal(n.seen.size,64);assert.equal(timers.size,1);
  assert.equal(says().length,1);assert.equal(texts.length,64);assert.equal(n.ingest(wrap('msg0')),false);
  assert.equal(n.ingest(wrap('overflow')),false);
  n.disable();assert.equal(timers.size,0);assert.equal(n.queue.length,0);
});
test('adapter native binding, detach di voiceschanged e callback',()=>{
  const events=[];let current;
  class U{ constructor(text){this.text=text;} }
  const native={getVoices:()=>[italian],addEventListener:(s,f)=>events.push(s),removeEventListener:(s,f)=>events.push('-'+s),speak:u=>{current=u},pause(){},resume(){},cancel(){}};
  const a=browserAdapter({speechSynthesis:native,SpeechSynthesisUtterance:U});let ended=0;
  const off=a.watch(()=>{});off();
  const cleanup=a.say({text:'pubblico',voice:italian,volume:.5,rate:1.3,start(){},end(){++ended},error(){}});
  assert.equal(current.voice,italian);assert.equal(current.lang,'it-IT');assert.equal(current.volume,.5);assert.equal(current.rate,1.3);
  current.onend();cleanup();assert.equal(ended,1);assert.equal(current.onend,null);assert.deepEqual(events,['voiceschanged','-voiceschanged']);
});
test('inventario 45 + altre raccolte e campioni verificati a byte e misure',()=>{
  const inv=JSON.parse(readFileSync(new URL('asset-inventory.json',import.meta.url)));
  assert.equal(inv.total,78);
  assert.equal(inv.entries.filter(x=>x.purpose==='illustrazione evento').length,45);
  const samples=inv.entries.flatMap(x=>x.sample?[x.sample]:[]);assert.equal(samples.length,4);
  for(const row of samples){const b=readFileSync(new URL(row.file,import.meta.url));assert.equal(row.bytes,b.length);
    assert.equal(row.gzipBytes,gzipSync(b).length);
    const [w,h]=row.pixels.split('×');assert.match(b.toString(),new RegExp('width="'+w+'" height="'+h+'"'));
  }
});
test('pausa prima di onstart: timeout sospeso, callback timer obsoleta ignorata, ripresa controllata',()=>{
  const {n,timers,says}=fixture();n.enableFromGesture();n.ingest(wrap());n.ingest(wrap('b'));
  const [utterance]=says();
  const expiredBeforePause=[...timers.values()][0];
  assert.equal(n.pause(),true);assert.equal(timers.size,0);
  expiredBeforePause();assert.equal(n.enabled,true);assert.equal(n.queue.length,1);
  assert.equal(n.resume(),true);assert.equal(timers.size,1);
  expiredBeforePause();assert.equal(n.enabled,true);utterance.start();assert.equal(timers.size,0);
  utterance.end();assert.equal(says().length,2);
});
test('enumerazione fallita e controlli vocali in errore lasciano operativo il testo',()=>{
  const {n,says,timers,texts}=fixture();const voices=n.port.voices;
  n.port.voices=()=>{throw Error('enumeration unavailable')};
  assert.equal(n.enableFromGesture(),false);assert.equal(n.ingest(wrap()),true);
  n.port.voices=voices;assert.equal(n.enableFromGesture(),true);n.ingest(wrap('b'));
  n.port.pause=()=>{throw Error('platform pause')};
  n.port.cancel=()=>{throw Error('platform cancel')};
  assert.equal(n.pause(),false);assert.equal(n.enabled,false);assert.equal(timers.size,0);
  says()[0].end();assert.equal(n.ingest(wrap('c')),true);assert.equal(texts.length,3);assert.equal(says().length,1);
});
test('riconnessione spuria non cambia stato, cambio epoca dopo dispose rifiutato',()=>{
  const {n,statuses}=fixture();n.enableFromGesture();n.ingest(wrap());
  assert.equal(statuses.at(-1),'Lettura in corso…');
  n.release();assert.equal(statuses.at(-1),'Lettura in corso…');
  n.dispose();assert.equal(n.changeEpoch('epoch2'),false);
});
test('campagna: coordinate strutturate e rivelazione condizionata alla proiezione',()=>{
  const row=wrap('x',{key:'JUMP',phase:'public',args:{coordinata:'246'}});
  assert.equal(publicMessage(row).text,'Rotta impostata: 246. Salto in corso.');
  assert.equal(publicMessage({...row,args:{coordinata:'012'}}),null);
  const reveal=wrap('x',{key:'FINAL_REVEAL',phase:'outcome'});
  assert.equal(publicMessage({...reveal,confirmed:false}),null);
  assert.equal(publicMessage({...reveal,args:{giocatore:'NON DIVULGARE'}}),null);
  assert.ok(publicMessage(reveal)); // only the approved, non-identifying public literal
});
