import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {campaign,example,reconstruct,deliveredClaim} from './alibis.mjs';
import {audit,observe,synthetic,roster,delivered} from './validator.mjs';

// Independent oracle: full Cartesian product without pre-fixing the culprit,
// then filter location, inspect claims through an explicit per-world truth table.
function oracle(input,evidence,{knownSite,requireInnocentLie,admitTruthfulConfessions}){
  const humans=input.people.filter(p=>p.present&&p.posts.some(s=>s.available&&!s.command))
    .filter(p=>!p.posts.some(s=>s.available&&s.command)).map(p=>p.id);
  const out=Object.fromEntries(input.suspects.map(s=>[s,0]));
  const candidates=input.rooms.length**humans.length;
  for(let code=0;code<candidates;code++){
    let left=code;
    const loc=new Map();
    for(const id of humans){loc.set(id,input.rooms[left%input.rooms.length]);left=Math.floor(left/input.rooms.length);}
    const truth=e=>loc.get(e.speaker)===e.room&&(!e.with||loc.get(e.with)===e.room);
    const lie=evidence.filter(e=>e.kind==='statement'&&!truth(e)).map(e=>e.speaker);
    if(admitTruthfulConfessions&&evidence.some(e=>e.kind==='confession'&&(!truth(e)||!lie.includes(e.speaker))))continue;
    for(const suspect of input.suspects)
      if((!knownSite||loc.get(suspect)===knownSite)&&(!requireInnocentLie||lie.some(l=>l!==suspect)))out[suspect]++;
  }
  return out;
}

test('oracolo indipendente: conteggi esatti in 144 casi, non soltanto classi',()=>{
  let checked=0;
  for(let n=3;n<=6;n++) for(let family=0;family<9;family++)
    for(const mode of ['regular','multi'])for(const opt of ['open','strict']){
      const {input,evidence}=example(n,{mode,family});
      const options=opt==='strict'?{knownSite:input.rooms[0],requireInnocentLie:true,admitTruthfulConfessions:true}:{};
      const transcript=opt==='strict'&&family%2?[...evidence,deliveredClaim(input,'Bruno',input.rooms[2],{kind:'confession'})]:evidence;
      assert.deepEqual(reconstruct(input,transcript,options).compatibleWorlds,oracle(input,transcript,options));
      checked++;
    }
  assert.equal(checked,144);
});

