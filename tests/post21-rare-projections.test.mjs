import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGame,SessionMotor} from '../dist/game/f5/session-port.js';

test('POST-21 · controlled elected mutiny: command changes, merged skills and secret objective remain correctly scoped',async()=>{
 const prepared=await prepareGame(['Comandante','Candidato','Testimone']);
 const snap=structuredClone(prepared.checkpoint.domain.snapshot);
 snap.campaign.turn=2;snap.campaign.initialBoundary=false;
 const [captain,candidate,witness]=snap.campaign.players.map(x=>x.id);
 const commander=snap.campaign.slots.find(x=>x.role==='commander');
 const nominee=snap.campaign.slots.find(x=>x.controller===candidate);
 // Only a rare condition is controlled, not subsequent game state or any choice.
 snap.modules.local.people.permanent={player:candidate,objective:'usurper',target:null,progress:0,status:'pending'};
 const epoch='post21-mutiny';
 const game=new SessionMotor(snap,epoch);
 game.setPaused(false);
 let sequence=0;
 const ask=action=>({id:'c'+ ++sequence,epoch,revision:game.revision(),action});
 const table=id=>{
  assert.ok(game.publicView().choices.some(c=>c.id===id&&!c.disabled),id);
  assert.equal(game.host(ask({id})).status,'accepted',id);
 };
 const phone=(p,id,slot)=>{
  const view=game.personalView(p);
  const choices=slot?view.choices.find(c=>c.slot===slot).actions:view.general;
  assert.ok(choices.some(c=>c.id===id&&!c.disabled),id);
  assert.equal(game.submit(p,ask({kind:'choice',id,...(slot?{slot}:{})})).status,'accepted',id);
 };
 const objective=p=>game.personalView(p).messages.find(x=>x.title==='Obiettivo riservato');
 for(const id of ['begin','step','mutiny-open'])table(id);
 assert.match(objective(candidate).text,/^Usurpatore · Raggiungi la destinazione finale come comandante definitivo/);assert.equal(objective(captain),undefined);
 phone(candidate,'request:yes');phone(witness,'request:yes');
 phone(candidate,'nominate',nominee.id);
 table('mutiny-election');
 phone(captain,'vote:'+commander.id);
 phone(candidate,'vote:'+nominee.id);
 phone(witness,'vote:'+nominee.id);
 table('mutiny-apply');
 const candidateView=game.personalView(candidate);
 assert.deepEqual(candidateView.characters.map(x=>[x.id,x.role]),[[commander.id,'Comandante / Medico']]);
 assert.match(objective(candidate).text,/^Usurpatore · Raggiungi la destinazione finale come comandante definitivo/);
 for(const view of [game.publicView(),game.phoneSharedView(),game.personalView(captain),game.personalView(witness)])
  assert.ok(!JSON.stringify(view).includes('usurper'));
});

test('POST-21 · Assassino reads the target label only on the owner’s phone; final revelation is separate',async()=>{
 const prepared=await prepareGame(['Comandante','Candidato','Testimone']);
 const snap=structuredClone(prepared.checkpoint.domain.snapshot);
 const [captain,actor]=snap.campaign.players.map(x=>x.id);
 const target=snap.campaign.slots.find(x=>x.controller===captain);
 snap.modules.local.people.permanent={player:actor,objective:'assassin',target:target.id,progress:0,status:'pending'};
 const live=new SessionMotor(snap,'post21-assassin-live');
 const dossier=live.personalView(actor).messages.find(x=>x.title==='Obiettivo riservato');
 assert.match(dossier.text,/^Assassino/);assert.ok(dossier.text.includes(target.label));
 assert.ok(!dossier.text.includes(' · '+target.id));
 assert.equal(live.personalView(captain).messages.some(x=>x.title==='Obiettivo riservato'),false);
 assert.equal(live.publicView().terminal,null);
 assert.ok(!JSON.stringify(live.phoneSharedView()).includes('assassin'));
 const ended=structuredClone(snap);
 Object.assign(ended.campaign,{phase:'terminal',outcome:'defeat',ship:{...ended.campaign.ship,hull:0}});
 ended.modules.local.people.permanent.status='failed';
 const finalGame=new SessionMotor(ended,'post21-assassin-ended');
 assert.equal(finalGame.publicView().terminal.ending,'LOSS_HULL');
 assert.equal(finalGame.publicView().terminal.traitor.player,actor);
 assert.equal(finalGame.publicView().terminal.traitor.achieved,false);
});
