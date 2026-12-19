import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGame,SessionMotor} from '../dist/game/f5/session-port.js';
import {recordDeaths,commandAuthority} from '../dist/game/f1/crew.js';

const names=['Ada','Bruno','Carla','Dario','Elena'];
const fixture=async n=>structuredClone((await prepareGame(names.slice(0,n))).checkpoint.domain.snapshot);
function mount(s,epoch='crew-test'){
 const game=new SessionMotor(s,epoch);game.setPaused(false);let serial=0;
 const ask=(action,id='ui'+(++serial))=>({id,epoch,revision:game.revision(),action});
 const table=id=>game.host(ask({id}));
 const phone=(p,id)=>game.submit(p,ask({kind:'choice',id}));
 return {game,ask,table,phone};
}
const choice=(choices,id)=>assert.ok(choices.some(c=>c.id===id&&!c.disabled),id);
test('three, four and five players: every phone exposes only its merged profile; first-turn and normal voting differ',async()=>{
 for(const n of [3,4,5]){
  const s=await fixture(n);
  assert.equal(s.campaign.slots.length,n);
  const {game,table,phone}=mount(s);
  for(const p of s.campaign.players){
   const profile=game.personalView(p.id);
   assert.deepEqual(profile.characters.map(x=>x.id),s.campaign.slots.filter(x=>x.controller===p.id).map(x=>x.id));
  }
  assert.equal(game.hostView().administration,null);
  for(const id of ['begin','step']){
   choice(game.publicView().choices,id);assert.equal(table(id).status,'accepted');
  }
  assert.notEqual(game.publicView().phase,'mutiny');
  const resumed=await fixture(n);resumed.campaign.turn=2;resumed.campaign.initialBoundary=false;
  const late=mount(resumed,'round-two');
  for(const id of ['begin','step','mutiny-open']){
   choice(late.game.publicView().choices,id);assert.equal(late.table(id).status,'accepted');
  }
  for(const p of resumed.campaign.players.filter(x=>x.id!==commandAuthority(resumed.campaign).player)){
   choice(late.game.personalView(p.id).general,'request:no');assert.equal(late.phone(p.id,'request:no').status,'accepted');
  }
  choice(late.game.publicView().choices,'mutiny-apply');
  assert.equal(late.table('mutiny-apply').status,'accepted');
 }
});
test('a temporary delegate sees the merged character but never inherits the absent player’s secret', async()=>{
 const s=await fixture(4);s.campaign.turn=2;s.campaign.initialBoundary=false;
 const donor=s.campaign.slots.find(x=>x.role==='engineer');
 const delegate=s.campaign.slots.find(x=>x.role==='security');
 const marker='PRIVATE objective marker';
 s.campaign.personal=[{recipient:donor.holder,text:marker}];
 s.modules.local.people.permanent={player:donor.holder,objective:'saboteur',target:null,progress:0,status:'pending'};
 const {game,ask}=mount(s);
 assert.ok(game.personalView(donor.holder).messages.some(m=>m.title==='Obiettivo riservato'));
 assert.ok(game.hostView().administration.slots.some(x=>x.id===donor.id));
 const request=ask({kind:'administration',contested:false,change:{kind:'temporaryControl',absent:[donor.holder],transfers:[{slot:donor.id,controller:delegate.holder}]}});
 assert.equal(game.host(request).status,'accepted');
 assert.equal(game.host(request).status,'replay');
 assert.ok(!game.expectedPlayers().includes(donor.holder));
 const inherited=game.personalView(delegate.holder);
 assert.ok(inherited.characters.some(x=>x.id===donor.id&&x.role==='Ingegnere / Comunicazioni'));
 for(const view of [inherited,game.publicView(),game.phoneSharedView()]){
  assert.ok(!JSON.stringify(view).includes(marker));assert.ok(!JSON.stringify(view).includes('saboteur'));
 }
});
test('loss of commander at second death preserves the deputy’s combined profession through military succession',async()=>{
 const s=await fixture(3);
 const captain=s.campaign.slots.find(x=>x.role==='commander');
 const deputy=s.campaign.slots.find(x=>x.role==='firstOfficer');
 captain.deaths=1;s.campaign.phase='encounter';
 s.campaign=recordDeaths(s.campaign,[{slot:captain.id,public:true}]).state;
 s.campaign={...s.campaign,phase:'boundary',initialBoundary:false,turn:2};
 const {game,table}=mount(s);
 choice(game.publicView().choices,'succession');
 assert.equal(table('succession').status,'accepted');
 assert.equal(commandAuthority(game.checkpoint().snapshot.campaign).player,deputy.holder);
 assert.equal(game.personalView(deputy.holder).characters[0].role,'Comandante / Primo ufficiale / Sicurezza');
 assert.ok(!game.expectedPlayers().includes(captain.holder));
});