test('630 composizioni/template 3–12, zero promozioni; bound completo',()=>{
  const r=campaign();
  assert.deepEqual(r.totals,{ambigua:423,univoca:0,incoerente:0,'non-ammissibile':207});
  assert.equal(r.examples.length,630);
  assert.equal(r.worldsEnumerated,4782834);
  assert.equal(r.deployable,false);
  for(let n=3;n<=12;n++){
    const {input,evidence}=example(n);
    const r=reconstruct(input,evidence);
    assert.equal(r.enumerated,2*3**(n-1));
    assert.deepEqual(r.candidates,['Ada','Bruno']);
    assert.equal(r.domainComplete,true);
  }
});
test('ordine di persone, stanze e domande non influisce',()=>{
  const {input,evidence}=example(7,{mode:'regent',family:6});
  const altered={...input,people:input.people.toReversed(),rooms:input.rooms.toReversed(),suspects:input.suspects.toReversed()};
  assert.deepEqual(reconstruct(altered,[...evidence.toReversed(),evidence[0]]),reconstruct(input,evidence));
});
test('stesso umano con più posti non moltiplica mondi',()=>{
  const a=example(7),b=example(7,{mode:'multi'});
  assert.deepEqual(reconstruct(a.input,a.evidence),reconstruct(b.input,b.evidence));
});
test('reggente non sospettabile, assenza/indisponibilità non inventano carte',()=>{
  for(const mode of ['regent','absent','unavailable']){
    const {input,evidence}=example(3,{mode});
    assert.equal(reconstruct(input,evidence).reason,'sospettati-insufficienti');
  }
  const {input,evidence}=example(8,{mode:'regent'});
  assert.equal(reconstruct(input,evidence).commander,'T5');
  assert.equal(reconstruct(input,evidence).eligible.includes('T5'),false);
  assert.equal(reconstruct(input,evidence).eligible.includes('Lea'),false);
});
test('due posti simultaneamente al comando dello stesso umano: composizione invalida',()=>{
  const {input,evidence}=example(5);
  input.people[0].posts.push({id:'extra-command',available:true,command:true});
  assert.equal(roster(input.people).commander,null);
  assert.equal(reconstruct(input,evidence).reason,'sospettati-insufficienti');
});
test('niente privacy dai soli metadati: filtro su fonte normalizzata e ambito',()=>{
  const {input,evidence}=example(4);
  const base=reconstruct(input,evidence);
  for(const extra of [{caseId:'vecchio-caso'},{recipient:'Ada'},{received:false},{audience:'engine'},
    {audience:'private'},{audience:'public'},{kind:'log'},{kind:'voice'}]){
    assert.deepEqual(reconstruct(input,[...evidence,{...evidence[0],room:input.rooms[2],...extra}]),base);
  }
  assert.ok(!('privateWitnesses' in base));
  assert.deepEqual(reconstruct({...input,truth:'Ada',cards:[],worlds:[]},evidence),base);
});
test('proiezione legacy: tipo esterno non può far passare ID di altra specie',()=>{
  const m=synthetic(3);
  const card=m.worlds[0].cards[1];
  const forged={...delivered(card,'C','confession'),kind:'statement'};
  assert.deepEqual(observe(m,[forged]).candidates,['A','B']);
});
test('falso positivo riprodotto nell’audit legacy se è omesso il mondo rivale',()=>{
  const old=synthetic(3);
  old.worlds.pop();
  assert.equal(audit(old).classification,'univoca');
  assert.equal(audit(old).deployable,false);
  const {input,evidence}=example(3,{family:3});
  const r=reconstruct({...input,worlds:[{culprit:'Ada'}]},evidence,{knownSite:input.rooms[0],privateWitnesses:true});
  assert.deepEqual(r.candidates,['Ada','Bruno']);
  assert.ok(r.privateWitnesses.Ada.cards.length&&r.privateWitnesses.Bruno.cards.length);
});
test('falso negativo evitato: nessuna confessione non boccia un transcript più informativo',()=>{
  const {input,evidence}=example(3,{family:3});
  const withC=[...evidence,deliveredClaim(input,'Bruno',input.rooms[2],{kind:'confession'})];
  const knownSite=input.rooms[0];
  assert.equal(reconstruct(input,evidence,{knownSite}).classification,'ambigua');
  assert.equal(reconstruct(input,withC,{knownSite}).classification,'ambigua');
  assert.equal(reconstruct(input,withC,{admitTruthfulConfessions:true}).classification,'ambigua');
  const r=reconstruct(input,withC,{knownSite,admitTruthfulConfessions:true});
  assert.deepEqual(r.candidates,['Ada']);
  assert.equal(r.deployable,false);
});
test('confessione inutile se non elimina alcuna ipotesi o contraddittoria se conferma il falso',()=>{
  const {input,evidence}=example(5,{family:3});
  const opt={knownSite:input.rooms[0],admitTruthfulConfessions:true};
  const w='T1', initial=evidence.find(e=>e.speaker===w);
  const corrected=input.rooms.find(r=>r!==initial.room);
  const helpful=deliveredClaim(input,w,corrected,{kind:'confession'});
  assert.deepEqual(reconstruct(input,[...evidence,helpful],opt).candidates,['Ada','Bruno']);
  const irrelevant=deliveredClaim(input,w,initial.room,{kind:'confession'});
  assert.equal(reconstruct(input,[...evidence,irrelevant],opt).classification,'incoerente');
});
test('proiezione cliente vecchio/ruolo vecchio e carta con stanza fuori dominio non promuovono',()=>{
  const {input,evidence}=example(5);
  const swapped=example(5,{mode:'regent'}).input;
  assert.equal(reconstruct(swapped,evidence).observations,0);
  assert.equal(reconstruct(input,[{...evidence[0],room:'Non esiste'}]).reason,'enunciato-fuori-grammatica');
  assert.equal(reconstruct(input,[{...evidence[0],kind:'confession'}],{admitTruthfulConfessions:true}).reason,'confessione-senza-versione-iniziale');
});
test('non combinare due versioni iniziali diverse e non scambiare limite per incoerenza',()=>{
  const {input,evidence}=example(12);
  assert.equal(reconstruct(input,[...evidence,{...evidence[0],room:input.rooms[1]}]).classification,'incoerente');
  assert.equal(reconstruct({...input,rooms:[...input.rooms,'Quarta']},evidence).reason,'limite-mondi');
  assert.equal(reconstruct(input,evidence.slice(1),{requireInnocentLie:true}).reason,'interrogatori-iniziali-incompleti');
});
test('CLI predefinita non emette carte; ipotesi esplicite restano non impiegabili',()=>{
  const cli=new URL('cli.mjs',import.meta.url).pathname;
  const call=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{encoding:'utf8'}));
  assert.ok(!JSON.stringify(call('ricostruisci')).includes('privateWitnesses'));
  assert.equal(call('ricostruisci','--ipotesi').confessioneComeVerita.deployable,false);
  assert.equal(call('campagna').totals.ambigua,423);
});
test('più correzioni parziali: non scambiare racconti o stesso luogo per contraddizione',()=>{
  const {input,evidence}=example(4,{family:3});
  const strict={knownSite:input.rooms[0],admitTruthfulConfessions:true};
  const correction=deliveredClaim(input,'Bruno',input.rooms[2],{kind:'confession'});
  const corroborated=deliveredClaim(input,'Bruno',input.rooms[2],{kind:'confession',with:'T1'});
  const incompatible=deliveredClaim(input,'Bruno',input.rooms[1],{kind:'confession'});
  assert.deepEqual(reconstruct(input,[...evidence,correction,corroborated],strict).candidates,['Ada']);
  assert.equal(reconstruct(input,[...evidence,correction,incompatible],strict).classification,'incoerente');
  assert.equal(reconstruct(input,[...evidence,correction,incompatible]).classification,'ambigua');
});
