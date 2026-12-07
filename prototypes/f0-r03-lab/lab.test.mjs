import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from './load.mjs';
import {Store,scenario,core,validatedFixture} from './lab.mjs';

const built=await build(),room='0000000000000000',r='rooms/'+room;
const c=(id,epoch='e1')=>({id,epoch,kind:'PING'});
for(const n of [3,12])test(n+' client: equivalenza dai checkpoint e rifiuti terminali',async()=>{
  for(const count of [100,1000]){
    const [full,delta]=await Promise.all(['full','delta'].map(variant=>scenario(built,{n,count,batchSize:37,variant})));
    assert.deepEqual(full.result,delta.result);
    assert.deepEqual(full.metrics.ops,delta.metrics.ops);
    assert.deepEqual(full.metrics.counters,delta.metrics.counters);
    assert.deepEqual(full.metrics.bytes,delta.metrics.bytes);
    assert.equal(full.metrics.stats.resolved,count);
    assert.equal(full.metrics.stats.seen,count);
    assert.equal(full.metrics.stats.pending,false);
    assert.equal(full.metrics.uncertain,1);
    assert.ok(full.metrics.counters.ok>0);
    for(const k of ['stale','invalid','revoked'])assert.ok(full.metrics.counters[k]>0);
    assert.equal(Object.keys(full.result.public).sort().join(','),'counter,epoch');
    assert.equal(full.result.state.counter,full.metrics.counters.ok);
    assert.ok(full.metrics.seenInputs>delta.metrics.seenInputs);
  }
});
test('Stesso ID e UID distinti; ordinamento batch, concorrenza durante coda e duplicati',async()=>{
  const s=new Store(3);
  const a=new built.RoomSequencer(s.transport(),room,'e1');
  try {
    a.ingest({u000001:{a:c('a')},u000000:{b:c('b'),a:c('a')}});
    assert.ok(a.stats.queued>0);
    a.ingest({u000001:{a:c('a'),b:c('b')}});
    await a.idle();
    assert.deepEqual(a.snapshot.accepted,['u000000:a','u000000:b','u000001:a','u000001:b']);
    assert.equal(s.ops.updates,4);assert.equal(a.stats.resolved,4);assert.equal(a.stats.queued,0);
    assert.equal(s.state.private.u000000.notice,'PING accettato: b');
  } finally {a.close();}
});
test('ACK perso dopo commit: ricezione pubblica e privata riconciliate senza scrittura doppia',async()=>{
  const s=new Store(3);
  const a=new built.RoomSequencer(s.transport(),room,'e1');
  try {
    s.lose='after';a.ingest({u000000:{a:c('a')}});await a.idle();
    assert.equal(a.phase,'ready');assert.equal(a.snapshot.counter,1);assert.equal(s.ops.updates,1);
    assert.equal(s.ops.attempted,1);
    a.ingest({u000000:{a:c('a')}});await a.idle();assert.equal(s.ops.updates,1);
  } finally {a.close();}
});
test('Guasto prima del commit: resta incerto e ritenta con lo stesso effetto',async()=>{
  const s=new Store(3);
  const a=new built.RoomSequencer(s.transport(),room,'e1');
  try {
    s.lose='before';a.ingest({u000000:{a:c('a')}});await a.idle();
    assert.equal(a.phase,'uncertain');assert.equal(a.snapshot.counter,0);assert.equal(s.ops.updates,0);
    assert.equal(a.inFlight,true);assert.equal(a.stats.queued,1);assert.equal(s.state.receipts.u000000,undefined);
    a.ingest({u000000:{a:c('a')}});await a.retry();await a.idle();
    assert.equal(a.phase,'ready');assert.equal(a.snapshot.counter,1);assert.equal(s.ops.updates,1);
    assert.equal(s.ops.attempted,2);
  } finally {a.close();}
});
test('Telefono: ACK perso e ritrasmissione immutabile presso trasporto controllato',async()=>{
  const s=new Store(3),t=s.transport('u000000');
  s.lose='after';
  assert.equal(await built.sendPing(t,room,c('req')),'repeat');
  assert.equal(await built.sendPing(t,room,c('req')),'repeat');
  assert.deepEqual(Object.keys(s.state.commands.u000000),['req']);
  await assert.rejects(built.sendPing(t,room,c('req','e0')),/replace PING/);
  const readonly={...s.transport('u000001'),write:async()=>{throw Error('permission_denied');}};
  assert.equal(await built.sendPing(readonly,room,c('a')),'denied');
  assert.equal(await built.sendPing(readonly,room,c('a')),'uncertain');
});
test('Equivalenza ledger indicizzato su input prevalidati con duplicati',()=>{
  const actions=validatedFixture(2000,12);
  actions.splice(1050,0,...actions.slice(0,250));
  const before=core(built,'array',actions),after=core(built,'index',actions);
  assert.deepEqual(before,after);
  assert.equal(after.statuses.filter(x=>x==='duplicate').length,250);
  assert.equal(after.state.counter,2000);
});
test('Controesempio astratto: scartare tutto il marker consente un secondo effetto',()=>{
  // È solo una costruzione matematica su una collezione, non una riproduzione F0-D.
  let effects=0;
  let index=new Set();
  const resolve=(key)=>{if(index.has(key))return false;effects++;index.add(key);return true;};
  assert.equal(resolve('e1/u1/a'),true);
  assert.equal(resolve('e1/u1/a'),false);
  index=new Set();
  assert.equal(resolve('e1/u1/a'),true);
  assert.equal(effects,2);
});
test('Negativo: delta incompleto non sostituisce una fotografia o il catch-up',async()=>{
  const s=new Store(3),seq=new built.RoomSequencer(s.transport(),room,'e1');
  try {
    s.state.commands.u000000.a=c('a');s.state.commands.u000000.b=c('b');
    seq.ingest({u000000:{b:c('b')}});await seq.idle();
    assert.equal(seq.snapshot.counter,1);assert.equal(s.get(r+'/receipts/u000000/a'),null);
    seq.ingest(s.state.commands);await seq.idle();
    assert.deepEqual(seq.snapshot.accepted,['u000000:b','u000000:a']);
    assert.equal(seq.snapshot.counter,2);
    // Recupera la presenza, non può ripristinare il precedente ordine già confermato.
  } finally {seq.close();}
});
test('Revoca con comando ancora accodato: ricevuta rifiutata, nessuna proiezione privata',async()=>{
  const s=new Store(3),t=s.transport(),a=new built.RoomSequencer(t,room,'e1');
  const reached=Promise.withResolvers(),release=Promise.withResolvers(),read=t.readServer;
  t.readServer=async(path,signal)=>{
    if(path.endsWith('/members/u000000')){reached.resolve();await release.promise;}
    return read(path,signal);
  };
  try{
    a.ingest({u000000:{a:c('a')},u000001:{b:c('b')}});
    await reached.promise;
    s.state.members.u000001=false;
    release.resolve();
    await a.idle();
    assert.equal(a.snapshot.counter,1);
    assert.equal(s.state.receipts.u000001.b.reason,'revoked');
    assert.equal(s.state.private.u000001,undefined);
    assert.equal(s.ops.updates,2);
  }finally{release.resolve();a.close();}
});
