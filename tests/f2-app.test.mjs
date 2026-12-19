import assert from 'node:assert/strict';
import test from 'node:test';
import { createCampaign, newRun, roles } from '../dist/game/f1/index.js';
import { coordinates, createGalaxy, newVoyage, resumeVoyage, excludes, usefulHints, createPuzzle, prompt,
  verifyAnswer, yieldFor, createMarket, planetTrade, itemBonus } from '../dist/game/f2/index.js';

const baseHp={commander:100,firstOfficer:110,security:120,engineer:90,communications:80,medic:90,ensign:80};
const settings={ baseHp,puzzles:{easy:{length:3,stepMax:2},medium:{length:4,stepMax:4},hard:{length:5,stepMax:9}},
  random:{between:(n,min,max)=>({state:n+1,value:min+n%(max-min+1)})} };
const setup={id:'ship',baseHp,players:roles.map((_,i)=>({id:'p'+i,name:'Crew '+i})),
  assignments:roles.map((role,i)=>({id:'s'+i,label:'Slot '+i,holder:'p'+i,role}))};
const layout=(state,cells)=>({state,kinds:cells.map(x=>x==='113'?'merchant':x==='114'?'event':'planet')});
const fresh=()=>newVoyage(setup,'ep',settings,0,layout);
let serial=0;
const rq=(v,action,opts={})=>({epoch:'ep',id:'f2_'+(++serial),revision:v.revision(),action,...opts});
const ok=r=>assert.equal(r.status,'accepted',JSON.stringify(r));
const f=(v,action)=>v.applyF1(rq(v,action));
const host=(v,action)=>v.apply(rq(v,action));
const send=(v,actor,action)=>v.submit(actor,rq(v,action));
const s=(v,step)=>ok(f(v,{kind:'complete',step}));
const start=v=>{ok(f(v,{kind:'begin'}));s(v,'opening');if(v.publicView('1').phase==='mutiny')s(v,'mutiny');s(v,'emergency');};
const enter=(v,destination)=>{ok(send(v,'p0',{kind:'propose',destination}));s(v,'encounter');};
function close(v) {
  ok(f(v,{kind:'finishOperations'}));ok(host(v,{kind:'passiveIntercept',clue:'passive_'+serial}));
  s(v,'passiveIntercept');s(v,'return');ok(v.submitF1('p0',rq(v,{kind:'confirmEnd'})));
  s(v,'mirrorPenalty');s(v,'alienDebt');s(v,'hiddenFuel');ok(f(v,{kind:'closeSurvival'}));
  if(v.publicView('1').phase!=='terminal'){s(v,'expiry');ok(f(v,{kind:'sealJournal'}));}
}

test('grid 729, 9 sectors, secret target, true 1/9/81 exclusions, excluded coordinates stay reachable',()=>{
  assert.equal(new Set(coordinates).size,729);
  const g=createGalaxy(settings.random,0,layout).galaxy;
  assert.equal(Object.keys(g.locations).length,728);
  assert.equal(g.target,'111');
  const v=fresh();
  for(const k of '123456789')assert.equal(v.publicView(k).map.length,81);
  assert.doesNotMatch(JSON.stringify(v.publicView('1')),/"target"|"locations"|"random"/);
  for(const [k,n] of [['coordinate',1],['prefix',9],['digit',81]]) {
    const h=usefulHints(g,[],k)[0];assert.ok(h);
    assert.equal(coordinates.filter(x=>excludes(h,x)).length,n);assert.equal(excludes(h,g.target),false);
    assert.ok(!usefulHints(g,[{id:'h',hint:h,decoded:false,attemptedTurn:null}],k).some(x=>JSON.stringify(x)===JSON.stringify(h)));
  }
  assert.throws(()=>createGalaxy(settings.random,0,state=>({state,kinds:[]})),/invalid-layout/);
});

