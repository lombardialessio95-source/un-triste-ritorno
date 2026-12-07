// Reproducible, fail-closed literal comparison. No contact with gameplay or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fixtureArgs} from './fixture-args.mjs';
import {catalog} from './catalog.mjs';
import {fields,publicMessage} from './narrator.mjs';
const approvedCommit='936c11419da61483dae0d04fcb4302dbbfe2e9c5';
const start="## Sceneggiatura del Game Master — prima versione, revisione 1.82\n";
const stop="\n## Piano di realizzazione — revisione 1.83";
const expectedSectionHash='db0fa2222404d3ddc55357d1bf49318cb955271abeb5e51d474a324d6768de00';
const labels={
  "OPEN": "Introduzione campagna",
  "RESTORE": "Ripresa",
  "TURN_START": "Inizio turno",
  "ASK_ROUTE": "Richiesta rotta",
  "JUMP": "Salto confermato",
  "NOT_EARTH": "Arrivo non vincente, varianti",
  "PLANET": "Arrivo pianeta",
  "VENDOR": "Arrivo mercante",
  "ENCOUNTER": "Arrivo evento",
  "CLUE": "Indizio",
  "DECODED": "Decifrazione riuscita",
  "DECODE_FAILED": "Decifrazione fallita",
  "CONSULT": "Consultazione",
  "CONSULT_RESULT": "Esito consultivo",
  "CONFIRM_CHOICE": "Conferma",
  "AFTER_CHOICE": "Varianti sarcastiche facoltative dopo conferma",
  "PRIVATE_VOTE_PROMPT": "Voto privato",
  "AUTO_REPORT": "Esito automatico generico",
  "UNAVAILABLE": "Impossibilità",
  "TURN_END": "Fine turno",
  "LANDING": "Ingresso",
  "COMMS_LOST": "Comunicazioni interrotte",
  "COMBAT": "Combattimento",
  "RETREAT": "Ritiro generale",
  "PARTIAL_RETURN": "Rientro parziale",
  "EXPEDITION_END": "Fine spedizione",
  "OPERATIONS": "Cure/riparazioni",
  "DEATH": "Ferite/morte",
  "COMMAND": "Successore",
  "MUTINY": "Ammutinamento",
  "PLAYER_BACK": "Ritorni",
  "STOCK": "Allarme scorte",
  "PAUSE": "Pausa",
  "WIN": "Vittoria",
  "LOSS_FUEL": "Sconfitta carburante",
  "LOSS_HULL": "Sconfitta scafo",
  "LOSS_CREW": "Sconfitta equipaggio",
  "LOSS_DEBT": "Sconfitta debito",
  "FINAL_REVEAL": "Rivelazione finale",
  "CLOSE": "Chiusura"
};
const withheld={
  "WIN:1": "frammento sostitutivo, non una frase completa; integrazione futura con verifica dell’assenza di caduti",
  "FINAL_REVEAL:1": "richiede proiezione finale autorizzata del giocatore e dell’obiettivo, non presente nel prototipo"
};
const refs = new Set(['D08','S08','S09']);
const src = process.argv[2] ? readFileSync(process.argv[2], 'utf8') :
  execFileSync('git',['show',approvedCommit+':docs/CONTINUITA.md'],{cwd:new URL('.',import.meta.url),encoding:'utf8'});
const section=src.split(start)[1]?.split(stop)[0];
assert.ok(section,'sezione 1.82 non trovata');
assert.equal(createHash('sha256').update(section).digest('hex'),expectedSectionHash,'fonte 1.82 diversa dalla revisione verificata');
const rows=section.split('\n');
const eventRows=rows.filter(l=>/^[PNDS]\d{2} — /.test(l));
const quotes=line=>[...line.matchAll(/«([^»]+)»/g)].map(x=>x[1]);
const intros=[];
const results=[];
for(const line of eventRows){
  const [key,name]=line.split(/ — | \(\d|: /,2);
  assert.equal(catalog[key].name,name);
  const approved=quotes(line);
  const actual=catalog[key].texts;
  assert.deepEqual(actual.map(t=>t.text),approved,key+' testi/esiti');
  if(refs.has(key)) assert.ok(actual.every(t=>t.phase==='outcome'),key+' non divulgabile prima');
  else {assert.equal(actual[0].phase,'intro',key);intros.push(key);}
  results.push({key,literals:approved.length,intro:!refs.has(key)});
}
assert.equal(eventRows.length,45);
assert.equal(new Set(results.map(r=>r.key)).size,45);
assert.equal(intros.length,42);
for(const [key,label] of Object.entries(labels)){
  const line=rows.find(l=>l.startsWith('- '+label+':'));
  assert.ok(line,key+' non trovato');
  const approved=quotes(line).filter((_,i)=>!Object.hasOwn(withheld,key+':'+i));
  assert.deepEqual(catalog[key].texts.map(t=>t.text),approved,key);
  results.push({key,literals:approved.length});
}
assert.equal(Object.keys(catalog).length,results.length);
for(const [key,item] of Object.entries(catalog)){
  for(const [line,t] of item.texts.entries()){
    const args=Object.fromEntries(fields(t.text).map(k=>[k,fixtureArgs[k]]));
    const o={scope:'public',confirmed:true,epoch:'audit',occurrence:'audit',key,line,phase:t.phase,args};
    const msg=publicMessage(o);
    assert.ok(msg,key+':'+line+' transizione senza contratto tipizzato');
    assert.doesNotMatch(msg.text,/\[[^\]]+\]/);
    assert.equal(publicMessage({...o,confirmed:false}),null);
    assert.equal(publicMessage({...o,scope:'private'}),null);
    assert.equal(publicMessage({...o,args:{...args,secret:'synthetic-secret'}}),null);
  }
}
const eventLiterals=results.slice(0,45).reduce((a,r)=>a+r.literals,0);
console.log(JSON.stringify({sourceCommit:approvedCommit,expectedSectionHash,
  events:45,intros:42,noPublicIntro:[...refs],eventLiterals,campaignLiterals:results.slice(45).reduce((a,r)=>a+r.literals,0),
  withheld,nonLiteralOutcomes:'Indicazioni descrittive non sintetizzate come nuovi testi: occorrono i dati pubblici effettivi del futuro motore.',
  results},null,2));
