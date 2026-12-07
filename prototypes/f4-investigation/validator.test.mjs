import test from 'node:test';
import assert from 'node:assert/strict';
import {audit,observe,synthetic,roster,delivered,project} from './validator.mjs';
const statements=(m,w=0)=>m.worlds[w].cards.map(c=>delivered(c,'C'));
for(let n=3;n<=12;n++)test('simmetria '+n,()=>{
  const m=synthetic(n);
  assert.deepEqual(observe(m,statements(m)).candidates,['A','B']);
  assert.equal(audit(m).tally.ambigua,1);
  assert.equal(audit(m).deployable,false);
  assert.equal(audit(m).expansions,8);
});
test('positivo solo sotto premessa non approvata',()=>{
  const m=synthetic(5,{conditional:true});
  assert.equal(audit(m).classification,'ambigua');
  assert.equal(audit(m,{experimental:true}).classification,'univoca');
  assert.equal(audit(m,{experimental:true}).deployable,false);
  assert.equal(observe(m,statements(m),{experimental:true}).candidates[0],'A');
});
test('controllo multiplo e comando provvisorio per umano',()=>{
  const m=synthetic(4);
  m.people[0].posts[0].available=false;
  m.people[3].posts.push({id:'sostituto',available:true,command:true},{id:'secondo',available:true});
  assert.deepEqual(roster(m.people),{commander:'W1',eligible:['A','B']});
  assert.equal(project(statements(m).map(x=>({...x,recipient:'C'})),'W1').length,0);
});
test('controllo multiplo senza aumentare il numero di candidati',()=>{
  const m=synthetic(3);
  m.people[1].posts.push({id:'extraA',available:true},{id:'altroA',available:true});
  assert.deepEqual(roster(m.people).eligible,['A','B']);
  assert.equal(audit(m).classification,'ambigua');
});
test('indisponibilità e assenza volontaria separate, posti residui',()=>{
  const m=synthetic(5);
  m.people[1].posts[0].available=false;
  m.people[1].posts.push({id:'residuo',available:true});
  m.people[2].present=false;
  assert.ok(roster(m.people).eligible.includes('A'));
  assert.ok(!roster(m.people).eligible.includes('B'));
  assert.equal(audit(m).reason,'sospettati-insufficienti');
});
test('un solo sospettato umano presente',()=>{
  const m=synthetic(3);
  m.people[2].present=false;
  assert.equal(audit(m).reason,'sospettati-insufficienti');
});
test('menzogna obbligatoria di un innocente in ogni mondo',()=>{
  const m=synthetic(3);
  for(const w of m.worlds){const c=w.cards.find(x=>x.speaker!==w.culprit);assert.equal(c.mustLie,true);assert.notEqual(c.initial,c.actual);}
  assert.deepEqual(observe(m,statements(m)).candidates,['A','B']);
});
test('confessione utile, volontaria; nessuna resta caso ambiguo',()=>{
  const m=synthetic(3);
  const c=m.worlds[0].cards.find(x=>x.speaker==='B');
  assert.deepEqual(observe(m,[...statements(m),delivered(c,'C','confession')]).candidates,['A']);
  assert.deepEqual(observe(m,statements(m)).candidates,['A','B']);
  assert.equal(audit(m).tally.univoca,6);
});
test('confessione irrilevante comune ai due mondi',()=>{
  const m=synthetic(4);
  for(const w of m.worlds)Object.assign(w.cards[2],{mustLie:true,actual:'menzogna estranea corretta',canConfess:true});
  assert.deepEqual(observe(m,[...statements(m),delivered(m.worlds[0].cards[2],'C','confession')]).candidates,['A','B']);
  assert.equal(audit(m).tally.ambigua,2);
});
test('interrogatori ripetuti e in ordine diverso',()=>{
  const m=synthetic(5); const a=statements(m);
  assert.deepEqual(observe(m,[...a,...a].reverse()),observe(m,a));
});
test('trascrizione impossibile: zero colpevoli compatibili',()=>{
  const m=synthetic(3);const atom=delivered({...m.worlds[0].cards[0],initial:'frase impossibile'},'C');
  assert.equal(observe(m,[...statements(m),atom]).classification,'incoerente');
  assert.equal(audit({...m,worlds:[]}).classification,'incoerente');
});
test('scheda incoerente viene respinta, non dichiarata valida',()=>{
  const m=synthetic(3);m.worlds[0].cards[0].actual=m.worlds[0].cards[0].initial;
  assert.throws(()=>audit(m),/invalid world\/card/);
});
test('filtro conoscenza esclusiva motore, privato e destinatario errato',()=>{
  const m=synthetic(3);const hidden=delivered(m.worlds[0].cards[1],'C','confession');
  for(const delta of [{audience:'engine'},{audience:'private'},{recipient:'altro'},{received:false},{kind:'motor' }]){
    const x={...hidden,...delta}; assert.deepEqual(project([x],'C'),[]);
    assert.deepEqual(observe(m,[...statements(m),x]).candidates,['A','B']);
  }
  assert.equal(JSON.stringify(audit(m)).includes('collocazione furto'),false);
});
test('limite del dominio dichiarato, niente certificato parziale',()=>{
  const m=synthetic(3);m.worlds=Array.from({length:4097},()=>m.worlds[0]);
  assert.equal(audit(m).reason,'dominio-non-esaminabile');
});
test('duplicate posti invalide e capo non disponibile',()=>{
  const m=synthetic(3);m.people[0].posts[0].available=false;
  assert.equal(roster(m.people).commander,null);
  m.people[1].posts.push({id:m.people[2].posts[0].id,available:true});
  assert.throws(()=>roster(m.people),/roster invalid/);
});

test('nessun flag privato modifica i mondi, nemmeno in modalità sperimentale',()=>{
  const m=synthetic(5);
  m.worlds[1].hypothesisConflict=true;
  assert.equal(audit(m,{experimental:true}).classification,'ambigua');
});
test('premessa sperimentale richiede due attestazioni specifiche distinte',()=>{
  const m=synthetic(5,{conditional:true});
  m.experimentalPremise.attestations[1].statement='altra attestazione';
  assert.equal(audit(m,{experimental:true}).classification,'ambigua');
});
