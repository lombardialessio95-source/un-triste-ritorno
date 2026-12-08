import test from 'node:test';
import assert from 'node:assert/strict';
import { roles } from '../dist/game/f1/index.js';
import { createGalaxy, quotaLayout, drawUsefulHint, excludes, newVoyage } from '../dist/game/f2/index.js';

const rng={between(s,min,max){return {state:s+1,value:min+s%(max-min+1)};}};
const baseHp={commander:100,firstOfficer:110,security:120,engineer:90,communications:80,medic:90,ensign:80};
const setup={id:'finals',players:roles.map((_,i)=>({id:'p'+i,name:'N'+i})),baseHp,
 assignments:roles.map((role,i)=>({id:'s'+i,holder:'p'+i,label:role,role}))};
const puzzles={easy:{length:3,stepMax:3},medium:{length:4,stepMax:4},hard:{length:5,stepMax:5}};
let serial=0;
function q(v,a,id='r'+(++serial)){return {id,epoch:'rv',revision:v.revision(),action:a};}
function ok(r){assert.equal(r.status,'accepted',JSON.stringify(r));}
function proceed(v,d){ok(v.applyF1(q(v,{kind:'begin'})));for(const s of ['opening','mutiny','emergency'])ok(v.applyF1(q(v,{kind:'complete',step:s})));
 ok(v.submit('p0',q(v,{kind:'propose',destination:d})));ok(v.applyF1(q(v,{kind:'complete',step:'encounter'})));}

test('2.67/14: exact global counts across several shuffled layouts; target excluded',()=>{
 const counts=g=>Object.values(g.locations).reduce((acc,k)=>({...acc,[k]:(acc[k]??0)+1}),{});
 const maps=[0,19,80,777].map(n=>createGalaxy(rng,n,quotaLayout(rng)).galaxy);
 for(const g of maps){assert.deepEqual(counts(g),{planet:473,event:219,merchant:36});assert.equal(g.locations[g.target],undefined);}
 assert.equal(new Set(maps.map(g=>JSON.stringify(g.locations))).size,4);
});
test('2.67/15: weighted fallback when advertised precision exhausted, none when no candidate can be excluded',()=>{
 const g=createGalaxy(rng,0,quotaLayout(rng)).galaxy;
 const encrypted=Object.keys(g.locations).map((value,i)=>({id:'h'+i,hint:{kind:'coordinate',value},decoded:false,attemptedTurn:null}));
 const result=drawUsefulHint(g,encrypted,rng,0);assert.ok(result.hint);assert.notEqual(result.hint.kind,'coordinate');
 assert.equal(excludes(result.hint,g.target),false);
 const exhausted=drawUsefulHint({...g,visited:Object.keys(g.locations)},[],rng,0);
 assert.equal(exhausted.hint,null);
});
test('2.67/16: puzzle timer uses active time only; abandoning or timing out spends once',()=>{
 const v=newVoyage(setup,'rv',{random:rng,baseHp,puzzles,puzzleTiming:{memory:{easy:{revealMs:100,answerMs:200},hard:{revealMs:40,answerMs:60}}}},0,
  (state,cells)=>({state,kinds:cells.map(()=> 'planet')}));
 proceed(v,'112');
 ok(v.apply(q(v,{kind:'grantHint',clue:'enc',level:'coordinate'})));
 ok(v.apply(q(v,{kind:'openPuzzle',clue:'enc',slot:'s4',puzzle:'memory'})));
 assert.equal(v.personalView('p4').challenges[0].remainingMs,100);
 v.setPaused(true);
 assert.equal(v.apply(q(v,{kind:'tickPuzzles',elapsedMs:50})).status,'paused');
 assert.equal(v.personalView('p4').challenges[0].remainingMs,100);
 v.setPaused(false);
 ok(v.apply(q(v,{kind:'tickPuzzles',elapsedMs:125})));
 assert.equal(v.personalView('p4').challenges[0].stage,'answer');
 assert.equal(v.personalView('p4').challenges[0].remainingMs,175);
 const cancel=q(v,{kind:'abandonPuzzle',clue:'enc'});
 ok(v.submit('p4',cancel));assert.equal(v.submit('p4',cancel).status,'replay');
 assert.ok(v.personalView('p4').slots.find(x=>x.id==='s4').used);
 assert.ok(v.publicView('1').ciphers.includes('enc'));
 assert.equal(v.apply(q(v,{kind:'openPuzzle',clue:'enc',slot:'s3',puzzle:'memory'})).status,'rejected');
 ok(v.apply(q(v,{kind:'grantHint',clue:'timeout',level:'prefix'})));
 // The independent hard profile expires through both stages in one active tick.
 ok(v.apply(q(v,{kind:'openPuzzle',clue:'timeout',slot:'s3',puzzle:'memory'})));
 assert.equal(v.personalView('p3').challenges[0].remainingMs,40);
 ok(v.apply(q(v,{kind:'tickPuzzles',elapsedMs:100})));
 assert.equal(v.personalView('p3').challenges.length,0);
 assert.equal(v.personalView('p3').slots[0].used,true);
 assert.ok(v.publicView('1').ciphers.includes('timeout'));
});
test('2.67/17: full-health actions cost nothing; commander settles contested armory exactly once',()=>{
 const v=newVoyage(setup,'rv',{random:rng,baseHp,puzzles},0,(state,cells)=>({state,kinds:cells.map(()=> 'merchant')}));
 proceed(v,'112');
 const full=v.submitF1('p5',q(v,{kind:'heal',actor:'s5',target:'s4'}));assert.equal(full.status,'rejected');
 assert.equal(v.publicView('1').ship.medical,10);assert.equal(v.personalView('p5').slots[0].used,false);
 const fullHull=v.submitF1('p3',q(v,{kind:'repair',actor:'s3'}));assert.equal(fullHull.status,'rejected');
 assert.equal(v.publicView('1').ship.materials,10);assert.equal(v.personalView('p3').slots[0].used,false);
 const kit=v.publicView('1').market.items.find(x=>x.slot==='accessory');
 ok(v.submit('p0',q(v,{kind:'buyItem',item:kit.id})));
 ok(v.submit('p1',q(v,{kind:'equip',actor:'s1',slot:'accessory',item:kit.id})));
 ok(v.submit('p2',q(v,{kind:'contestEquip',actor:'s2',item:kit.id})));
 assert.equal(v.applyF1(q(v,{kind:'finishOperations'})).reason,'armory-dispute');
 assert.equal(v.submit('p2',q(v,{kind:'resolveEquip',item:kit.id,winner:'s2'})).status,'rejected');
 const verdict=q(v,{kind:'resolveEquip',item:kit.id,winner:'s2'});
 ok(v.submit('p0',verdict));assert.equal(v.submit('p0',verdict).status,'replay');
 assert.deepEqual(v.personalView('p1').slots[0].equipment,[]);
 assert.deepEqual(v.personalView('p2').slots[0].equipment,[kit.id]);
});