test('route checks authority, spends once, never revisits; space commerce and armory use one ledger',()=>{
  const v=fresh();start(v);
  assert.equal(send(v,'p1',{kind:'propose',destination:'113'}).reason,'proposal');
  const jump=rq(v,{kind:'propose',destination:'113'});
  ok(v.submit('p0',jump));assert.equal(v.submit('p0',jump).status,'replay');
  let pub=v.publicView('1');
  assert.equal(pub.ship.fuel,9);assert.equal(pub.destination,'merchant');
  assert.equal(pub.map.find(x=>x.id==='113').kind,'current');
  assert.equal(pub.market.materials,2);
  assert.equal(send(v,'p1',{kind:'buyLot',item:'materials'}).reason,'trade');
  const lot=rq(v,{kind:'buyLot',item:'materials'});
  ok(v.submit('p0',lot));assert.equal(v.submit('p0',lot).status,'replay');
  assert.equal(v.submitF1('p0',{...lot,action:{kind:'confirmEnd'}}).status,'collision');
  ok(send(v,'p0',{kind:'buyLot',item:'materials'}));
  assert.equal(send(v,'p0',{kind:'buyLot',item:'materials'}).reason,'trade');
  ok(send(v,'p0',{kind:'buyItem',item:'m113_accessory'}));
  s(v,'encounter');
  ok(send(v,'p4',{kind:'equip',actor:'s4',slot:'accessory',item:'m113_accessory'}));
  assert.equal(v.personalView('p4').slots[0].maxHp,baseHp.communications+10);
  assert.equal(send(v,'p2',{kind:'equip',actor:'s2',slot:'accessory',item:'m113_accessory'}).reason,'equipment');
  ok(send(v,'p4',{kind:'equip',actor:'s4',slot:'accessory',item:null}));
  ok(send(v,'p0',{kind:'sellItem',item:'m113_accessory'}));
  assert.equal(send(v,'p0',{kind:'sellItem',item:'m113_accessory'}).reason,'trade');
  assert.equal(v.publicView('1').ship.materials,16);
  assert.equal(v.publicView('1').ship.fuel,6);
  close(v);
  const cp=v.checkpoint();
  assert.equal(cp.kind,'turn-end');
  const restored=resumeVoyage(cp.snapshot,'ep',settings);
  assert.deepEqual(restored.publicView('1'),v.publicView('1'));
  start(restored);assert.equal(send(restored,'p0',{kind:'propose',destination:'113'}).reason,'proposal');
});

test('last fuel may buy or win; authorized recovery before exhaustion; no automatic defeat on an ordinary arrival',()=>{
  const v=fresh();start(v);ok(send(v,'p0',{kind:'propose',destination:'113'}));
  ok(host(v,{kind:'settledResources',delta:{fuel:-8}}));
  ok(send(v,'p0',{kind:'buyLot',item:'medical'}));
  assert.equal(v.publicView('1').ship.fuel,0);assert.equal(v.publicView('1').outcome,null);
  ok(host(v,{kind:'settledResources',delta:{fuel:1}}));s(v,'encounter');close(v);
  start(v);ok(send(v,'p0',{kind:'propose',destination:'111'}));
  assert.equal(v.publicView('1').ship.fuel,0);assert.equal(v.publicView('1').outcome,'victory');
  assert.equal(v.checkpoint().kind,'terminal');
  const lost=fresh();start(lost);enter(lost,'112');ok(host(lost,{kind:'settledResources',delta:{fuel:-9}}));close(lost);
  assert.equal(lost.publicView('1').outcome,'defeat');
});

test('double command refusal is free; mirror marks only actual arrival; cursed hull precedes arrival',()=>{
  const v=fresh();start(v);ok(send(v,'p0',{kind:'propose',destination:'114'}));
  for(const effect of ['dual','mirror','curse'])ok(host(v,{kind:'activate',effect}));
  s(v,'encounter');close(v);start(v);
  let before=v.publicView('1');
  ok(send(v,'p0',{kind:'propose',destination:'119'}));
  assert.equal(send(v,'p2',{kind:'routeVote',destination:'119',approve:true}).reason,'approval');
  ok(send(v,'p1',{kind:'routeVote',destination:'119',approve:false}));
  assert.equal(v.publicView('1').ship.fuel,before.ship.fuel);
  assert.equal(send(v,'p0',{kind:'propose',destination:'119'}).reason,'proposal');
  ok(send(v,'p0',{kind:'propose',destination:'111'}));ok(send(v,'p1',{kind:'routeVote',destination:'111',approve:true}));
  const after=v.publicView('1');
  assert.equal(after.ship.fuel,before.ship.fuel-1);
  assert.ok(after.ship.hull<before.ship.hull);
  assert.equal(after.map.find(x=>x.id==='111').kind,'candidate');
  assert.equal(after.outcome,null);
  assert.equal(after.map.filter(x=>x.kind==='current').length,1);
});

