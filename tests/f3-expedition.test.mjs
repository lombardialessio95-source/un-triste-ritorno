import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCampaign } from '../dist/game/f1/campaign.js';
import { roles } from '../dist/game/f1/model.js';
import { createDungeon, reachable } from '../dist/game/f3/expedition-dungeon.js';
import { prepareExpedition, expeditionAction, expeditionPublic, expeditionPersonal, reconcileExpedition } from '../dist/game/f3/expedition.js';

const random={between:(s,min,max)=>{const state=(Math.imul(s,1664525)+1013904223)>>>0;return {state,value:min+state%(max-min+1)};}};
const favor={between:(state,min,max)=>({state:state+1,value:state===2?max:min})};
const baseHp={commander:100,firstOfficer:110,security:120,engineer:90,communications:80,medic:90,ensign:80};
const setup={id:'ship',baseHp,players:roles.map((_,i)=>({id:'p'+i,name:'Crew '+i})),
  assignments:roles.map((role,i)=>({id:'s'+i,label:'Slot '+i,holder:'p'+i,role}))};

test('F3 dungeon: profiles, themes, safe fuel, return paths and eligible fuel quantities',()=>{
  const themes=new Set(), profiles=new Set();
  for(let seed=0;seed<85;seed++){
    const {dungeon:d}=createDungeon('visit',1,random,seed);
    assert.equal(d.rooms[0].kind,'entry');assert.equal(d.rooms[0].foes.length,0);
    assert.ok(d.rooms.length>=(d.special?20:10)&&d.rooms.length<=(d.special?30:20));
    themes.add(d.theme);profiles.add(''+d.special+d.favorable);
    const isOpen=p=>!p.gate&&!p.hidden, full=reachable(d,d.entry,isOpen,()=>true);
    assert.equal(full.size,d.rooms.length);assert.ok(d.paths.filter(isOpen).length>=d.rooms.length);
    const safe=reachable(d,d.entry,isOpen,id=>d.rooms.find(r=>r.id===id)?.foes.length===0);
    const fuels=d.rooms.flatMap(r=>r.deposits.filter(x=>x.resource==='fuel').map(x=>({room:r.id,easy:x.easy})));
    const limit=d.favorable?d.special?[2,4]:[1,3]:d.special?[2,4]:[1,2];
    assert.ok(fuels.length>=limit[0]&&fuels.length<=limit[1]);
    assert.equal(fuels.filter(x=>x.easy).length,d.favorable?1:0);
    for(const f of fuels)if(f.easy)assert.ok(safe.has(f.room)&&safe.get(f.room)<=3);
    else assert.ok((full.get(f.room)??0)>3);
    assert.ok(d.rooms.some(r=>r.deposits.some(x=>x.resource!=='fuel')));
    for(const r of d.rooms)if(r.foes.length)assert.ok(r.foes.length>=(d.special?3:1)&&r.foes.length<=6);
  }
  assert.equal(themes.size,5);assert.equal(profiles.size,4);
});

test('F3 expedition: max 4, private deposits, rule 183, partial delivery and safe retreat',()=>{
  const d=createDungeon('visit',1,favor,0).dungeon,ctx={catalog:[]};
  let c={...createCampaign(setup),phase:'encounter'},e=prepareExpedition(d);
  const step=(p,a,context=ctx)=>{const x=expeditionAction(c,e,p,a,context);if(typeof x==='string')return x;({campaign:c,expedition:e}=x);return x;};
  assert.equal(expeditionPublic(c,e).rooms.length,0);
  assert.equal(step('p1',{kind:'dispatch',slots:['s3'],medical:3}),'dispatch');
  assert.equal(step('p0',{kind:'dispatch',slots:['s1','s2','s3','s4','s5'],medical:3}),'dispatch');
  assert.notEqual(typeof step('p0',{kind:'dispatch',slots:['s3','s5'],medical:3}),'string');
  assert.equal(c.ship.medical,7);
  const easy=d.rooms.find(r=>r.deposits.some(d=>d.easy));
  step('p3',{kind:'move',actor:'s3',room:d.rooms[1].id});step('p3',{kind:'move',actor:'s3',room:easy.id});
  const dep=easy.deposits.find(d=>d.easy);
  assert.equal(expeditionPersonal(c,e,'p1').rooms.length,0);
  assert.ok(!JSON.stringify(expeditionPublic(c,e)).includes(dep.id));
  step('p3',{kind:'gather',actor:'s3',deposit:dep.id});
  assert.equal(e.loot.fuel,2);assert.equal(c.ship.fuel,10);
  assert.equal(step('p3',{kind:'gather',actor:'s3',deposit:dep.id}),'deposit');
  step('p5',{kind:'return',actor:'s5'});
  assert.equal(c.ship.fuel,12);assert.equal(e.medical,3);assert.equal(c.ship.medical,7);
  step('p0',{kind:'retreat'},{...ctx,blockedRooms:[easy.id]});
  assert.equal(e.status,'active');
  const resolved=reconcileExpedition(c,e,ctx);
  assert.equal(resolved.expedition.status,'closed');assert.equal(resolved.campaign.ship.medical,10);
  assert.equal(resolved.campaign.ship.fuel,12);
});

