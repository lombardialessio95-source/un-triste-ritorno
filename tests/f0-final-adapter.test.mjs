import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGame,SessionMotor,DOMAIN_VERSION} from '../dist/game/f5/session-port.js';
import {genesisDomain,parseDurable,successor} from '../dist/saves/persistent.js';
import {GameplayBridge} from '../dist/network/gameplay-port.js';
test('new quota, legacy optional fields and exact galaxy preservation in schema 4',async()=>{
 const seed=await prepareGame(['Alfa','Beta','Gamma']);
 const cp=seed.checkpoint,w=cp.domain.snapshot;
 const counts=Object.values(w.galaxy.locations).reduce((a,k)=>(a[k]=(a[k]??0)+1,a),{});
 assert.deepEqual(counts,{planet:473,event:219,merchant:36});
 const legacy=structuredClone(w);delete legacy.campaign.crewDecisions;delete legacy.armoryCases;delete legacy.modules.local.config.puzzleTiming;
 // Legacy galaxy may differ from final quota; resume must not regenerate it.
 const cell=Object.keys(legacy.galaxy.locations).find(c=>legacy.galaxy.locations[c]==='planet');
 legacy.galaxy.locations[cell]='merchant';
 const old=await genesisDomain(cp.campaignId,cp.players,DOMAIN_VERSION,legacy);
 const parsed=await parseDurable(JSON.stringify(old));
 const motor=new SessionMotor(parsed.domain.snapshot,'restored-epoch');
 assert.deepEqual(motor.checkpoint().snapshot.galaxy,legacy.galaxy);
 assert.deepEqual(motor.checkpoint().snapshot.campaign.players,legacy.campaign.players);
 assert.equal(motor.hostView().clockActive,false);
 const next=await successor(parsed,0,crypto.randomUUID(),{version:DOMAIN_VERSION,snapshot:motor.checkpoint().snapshot});
 assert.equal(next.generation,1);assert.deepEqual(next.domain.snapshot.galaxy,legacy.galaxy);
});
test('phone cannot call administration or tick, tablet cannot tick unconfigured puzzle, pause gates host',async()=>{
 const cp=(await prepareGame(['A','B','C'])).checkpoint,epoch='gate-epoch';
 const motor=new SessionMotor(cp.domain.snapshot,epoch),players=cp.players.map(p=>p.playerId);
 const bridge=new GameplayBridge(motor,epoch,new Set(players));
 const bindings=players.map((playerId,i)=>({playerId,uid:'u'+i,epoch,generation:'g1'}));
 const req=(id,action)=>({id,epoch,revision:bridge.revision,action});
 assert.throws(()=>bridge.host('g1',req('closed',{id:'begin'})));
 bridge.align('g1',bindings);
 assert.notEqual(bridge.submit(bindings[0],req('forged-admin',{kind:'administration',contested:false,change:{kind:'temporaryControl',absent:[],transfers:[]}})).status,'accepted');
 assert.notEqual(bridge.submit(bindings[0],req('forged-clock',{kind:'tick',elapsedMs:500})).status,'accepted');
 assert.notEqual(bridge.host('g1',req('unconfigured',{kind:'tick',elapsedMs:500})).status,'accepted');
 assert.ok(!JSON.stringify(bridge.phoneView(bindings[0])).includes('"administration":'));
 const q=req('start',{id:'begin'});assert.equal(bridge.host('g1',q).status,'accepted');const rev=bridge.revision;
 assert.equal(bridge.host('g1',q).status,'replay');assert.equal(bridge.revision,rev);
 bridge.suspend();assert.throws(()=>bridge.host('g1',req('paused',{kind:'tick',elapsedMs:500})));
});