test('four puzzle generators: univocal verification and no solution in answer projection',()=>{
  for(const k of ['memory','symbols','number','logic'])for(const d of ['easy','medium','hard']) {
    const made=createPuzzle(k,d,settings.puzzles,settings.random,4);
    const p=made.puzzle;
    assert.deepEqual(made,createPuzzle(k,d,settings.puzzles,settings.random,4));
    const ans=p.next??p.order??p.sequence;
    assert.ok(verifyAnswer(p,ans));assert.equal(verifyAnswer(p,0),false);
    const publicPrompt=prompt(p,'answer');
    for(const key of ['next','order','sequence'])assert.equal(Object.hasOwn(publicPrompt,key),false);
    if(k==='number')assert.equal(p.prefix[1]-p.prefix[0],p.next-p.prefix.at(-1));
    if(k==='logic')assert.equal(p.before.length,p.tokens.length-1);
  }
});

test('cipher survives an error, an attempt uses that slot, and successful clue never excludes the winner',()=>{
  const v=fresh();start(v);enter(v,'112');
  ok(host(v,{kind:'grantHint',clue:'clueA',level:'coordinate'}));
  ok(host(v,{kind:'openPuzzle',clue:'clueA',slot:'s4',puzzle:'memory'}));
  const secret=v.personalView('p4').challenges[0].puzzle.sequence;
  assert.equal(v.personalView('p3').challenges.length,0);
  assert.equal(send(v,'p4',{kind:'answer',clue:'clueA',answer:secret}).reason,'decipher');
  ok(host(v,{kind:'hidePuzzle',clue:'clueA'}));
  assert.equal(Object.hasOwn(v.personalView('p4').challenges[0].puzzle,'sequence'),false);
  v.setPaused(true);
  assert.equal(send(v,'p4',{kind:'answer',clue:'clueA',answer:['0']}).status,'paused');
  v.setPaused(false);
  ok(send(v,'p4',{kind:'answer',clue:'clueA',answer:['0']}));
  assert.ok(v.publicView('1').ciphers.includes('clueA'));
  assert.ok(v.personalView('p4').slots[0].used);
  assert.equal(host(v,{kind:'openPuzzle',clue:'clueA',slot:'s3',puzzle:'logic'}).reason,'decipher');
  close(v);start(v);enter(v,'115');
  ok(host(v,{kind:'openPuzzle',clue:'clueA',slot:'s4',puzzle:'symbols'}));
  const symbols=v.personalView('p4').challenges[0].puzzle.sequence;
  ok(host(v,{kind:'hidePuzzle',clue:'clueA'}));
  ok(send(v,'p4',{kind:'answer',clue:'clueA',answer:symbols}));
  const pub=v.publicView('1');
  assert.ok(pub.clues.find(x=>x.id==='clueA'));assert.equal(pub.map[0].kind,'candidate');
  assert.ok(pub.map.some(c=>c.kind==='excluded'&&c.selectable));
});

test('planet merchant authority, expedition custody and guaranteed easy deposit are separate from ship armory',()=>{
  const b=createCampaign(setup);
  const campaign={...b,phase:'encounter',slots:b.slots.map(x=>['s1','s2','s3'].includes(x.id)?{...x,location:{room:'trade'}}:x)};
  const {market}=createMarket('planetA',campaign.turn,settings.random,0);
  const visit={market,room:'trade',connected:false,combat:false,entered:['s3','s2','s1'],materials:0,medical:0,loot:[]};
  assert.equal(planetTrade(campaign,'p2',visit,{kind:'buyLot',item:'medical'},market.stock.items),null);
  const bought=planetTrade(campaign,'p1',visit,{kind:'buyLot',item:'medical'},market.stock.items);
  assert.equal(bought.visit.medical,3);assert.equal(bought.campaign.ship.medical,10);assert.equal(bought.campaign.ship.fuel,9);
  const weapon=market.stock.items[0];assert.equal(itemBonus(weapon),4);
  const equipped=planetTrade(bought.campaign,'p1',bought.visit,{kind:'buyItem',item:weapon.id},market.stock.items,'s2');
  assert.ok(equipped.campaign.slots.find(s=>s.id==='s2').equipment.includes(weapon.id));
  assert.equal(equipped.campaign.armory.length,0);
  const sold=planetTrade(equipped.campaign,'p1',equipped.visit,{kind:'sellItem',item:weapon.id},market.stock.items,'s2');
  assert.equal(sold.campaign.ship.fuel,8);
  assert.equal(planetTrade(sold.campaign,'p1',sold.visit,{kind:'sellItem',item:weapon.id},market.stock.items,'s2'),null);
  const engineer=campaign.slots.find(x=>x.role==='engineer');
  assert.equal(yieldFor(engineer,'fuel'),3);assert.equal(yieldFor(engineer,'fuel',true),2);
  assert.equal(yieldFor({...engineer,role:'ensign'},'fuel',true),1);
});

