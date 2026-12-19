import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGame,SessionMotor} from '../dist/game/f5/session-port.js';

const progress=m=>m.publicView().messages.filter(x=>x.title==='Attesa plancia').map(x=>x.text);
const prepare=async(name)=>{
 const prepared=await prepareGame(['Comandante','Candidato','Testimone']);
 const snap=structuredClone(prepared.checkpoint.domain.snapshot);
 snap.campaign.turn=2;
 snap.campaign.initialBoundary=false;
 return {snap,epoch:name};
};
const actions=(game,epoch)=>{
 let i=0;
 const ask=action=>({id:'m'+ ++i,epoch,revision:game.revision(),action});
 game.setPaused(false);
 return {
  host:id=>game.host(ask({id})),
  phone:(p,id)=>game.submit(p,ask({kind:'choice',id})),
 };
};
test('POST-22 · a pending replacement is the only opening control',async()=>{
 const {snap,epoch}=await prepare('post22-replacement');
 const casualty=snap.campaign.slots.find(x=>x.role!=='commander');
 Object.assign(casualty,{hp:0,deaths:1,life:'awaitingReplacement',diedTurn:2});
 const game=new SessionMotor(snap,epoch);
 const a=actions(game,epoch);
 assert.equal(a.host('begin').status,'accepted');
 assert.deepEqual(game.publicView().choices.map(x=>x.id),['replacement']);
 assert.match(progress(game).join(' '),/Sostituzioni obbligatorie: applicale/);
 assert.equal(a.host('replacement').status,'accepted');
 assert.equal(game.publicView().choices.some(x=>x.id==='replacement'),false);
 assert.ok(game.publicView().choices.some(x=>x.id==='step'));
 assert.deepEqual(progress(game),[]);
});
test('POST-22 · preliminary mutiny reports only an aggregate, never a choice or responder name',async()=>{
 const {snap,epoch}=await prepare('post22-aggregate');
 const game=new SessionMotor(snap,epoch);
 const a=actions(game,epoch);
 for(const id of ['begin','step','mutiny-open'])assert.equal(a.host(id).status,'accepted');
 assert.deepEqual(progress(game),['Consultazione: 0/2 risposte.']);
 const voter=snap.campaign.players[1].id;
 assert.equal(a.phone(voter,'request:yes').status,'accepted');
 assert.deepEqual(progress(game),['Consultazione: 1/2 risposte.']);
 assert.ok(!JSON.stringify(game.phoneSharedView()).includes('Consultazione'));
});
