import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from './contracts.mjs';
import {makeFixture,fixtureGrid,createRng,STRATEGIES} from './fixtures.mjs';
import {DEMO_IDS,illustrativeAdapter} from './demo.mjs';
import {checkTrace} from './invariants.mjs';
import {inventory,runSuite,toCSV,summarizeRuns} from './runner.mjs';
const diagnostic = ids=>ids.map(x=>[x,'diagnostic']);
const fake = (run)=>({describe:()=>({id:'demo-test',source:'illustrative'}),run});
test('195 scenari: ID, 13 fonti, righe e oracoli non vuoti',()=>{
  const rows=catalog.scenarios.scenarios;
  assert.equal(rows.length,195);assert.equal(new Set(rows.map(r=>r.id)).size,195);
  assert.equal(new Set(rows.map(r=>r.source.report)).size,13);
  for(const r of rows){assert.ok(r.oracle.length>10&&r.source.line>0&&r.levels.length>0&&r.prerequisites.length>0);assert.match(r.source.sha256,/^[a-f0-9]{64}$/);}
});
test('45 eventi: schede e distribuzione 10/10/15/10, respinti esclusi dai riferimenti diretti',()=>{
  const {events,categoryWeights}=catalog.events;
  assert.equal(events.length,45);assert.deepEqual(categoryWeights,{P:10,N:15,D:40,S:35});
  assert.deepEqual(['P','N','D','S'].map(c=>events.filter(r=>r.category===c).length),[10,10,15,10]);
  assert.ok(events.every(e=>e.oracle&&e.rules.length&&!e.rules.includes(88)&&!e.rules.includes(105)));
});
test('197 numeri tracciati, 194 intestazioni, 2 respinti, 2 consolidati, 1 senza ritaglio',()=>{
  const {rules}=catalog.rules;
  assert.deepEqual(rules.map(x=>x.id),Array.from({length:197},(_,i)=>i+1));
  assert.deepEqual(rules.filter(x=>x.documentState==='rejected').map(x=>x.id),[88,105]);
  assert.deepEqual(rules.filter(x=>x.documentState==='consolidated').map(x=>x.id),[17,18]);
  assert.deepEqual(rules.filter(x=>x.documentState==='missing-heading').map(x=>x.id),[20]);
  assert.equal(new Set(rules.map(x=>x.sourceLine).filter(Boolean)).size,194);
  const ids=new Set(inventory().map(x=>x[0]));assert.equal(ids.size,437);
  for(const row of rules)assert.ok(row.explicitCriteria.every(x=>ids.has(x)));
});
test('3–12 e 1/2 superstiti, controllo multiplo senza duplicare i titolari',()=>{
  const grid=fixtureGrid();assert.equal(grid.length,12);
  for(const [i,f] of grid.entries()){
    if(i<10)assert.equal(f.players.length,i+3);
    const active=f.players.filter(x=>x.status==='active');
    assert.equal(active.length,i<10?i+3:i-9);
    assert.ok(f.seats.every(s=>f.players.some(p=>p.id===s.titular)&&(!s.controller||active.some(p=>p.id===s.controller))));
    assert.equal(f.seats.filter(s=>s.titular==='P1').length,1);
  }
  assert.equal(grid[0].seats.filter(s=>s.titular==='P3').length,3);
  assert.ok(grid[0].variations.voluntaryAbsence&&grid[0].variations.replacement&&grid[0].variations.migration);
});
test('versione RNG, stabilità del seed, strategie solo descrittive',()=>{
  assert.equal(createRng(42)(),1083814273/4294967296);
  assert.deepEqual(makeFixture({seed:0}),makeFixture({seed:0}));
  assert.throws(()=>createRng(-1));assert.throws(()=>makeFixture({players:13}));assert.throws(()=>makeFixture({survivors:0}));
  assert.deepEqual(Object.keys(STRATEGIES),['prudente','equilibrata','rischiosa']);
});
test('demo: 1 pass, 4 fail attesi, 1 skip, 438 non eseguibili; mai casi di gioco promossi',async()=>{
  const r=await runSuite({adapter:illustrativeAdapter(),cases:[...inventory(),...diagnostic(DEMO_IDS)],measure:false});
  assert.deepEqual(r.summary,{pass:1,fail:4,skip:1,'not-implemented':438});
  assert.ok(r.results.filter(x=>x.kind!=='diagnostic').every(x=>x.status==='not-implemented'));
  assert.equal(summarizeRuns([r]).victoryRate,null);
});
test('diagnostiche separano saldo, oggetti, duplicate e fuga',async()=>{
  const r=await runSuite({adapter:illustrativeAdapter(),cases:diagnostic(DEMO_IDS)});
  assert.deepEqual(r.results.filter(x=>x.status==='fail').flatMap(x=>x.codes),['resource-conservation','gear-duplicate','effect-duplicate','privacy-leak']);
  assert.ok(r.runMeasurement.elapsedMs>=0&&r.runMeasurement.heapAfter>0);
});
test('invarianti: valori fuori limite, oggetto acquisito due volte e stessa azione in epoche distinte',()=>{
  const x=checkTrace({resources:[{key:'hull',before:101,after:101,gained:0,spent:0},...['fuel','repair','medical'].map(key=>({key,before:0,after:0,gained:0,spent:0}))],
    gear:{before:[{id:'a',location:'s'}],after:[{id:'a',location:'t'}],acquired:['a'],lost:[]},
    effects:[{epoch:'1',key:'k',applied:true},{epoch:'2',key:'k',applied:true}]});
  assert.deepEqual(x.problems,['hull-cap','gear-conservation']);
});
test('privato e errori non esportati: allowlist anche per mappe annidate',async()=>{
  const adapter=fake(({caseId})=>{
    if(caseId==='throws')throw new Error('NEVER_EXPORT');
    return {status:'pass',trace:{effects:[]},telemetry:{outcome:'NEVER_EXPORT',private:'NEVER_EXPORT',
      events:{P01:2,NEVER_EXPORT:6},resourceGains:{fuel:4,NEVER_EXPORT:3},cpuUserMicros:-1},code:'NEVER_EXPORT'};
  });
  const r=await runSuite({adapter,cases:diagnostic(['throws','opaque']),measure:false});
  assert.deepEqual(r.results[1].telemetry,{events:{P01:2},resourceGains:{fuel:4}});
  assert.doesNotMatch(JSON.stringify(r)+toCSV(r),/NEVER_EXPORT/);
  assert.deepEqual(r.results[0].codes,['adapter-exception']);
});
test('timeout segnala abort e non continua sullo stesso adattatore',async()=>{
  let end;const a=fake(({signal})=>new Promise(resolve=>{signal.addEventListener('abort',()=>{end=true;resolve({status:'skip'});});}));
  const r=await runSuite({adapter:a,timeoutMs:8,cases:diagnostic(['stalled','later'])});
  assert.equal(end,true);assert.deepEqual(r.results.map(v=>v.codes),[['adapter-timeout'],['after-timeout']]);
});
test('prove stabili: byte JSON e CSV coincidono sullo stesso seme',async()=>{
  const args={adapter:illustrativeAdapter(),cases:diagnostic(DEMO_IDS),fixture:makeFixture({seed:122}),measure:false};
  const a=await runSuite(args),b=await runSuite(args);
  assert.equal(JSON.stringify(a),JSON.stringify(b));
  assert.equal(toCSV(a),toCSV(b));assert.equal(toCSV(a).trimEnd().split('\n').length,8);
});
test('statistiche: dati dimostrativi ignorati e esiti misti o multipli non contati',()=>{
  const row=outcome=>({status:'pass',telemetry:{outcome,defeatCause:'fuel'}});
  const run=(type,rs,commit='a'.repeat(40))=>({source:type,engineCommit:commit,results:rs});
  const d=run('illustrative',[row('victory')]),ok=run('engine',[row('victory')]),lost=run('engine',[row('defeat')]),multi=run('engine',[row('victory'),row('defeat')]);
  const s=summarizeRuns([d,ok,lost,multi]);assert.equal(s.completed,2);assert.equal(s.victoryRate,0.5);assert.equal(s.causes.fuel,1);
  assert.equal(summarizeRuns([ok,run('engine',[row('victory')],'b'.repeat(40))]).victoryRate,null);
});
test('date di indisponibilità e assetto di reggenza sono stimoli, non regole risolte dal generatore',()=>{
  const f=makeFixture({players:12,survivors:2,seed:1,profile:'rischiosa'});
  assert.equal(f.variations.temporaryController.stimulusOnly,true);
  assert.equal(f.sessions[0].epoch+1,f.sessions[1].epoch);
  assert.equal(f.variations.voluntaryAbsence,null);
  assert.equal(f.variations.disconnection.kind,'lost-ack');
});
test('Spark: mancanza di dati non vale zero, controllo deterministico dei confini',async()=>{
  const {checkSpark}=await import('./spark.mjs');
  const r=checkSpark({connections:100,storedBytes:1_000_000_001});
  assert.equal(r.complete,false);
  assert.deepEqual(Object.values(r.checks).map(x=>x.state),['at-limit','exceeds','unknown']);
});
