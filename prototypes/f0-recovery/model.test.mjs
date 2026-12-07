import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {TabletLab, ReceiptView, coldCheckpoint} from './recovery.mjs';
const delay=()=>{let finish,fail;const p=new Promise((res,rej)=>{finish=res;fail=rej});return {p,finish,fail}};
async function setup(n=3){
  const lab=new TabletLab(n), codes=new Map();
  for(let i=1;i<=n;i++) await lab.issueFixture('p'+i,code=>codes.set('p'+i,code));
  return {lab,codes};
}
async function proof(lab,codes,uid='replacement',player='p1',id) {
  const {ticket}=lab.pair(uid), request=lab.request(ticket,player,id);
  return {request,permit:await lab.authorize(request,codes.get(player))};
}
function ready(lab,uids){
  for(const uid of uids){const view=lab.privateView(uid); assert.equal(lab.ack(view,view.barrier,view.revision),true);}
}
const uids=n=>Array.from({length:n},(_,i)=>'phone'+(i+1));
test('B01 stesso UID e stessa epoca, intenzione invariata, nessun nuovo posto',async()=>{
  const {lab}=await setup(), p=lab.privateView('phone1');
  lab.enqueue(p,'original');lab.commit(p,'original');lab.pause();
  const r=lab.reconnect('phone1');
  assert.equal(r.view.playerId,p.playerId);assert.equal(r.view.epoch,p.epoch);assert.equal(r.view.generation,p.generation);
  ready(lab,uids(3));assert.ok(lab.resume());lab.enqueue(p,'original');lab.commit(p,'original');
  assert.equal(lab.publicView().effects,1);
});
test('B02 Web Crypto 128 bit; verifica locale e trasferimento, stesso posto e personaggi',async()=>{
  const {lab,codes}=await setup();assert.match(codes.get('p1'),/^[a-f0-9]{32}$/);
  assert.equal(new Set(codes.values()).size,3);
  assert.equal(await lab.issueFixture('p1',()=>assert.fail()),false);
  const a=lab.privateView('phone1');lab.pause();
  const {permit}=await proof(lab,codes);assert.equal(lab.transfer(permit).status,'committed');
  const b=lab.privateView('replacement');assert.equal(b.playerId,a.playerId);
  assert.equal(b.epoch,a.epoch);assert.deepEqual(b.characters,a.characters);assert.equal(b.generation,a.generation+1);
  assert.equal(lab.privateView('phone1'),null);
});
for (const n of [3,12]) test('B03/B14 contesa: '+n+' candidati asincroni, un solo vincitore',async()=>{
  const {lab,codes}=await setup(n);lab.pause();
  const permits=await Promise.all(uids(n).map((_,i)=>proof(lab,codes,'candidate'+i)));
  assert.equal(permits.filter(({permit})=>lab.transfer(permit).status==='committed').length,1);
  assert.equal(uids(n).map((_,i)=>lab.privateView('candidate'+i)).filter(Boolean).length,1);
  assert.equal(lab.privateView('phone1'),null);
});
test('B04 lettura attesa: nessun dato a vecchio UID dopo revoca, nemmeno senza evento di invalidazione',async()=>{
  const {lab,codes}=await setup();const old=lab.privateView('phone1'), view=new ReceiptView(), d=delay();
  assert.ok(lab.enqueue(old,'c')); assert.ok(lab.commit(old,'c'));
  const r=lab.terminalReceipt(old,'c');assert.equal(r.status,'committed');
  view.enable(old);view.intend('c');
  const out=view.verify(()=>d.p,s=>lab.privateView(s.uid)?.generation===s.generation);
  lab.pause();const {permit}=await proof(lab,codes);lab.transfer(permit);d.finish(r);
  assert.equal(await out,false);assert.equal(view.state().receipt,null);
});
for(const event of ['revoca','pagehide','errore sottoscrizione','nuova intenzione','nuovo contesto']) test('F0DCT-E01 guardia post-await: '+event,async()=>{
  const view=new ReceiptView(),d=delay();
  view.enable({uid:'phone1'});view.intend('r1');
  const p=view.verify(()=>d.p,()=>true);
  if(event==='nuova intenzione') view.intend('r2');
  else if(event==='nuovo contesto') view.enable({uid:'replacement'});
  else view.invalidate();
  if (event==='errore sottoscrizione') d.fail(new Error('demo'));
  else d.finish({status:'committed',commandId:'r1',revision:1});
  assert.equal(await p,false);assert.equal(view.state().receipt,null);
});
test('F0DCT-E01 controlli positivi: esito valido oppure non verificato solo se ancora autorizzato',async()=>{
  const view=new ReceiptView();view.enable({uid:'phone1'});view.intend('r1');
  assert.ok(await view.verify(async()=>({status:'committed',commandId:'r1',revision:1}),()=>true));
  assert.equal(view.state().receipt.status,'committed');
  for(const read of [async()=>null,async()=>{throw new Error('d');},async()=>({status:'committed',commandId:'altro'})]){
    assert.ok(await view.verify(read,()=>true));assert.equal(view.state().receipt.status,'unverified');
  }
});
test('B05 diniego completo senza mutazione (modello controllato)',async()=>{
 const {lab,codes}=await setup();lab.pause();
 const {permit}=await proof(lab,codes);
 const p=lab.publicView(),old=lab.privateView('phone1');
 assert.equal(lab.transfer(permit,{deny:true}).status,'denied');
 assert.deepEqual(lab.publicView(),p);assert.deepEqual(lab.privateView('phone1'),old);assert.equal(lab.privateView('replacement'),null);
});
test('B06 ACK perso dopo commit: retry della stessa decisione senza duplicazione',async()=>{
 const {lab,codes}=await setup();lab.pause();
 const {permit}=await proof(lab,codes);
 assert.equal(lab.transfer(permit,{loseReply:true}).status,'uncertain');
 const x=lab.publicView(),v=lab.privateView('replacement');
 assert.equal(lab.resume(),false);assert.equal(lab.ack(v,v.barrier,v.revision),false);
 assert.equal(lab.transfer(permit).status,'committed');assert.deepEqual(lab.publicView(),x);
 assert.equal(lab.transfer(permit).generation,v.generation);
});
test('B06 esito non provabile e retry locale negato: resta sospeso, nessuna nuova intenzione',async()=>{
 const {lab,codes}=await setup();lab.pause();
 const a=await proof(lab,codes),b=await proof(lab,codes,'replacement2');
 assert.equal(lab.transfer(a.permit,{uncertainBeforeCommit:true}).status,'uncertain');
 assert.equal(lab.transfer(a.permit,{deny:true}).status,'uncertain');
 assert.equal(lab.transfer(b.permit).status,'uncertain');assert.equal(lab.resume(),false);
 assert.ok(lab.privateView('phone1'));assert.equal(lab.privateView('replacement'),null);
 assert.equal(lab.transfer(a.permit).status,'committed');
});
test('B07 prima/dopo confine: effetti conservati, pendenti non trasferiti, ricevute non migrate',async()=>{
 const {lab,codes}=await setup();const old=lab.privateView('phone1');
 lab.enqueue(old,'c');lab.commit(old,'c');lab.enqueue(old,'p');lab.pause();
 assert.equal(lab.commit(old,'p').status,'denied');
 const {permit}=await proof(lab,codes);lab.transfer(permit);
 const next=lab.privateView('replacement');
 ready(lab,['replacement','phone2','phone3']);assert.equal(lab.resume(),true);
 assert.equal(lab.commit(old,'p').status,'denied');assert.equal(lab.commit(next,'p').status,'denied');
 assert.equal(lab.terminalReceipt(old,'c'),null);assert.equal(lab.terminalReceipt(next,'c'),null);
 assert.equal(lab.publicView().effects,1);
});
test('B08 codice, UID, epoca, stanza, ticket e permesso non validi non cambiano la partita',async()=>{
 const {lab,codes}=await setup();lab.pause();
 const {request}=await proof(lab,codes);
 for(const q of [{...request,newUid:'arbitrary'},{...request,epoch:'wrong'},{...request,room:'wrong'},{...request,ticket:'missing'}])
   assert.equal(await lab.authorize(q,codes.get('p1')),null);
 assert.equal(await lab.authorize(request,'0'.repeat(32)),null);
 assert.equal(lab.transfer({}).status,'denied');assert.equal(lab.privateView('replacement'),null);
});
test('B10 i personaggi temporanei non trasferiscono segreti personali',async()=>{
 const {lab,codes}=await setup();lab.pause();const {permit}=await proof(lab,codes);lab.transfer(permit);
 const v=lab.privateView('replacement');
 assert.ok(v.characters.some(c=>c.title==='p2'&&c.controller==='p1'));
 const dump=JSON.stringify(v)+JSON.stringify(lab.publicView());
 for(const key of ['obiettivo-demo-2','indizio-demo-2','carta-demo-2','nota-demo-2',...codes.values()])
   assert.equal(dump.includes(key),false);
 assert.equal(JSON.stringify(lab.publicView()).includes('obiettivo-demo-1'),false);
});
test('B11 checkpoint locale, nuova epoca e stanza, recupero con verificatore già consolidato',async()=>{
 const {lab,codes}=await setup();const p=lab.privateView('phone1');
 lab.enqueue(p,'first');lab.commit(p,'first');const ck=await lab.checkpointFixture();
 lab.enqueue(p,'next');lab.commit(p,'next');lab.pause();
 assert.equal(lab.publicView().effects,2);
 const r=await TabletLab.coldStart(ck), next=r.lab;
 assert.equal(r.status,'restored');assert.equal(next.publicView().effects,1);
 assert.notEqual(next.publicView().epoch,p.epoch);assert.notEqual(next.publicView().room,p.room);
 assert.equal(next.privateView('phone1'),null);assert.equal(next.terminalReceipt(p,'first'),null);
 assert.equal(next.enqueue(p,'next').status,'denied');
 const {permit}=await proof(next,codes);assert.equal(next.transfer(permit).status,'committed');
 assert.equal(next.privateView('replacement').playerId,p.playerId);
});
test('B12 checkpoint assente, alterato, versione futura e verificatore incongruente',async()=>{
 const {lab}=await setup(), good=await lab.checkpointFixture();
 const g=JSON.parse(good.shape);
 for(const bad of [null,{...good,shape:good.shape+' '},await coldCheckpoint({...g,schema:2}),await coldCheckpoint({...g,verifiers:[['p99','a'.repeat(32),'b'.repeat(64)]]})])
   assert.equal((await TabletLab.coldStart(bad)).status,'checkpoint-invalid');
});
test('B13 vecchio ACK o binding non può aprire la barriera',async()=>{
 const {lab,codes}=await setup();lab.pause();const old=lab.privateView('phone1');
 ready(lab,['phone2']);const {permit}=await proof(lab,codes);lab.transfer(permit);
 const next=lab.privateView('replacement');
 assert.equal(lab.ack(old,next.barrier,next.revision),false);
 assert.equal(lab.ack(next,old.barrier,old.revision),false);
 ready(lab,['replacement','phone3']);assert.equal(lab.resume(),false);
 ready(lab,['phone2']);assert.ok(lab.resume());lab.disconnect('phone2');
 assert.equal(lab.resume(),false);assert.equal(lab.publicView().effects,0);
});
test('B14 stesso UID non ottiene due posti e retry con ID collidente non ha effetti',async()=>{
 const {lab,codes}=await setup(12);lab.pause();
 const a=await proof(lab,codes,'replace','p1','shared'),b=await proof(lab,codes,'replace','p2','shared');
 assert.equal(lab.transfer(a.permit).status,'committed');assert.equal(lab.transfer(b.permit).status,'denied');
 assert.equal(lab.privateView('replace').playerId,'p1');assert.equal(lab.privateView('phone2').playerId,'p2');
 assert.equal(lab.pair('replace').status,'denied');
});
test('B13 assenza dichiarata fixture ≠ perdita di connettività',async()=>{
 const {lab,codes}=await setup(), ck=await lab.checkpointFixture(), g=JSON.parse(ck.shape);
 g.players[2].absent=true;
 const {lab:r}=await TabletLab.coldStart(await coldCheckpoint(g));
 assert.equal(r.publicView().playerCount,3); assert.equal(r.publicView().expected,2);
 for(const seat of ['p1','p2']){
  const {permit}=await proof(r,codes,'replacement-'+seat,seat);assert.equal(r.transfer(permit).status,'committed');
 }
 ready(r,['replacement-p1','replacement-p2']);assert.equal(r.resume(),false);
 assert.equal(lab.publicView().expected,3);lab.disconnect('phone3');assert.equal(lab.publicView().expected,3);
});
test('B14 contesa stesso nuovo terminale per due posti con ID distinti',async()=>{
 const {lab,codes}=await setup(12);lab.pause();
 const [a,b]=await Promise.all([proof(lab,codes,'one','p1','q1'),proof(lab,codes,'one','p2','q2')]);
 assert.equal(lab.transfer(a.permit).status,'committed');assert.equal(lab.transfer(b.permit).status,'stale');
 assert.equal(lab.privateView('one').playerId,'p1');assert.equal(lab.privateView('phone2').playerId,'p2');
});
test('B06 la barriera cambiata mentre un esito è incerto non prova un rifiuto',async()=>{
 const {lab,codes}=await setup();lab.pause();
 const {permit}=await proof(lab,codes);
 assert.equal(lab.transfer(permit,{uncertainBeforeCommit:true}).status,'uncertain');
 lab.pause();
 assert.equal(lab.transfer(permit).status,'uncertain');assert.equal(lab.resume(),false);
});
test('benchmark Web Crypto e modello: 30 campioni, solo laboratorio locale',async(t)=>{
 for(const n of [3,12]){
  const values=[];
  for(let i=0;i<30;i++){
   const {lab,codes}=await setup(n);lab.pause();const start=performance.now();
   const {permit}=await proof(lab,codes);lab.transfer(permit);values.push(performance.now()-start);
  }
  values.sort((a,b)=>a-b);
  t.diagnostic(JSON.stringify({n,samples:30,p50ms:+values[14].toFixed(3),p95ms:+values[28].toFixed(3)}));
 }
});