test('last survivor after first death: only the empty confirmation advances, pause and defeat guards stay',()=>{
  const game=newRun(setup,'ep');
  const g=a=>game.apply(rq(game,a)), op=(p,a)=>game.submit(p,rq(game,a)), complete=step=>ok(g({kind:'complete',step}));
  function opening(replace=false) {
    ok(g({kind:'begin'}));if(replace)ok(g({kind:'replaceOpening',choices:[]}));
    complete('opening');if(game.snapshot().phase==='mutiny')complete('mutiny');complete('emergency');
    ok(g({kind:'arrival',result:'continuing',hull:100,fuel:9}));complete('encounter');
  }
  function beforeConfirm(){ok(g({kind:'finishOperations'}));complete('passiveIntercept');complete('return');}
  function afterConfirm(){complete('mirrorPenalty');complete('alienDebt');complete('hiddenFuel');
    ok(g({kind:'closeSurvival'}));complete('expiry');ok(g({kind:'sealJournal'}));}
  const others=roles.slice(1).map((_,i)=>({slot:'s'+(i+1),public:true}));
  opening();ok(g({kind:'death',deaths:others}));beforeConfirm();
  assert.equal(g({kind:'continueUnstaffed'}).reason,'command');ok(op('p0',{kind:'confirmEnd'}));afterConfirm();
  opening(true);
  ok(g({kind:'death',deaths:[...others,{slot:'s0',public:true}]}));
  assert.equal(g({kind:'continueUnstaffed'}).reason,'command');
  beforeConfirm();game.setPaused(true);assert.equal(g({kind:'continueUnstaffed'}).status,'paused');
  game.setPaused(false);ok(g({kind:'continueUnstaffed'}));
  assert.equal(game.snapshot().phase,'mirrorPenalty');assert.equal(game.snapshot().outcome,null);
  afterConfirm();opening(true);
  const survivor=game.snapshot().slots.find(x=>x.id==='s0');
  assert.equal(survivor.life,'active');assert.equal(survivor.deaths,1);assert.equal(survivor.incarnation,2);
  ok(g({kind:'death',deaths:[{slot:'s0',public:true}]}));
  assert.equal(game.snapshot().outcome,'defeat');
  const voyage=fresh();start(voyage);enter(voyage,'112');
  ok(f(voyage,{kind:'death',deaths:others}));close(voyage);
  ok(f(voyage,{kind:'begin'}));ok(f(voyage,{kind:'replaceOpening',choices:[]}));
  s(voyage,'opening');s(voyage,'mutiny');s(voyage,'emergency');enter(voyage,'115');
  ok(f(voyage,{kind:'death',deaths:[...others,{slot:'s0',public:true}]}));
  ok(f(voyage,{kind:'finishOperations'}));ok(host(voyage,{kind:'passiveIntercept',clue:'afterDeath'}));
  s(voyage,'passiveIntercept');
  voyage.setPaused(true);assert.equal(f(voyage,{kind:'complete',step:'return'}).status,'paused');
  voyage.setPaused(false);s(voyage,'return');
  assert.equal(voyage.publicView('1').phase,'mirrorPenalty');
  s(voyage,'mirrorPenalty');s(voyage,'alienDebt');s(voyage,'hiddenFuel');
  ok(f(voyage,{kind:'closeSurvival'}));s(voyage,'expiry');ok(f(voyage,{kind:'sealJournal'}));
  assert.equal(voyage.checkpoint().kind,'turn-end');
  ok(f(voyage,{kind:'begin'}));ok(f(voyage,{kind:'replaceOpening',choices:[]}));
  assert.equal(voyage.personalView('p0').slots[0].incarnation,2);

});
