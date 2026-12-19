import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign} from '../dist/game/f1/campaign.js';
import {applyMutiny, commandAuthority, recordDeaths, replaceCrew, resolveSuccession, transferTemporary} from '../dist/game/f1/crew.js';
import {applyOperation} from '../dist/game/f1/turn.js';
import {fullProfession, roles} from '../dist/game/f1/model.js';
import {pairOptions, reducedProfessions} from '../dist/game/f1/reduced-crew.js';
import {localSettings,reducedSetup,setup,suggest,specialties} from '../dist/game/f5/local-config.js';
import {restoreLocal} from '../dist/game/f5/local-session.js';
import {prepareGame,SessionMotor} from '../dist/game/f5/session-port.js';
import {resumeVoyage} from '../dist/game/f2/voyage.js';
import {ballot,navigator,noEffects} from '../dist/game/f2/route.js';
import {chooseBattle,createBattle,resolveBattles} from '../dist/game/f3/combat.js';
import {parseDurable} from '../dist/saves/persistent.js';
const people=n=>Array.from({length:n},(_,i)=>'Giocatore '+(i+1));
const state=(n=3)=>createCampaign(reducedSetup(people(n)));
test('POST-18: 7 assegnazioni approvate, inversione nominativa, 6 e 12 tradizionali',()=>{
 const seen=[];
 for(const n of [3,4,5]) for(const pairs of pairOptions(n)){
  seen.push(pairs.join(''));
  const holders=people(n).map((_,i)=>'p'+(n-1-i));
  const options=reducedSetup(people(n),pairs,holders);
  const c=createCampaign(options);
  assert.equal(c.crewFormat,'reduced-v1');
  assert.equal(c.slots.length,n);
  assert.deepEqual(c.slots.map(x=>x.holder),holders);
  for(const role of roles)assert.equal(c.slots.filter(s=>fullProfession(s,role)).length,1);
  assert.ok(c.slots.every(s=>s.deaths===0&&s.equipment.length===0&&s.maxHp===localSettings.baseHp[s.role]));
  const duplicate={...options,assignments:options.assignments.map(x=>({...x,holder:'p0'}))};
  assert.throws(()=>createCampaign(duplicate),/crew-professions/);
 }
 assert.deepEqual(seen,['ABC','AB','AC','BC','B','A','C']);
 assert.throws(()=>reducedProfessions(4,['A','A']),/crew-professions/);
 for(const n of [6,12]){
  const c=createCampaign(setup(n,people(n),suggest(n),Array.from({length:n-6},(_,i)=>specialties[i%specialties.length])));
  assert.equal(c.crewFormat,undefined);
  assert.equal(c.slots.length,n);
  assert.equal(c.slots.filter(x=>x.role==='ensign').length,n-6);
 }
});
test('POST-18: cure, costo e una sola azione; in scontro una sola carica per scheda',()=>{
 const c0=state();
 const c={...c0,phase:'operations',ship:{...c0.ship,hull:60},slots:c0.slots.map((p,i)=>i===0?{...p,hp:50}:p)};
 const captain=c.slots.find(s=>s.role==='commander'),engineer=c.slots.find(s=>s.role==='engineer');
 const heal=applyOperation(c,captain.controller,{kind:'heal',actor:captain.id,target:captain.id});
 assert.equal(heal.reason,undefined);
 assert.equal(heal.state.ship.medical,9);
 assert.equal(heal.state.slots.find(s=>s.id===captain.id).hp,70);
 assert.equal(applyOperation(heal.state,captain.controller,{kind:'repair',actor:captain.id}).reason,'already-used');
 assert.equal(applyOperation(c,engineer.controller,{kind:'repair',actor:engineer.id}).state.ship.materials,9);
 const e={id:'foe',tier:'weak',behavior:'aggressive',hp:30,maxHp:30,attack:1,defense:1};
 const b=createBattle('fight','room',[e],[captain.id]);
 const party=[{...captain,baseAttack:5,attack:5,defense:3,exits:[]}];
 assert.equal(chooseBattle(b,1,captain.id,{kind:'ability',target:captain.id,profession:'engineer'},party).reason,'choice');
 const choice=chooseBattle(b,1,captain.id,{kind:'ability',target:captain.id,profession:'medic'},party);
 assert.equal(choice.outcome,'accepted');
 const result=resolveBattles([{battle:choice.battle,round:1,fighters:party}],10,localSettings.random,1);
 assert.equal(result.outcome,'resolved');
 assert.equal(result.medical,9);
 assert.deepEqual(result.rounds[0].battle.used,[captain.id]);
 assert.equal(chooseBattle(result.rounds[0].battle,2,captain.id,{kind:'ability',target:captain.id,profession:'medic'},party).reason,'choice');
});
test('POST-18: prima morte, sostituzione, seconda morte e doppio comando distinto',()=>{
 const initial={...state(),phase:'encounter'};
 const commander=initial.slots.find(s=>s.role==='commander');
 const deputy=initial.slots.find(s=>s.role==='firstOfficer');
 const first=recordDeaths(initial,[{slot:commander.id,public:true}]).state;
 assert.deepEqual(commandAuthority(first),{kind:'temporary',slot:deputy.id,player:deputy.controller});
 const replacing={...first,turn:2,phase:'opening'};
 const alive=replaceCrew(replacing,[],localSettings.baseHp).state;
 const back=alive.slots.find(x=>x.id===commander.id);
 assert.equal(back.extraProfession,'medic');
 assert.equal(back.deaths,1);
 assert.equal(commandAuthority(alive).player,commander.controller);
 const second=recordDeaths(alive,[{slot:commander.id,public:true}]).state;
 const promoted=resolveSuccession(second,localSettings.baseHp).state;
 const officer=promoted.slots.find(x=>x.id===deputy.id);
 assert.equal(commandAuthority(promoted).player,deputy.controller);
 assert.equal(officer.role,'firstOfficer');
 assert.equal(officer.extraProfession,'security');
 assert.equal(officer.maxHp,deputy.maxHp);
 assert.equal(promoted.slots.filter(x=>x.life!=='eliminated').length,2);
 const effects={...noEffects,dualFrom:1},empty=ballot(2);
 assert.equal(navigator(promoted,empty,effects).second,null);
 assert.equal(navigator(promoted,{...empty,substitute:deputy.id},effects).second,null);
 const other=promoted.slots.find(x=>x.controller!==deputy.controller&&x.life==='active');
 assert.equal(navigator(promoted,{...empty,substitute:other.id},effects).second,other.controller);
});
test('POST-18: ammutinamento di schede intere, segreti personali fermi, delega senza scissione',()=>{
 const c={...state(4),phase:'mutiny',personal:[{recipient:'p0',text:'Personale'}]};
 const commander=c.slots.find(x=>x.role==='commander'),deputy=c.slots.find(x=>x.role==='firstOfficer');
 const result=applyMutiny(c,deputy.id);
 assert.equal(result.reason,undefined);
 assert.equal(commandAuthority(result.state).player,deputy.controller);
 assert.deepEqual(result.state.personal,c.personal);
 assert.equal(result.state.slots.find(x=>x.id===commander.id).holder,deputy.controller);
 assert.equal(result.state.slots.find(x=>x.id===commander.id).extraProfession,'medic');
 const engineer=c.slots.find(x=>x.role==='engineer'),middle=c.slots.find(x=>x.role==='security');
 const absent=transferTemporary({...c,phase:'boundary',initialBoundary:false},[engineer.holder],[{slot:engineer.id,controller:middle.holder}]);
 assert.equal(absent.reason,undefined);
 assert.equal(absent.state.slots.find(x=>x.id===engineer.id).controller,middle.holder);
 assert.equal(absent.state.slots.find(x=>x.id===engineer.id).extraProfession,'communications');
 assert.equal(absent.state.slots.length,4);
});
test('POST-18: snapshot nuovo e classico 3 posti leggibili senza migrazione',async()=>{
 for(const old of [false,true]){
  const prepared=await prepareGame(people(3),old?suggest(3):undefined);
  const copy=await parseDurable(JSON.stringify(prepared.checkpoint));
  const {campaign}=copy.domain.snapshot;
  assert.equal(campaign.slots.length,old?6:3);
  assert.equal(campaign.crewFormat,old?undefined:'reduced-v1');
  const restarted=restoreLocal(copy.domain.snapshot,'restore');
  assert.deepEqual(restarted.checkpoint().snapshot.campaign,campaign);
  const phone=new SessionMotor(copy.domain.snapshot,'resume');
  const player=copy.players[0].playerId;
  assert.equal(phone.personalView(player).characters.length,1);
  assert.equal(phone.personalView(player).characters[0].role,old?'Comandante':'Comandante / Medico');
 }
});
test('POST-18: consultazione obbligatoria senza primo ufficiale, sostituto distinto e nessun salto di fase',async()=>{
 const prepared=await prepareGame(people(3));
 const snap=structuredClone(prepared.checkpoint.domain.snapshot);
 snap.campaign.initialBoundary=false; // checkpoint at the end of turn one: F01 no longer applies
 const commander=snap.campaign.slots.find(s=>s.role==='commander');
 const officer=snap.campaign.slots.find(s=>s.role==='firstOfficer');
 const replacement=snap.campaign.slots.find(s=>s.role==='engineer');
 officer.unavailable=true;
 snap.modules.local.events.timed.push({id:'S10',until:3});
 const m=restoreLocal(snap,'emergency');
 assert.equal(m.boardAction('begin'),undefined);
 assert.equal(m.boardAction('step'),undefined);
 assert.equal(m.boardAction('mutiny-open'),undefined);
 assert.equal(m.phoneAction(replacement.controller,undefined,'request:no'),undefined);
 assert.equal(m.boardAction('mutiny-apply'),undefined);
 assert.equal(m.publicView('1').phase,'emergency');
 assert.ok(m.boardAction('step'));
 assert.equal(m.phoneChoices(officer.controller,undefined).some(x=>x.id.startsWith('serviceAdvice:')),false);
 assert.equal(m.phoneAction(commander.controller,undefined,'emergencyDeputy:'+replacement.id),undefined);
 assert.equal(m.phoneAction(replacement.controller,undefined,'serviceAdvice:heal'),undefined);
 assert.equal(m.phoneAction(commander.controller,undefined,'service:heal'),undefined);
 assert.equal(m.boardAction('step'),undefined);
 assert.equal(m.publicView('1').phase,'navigation');
});
test('POST-18: secondo autorizzatore cade a proposta aperta, sostituto distinto e un solo salto',async()=>{
 const prepared=await prepareGame(people(3));
 const snap=structuredClone(prepared.checkpoint.domain.snapshot);
 snap.campaign.turn=2; snap.campaign.initialBoundary=false;snap.effects.dualFrom=2;
 const regular=snap.campaign.slots.find(s=>s.role==='firstOfficer');
 const captain=snap.campaign.slots.find(s=>s.role==='commander');
 const engineer=snap.campaign.slots.find(s=>s.role==='engineer');
 const game=resumeVoyage(snap,'dual-test',localSettings);
 let serial=0;
 const q=action=>({id:'c'+ ++serial,epoch:'dual-test',revision:game.revision(),action});
 const host=action=>game.applyF1(q(action));
 assert.equal(host({kind:'begin'}).status,'accepted');
 for(const step of ['opening','mutiny','emergency'])assert.equal(host({kind:'complete',step}).status,'accepted');
 const before=game.inspectModule();
 const destination=Object.keys(before.galaxy.locations)[0];
 const submit=(s,action)=>game.submit(s.controller,q(action));
 assert.equal(submit(captain,{kind:'propose',destination}).status,'accepted');
 assert.equal(game.inspectModule().campaign.ship.fuel,before.campaign.ship.fuel);
 assert.equal(game.applyModule(q({kind:'simulated-prisoner'}),null,w=>({...w,campaign:{
   ...w.campaign,slots:w.campaign.slots.map(s=>s.id===regular.id?{...s,unavailable:true}:s)
 }})).status,'accepted');
 const vote={kind:'routeVote',destination,approve:true};
 assert.equal(submit(regular,vote).status,'rejected');
 assert.equal(submit(captain,vote).status,'rejected');
 assert.equal(submit(captain,{kind:'appointDeputy',slot:captain.id}).status,'rejected');
 assert.equal(submit(captain,{kind:'appointDeputy',slot:engineer.id}).status,'accepted');
 assert.equal(submit(engineer,vote).status,'accepted');
 assert.equal(submit(engineer,vote).status,'rejected');
 assert.equal(game.inspectModule().campaign.ship.fuel,before.campaign.ship.fuel-1);
 assert.equal(game.inspectModule().galaxy.visited.filter(x=>x===destination).length,1);
});
test('POST-18: ripresa rifiuta coppie, gradi e titolari invalidi nel solo formato ridotto',async()=>{
 const cp=(await prepareGame(people(3))).checkpoint;
 for(const modify of [
  c=>{c.slots[0].extraProfession='security';},
  c=>{c.slots[1].commandRank=true;},
  c=>{c.slots[2].controller='intruso';}
 ]){
  const payload=structuredClone(cp.domain.snapshot);modify(payload.campaign);
  assert.throws(()=>restoreLocal(payload,'resume'),/Invalid crew format/);
 }
});