test('F3 action boundary: unknown actions, late exploration and stale visits cannot mutate campaign',()=>{
  const raw=createDungeon('visit',1,favor,0).dungeon,ctx={catalog:[]};
  const entry={...raw.rooms[0],event:{id:'testlocker',type:'locker',item:{id:'gear',slot:'weapon',rarity:'common'}}};
  const d={...raw,rooms:[entry,...raw.rooms.slice(1)]};
  const c={...createCampaign(setup),phase:'encounter'};
  const initial=prepareExpedition(d);
  assert.equal(expeditionAction(c,initial,'p0',{kind:'dispatch',slots:'s3',medical:0},ctx),'dispatch');
  const ready=expeditionAction(c,initial,'p0',{kind:'dispatch',slots:['s3'],medical:2},ctx);
  assert.equal(expeditionAction(ready.campaign,ready.expedition,'p3',{kind:'unknown',actor:'s3'},ctx),'expedition-action');
  assert.equal(ready.expedition.loot.items.length,0);
  assert.equal(ready.expedition.resolved.length,0);
  const late={...ready.campaign,phase:'return'};
  assert.equal(expeditionAction(late,ready.expedition,'p3',{kind:'move',actor:'s3',room:d.rooms[1].id},ctx),'path');
  assert.deepEqual(expeditionPersonal(late,ready.expedition,'p3').rooms[0].destinations,[]);
  const stale={...ready.expedition,retreat:true,loot:{fuel:5,materials:0,items:[]}};
  const nextTurn={...late,turn:2};
  assert.deepEqual(reconcileExpedition(nextTurn,stale,ctx),{campaign:nextTurn,expedition:stale});
});

test('F3 merchant sends only authorized trade fields to the tablet and retains private trades until return',()=>{
  const raw=createDungeon('visit',1,favor,0).dungeon,ctx={catalog:[]};
  const entry={...raw.rooms[0],event:{id:'market_event',type:'merchant',market:{
    id:'market',turn:1,stock:{materials:2,medical:2,items:[]}
  }}};
  const d={...raw,connected:false,rooms:[entry,...raw.rooms.slice(1)]};
  const c={...createCampaign(setup),phase:'encounter'};
  const ready=expeditionAction(c,prepareExpedition(d),'p0',{kind:'dispatch',slots:['s3'],medical:0},ctx);
  assert.equal(expeditionAction(ready.campaign,ready.expedition,'p3',{kind:'trade',room:entry.id,action:null},ctx),'trade');
  const purchase=expeditionAction(ready.campaign,ready.expedition,'p3',{kind:'trade',room:entry.id,
    action:{kind:'buyLot',item:'medical',extra:'PRIVATE_REQUEST_METADATA'}},ctx);
  assert.equal(purchase.campaign.ship.fuel,9);
  assert.equal(purchase.expedition.medical,3);
  assert.deepEqual(expeditionPublic(purchase.campaign,purchase.expedition).trades,[]);
  const back=expeditionAction(purchase.campaign,purchase.expedition,'p3',{kind:'return',actor:'s3'},ctx);
  const board=expeditionPublic(back.campaign,back.expedition);
  assert.deepEqual(board.trades,[{player:'p3',room:entry.id,action:{kind:'buyLot',item:'medical'}}]);
  assert.doesNotMatch(JSON.stringify(board),/PRIVATE_REQUEST_METADATA/);
  assert.equal(back.campaign.ship.medical,13);
});
