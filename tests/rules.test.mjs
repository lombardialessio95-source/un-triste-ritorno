import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, get, set, update } from 'firebase/database';
let env;
const fixtureCode = name => [...name].reduce((n,c)=>BigInt.asUintN(64,n*131n+BigInt(c.charCodeAt(0))),0n).toString(16).padStart(16,'0').toUpperCase();
const root = 'rooms/'+fixtureCode('r1');
const db = uid => env.authenticatedContext(uid).database();
const r = (uid,path) => ref(db(uid),`${root}/${path}`);
const ping = {id:'c1',epoch:'e1',kind:'PING'};
before(async()=>{
  env = await initializeTestEnvironment({projectId:'demo-un-triste-ritorno',database:{host:'127.0.0.1',port:9000,rules:readFileSync('database.rules.json','utf8')}});
  await env.clearDatabase();
  await seed('r1','tablet',['p1','p2']);
  await assertSucceeds(set(r('tablet','private/p1'),{notice:'one'}));
  await assertSucceeds(set(r('tablet','private/p2'),{notice:'two'}));
});
after(async()=>{ await env?.cleanup(); });
test('public only for owner/member; room/root blocked',async()=>{
  await assertSucceeds(get(r('p1','public'))); await assertSucceeds(get(r('tablet','public')));
  await assertFails(get(r('stranger','public'))); await assertFails(get(ref(env.unauthenticatedContext().database(),`${root}/public`)));
  await assertFails(get(ref(db('p1'),root))); await assertFails(get(ref(db('tablet'),root))); await assertFails(get(ref(db('tablet'),'rooms')));
});
test('owner-only state and membership, no extra state fields',async()=>{
  await assertFails(set(r('p1','public/counter'),2)); await assertFails(set(r('p1','members/stranger'),true)); await assertFails(set(r('p1','ownerUid'),'p1'));
  await assertFails(set(r('tablet','public/secret'),'x')); await assertFails(set(r('tablet','public/counter'),1.5)); await assertFails(set(r('tablet','public'),null));
  await assertSucceeds(set(r('tablet','public/counter'),1));
});
test('private projection isolated and owner-writable only',async()=>{
  assert.equal((await assertSucceeds(get(r('p1','private/p1')))).val().notice,'one');
  await assertFails(get(r('p1','private/p2'))); await assertFails(get(r('stranger','private/p1'))); await assertFails(set(r('p1','private/p1'),{notice:'x'}));
  await assertSucceeds(get(r('tablet','private/p2')));
});
test('member command create only, no impersonation, stale or malformed',async()=>{
  await assertSucceeds(set(r('p1','commands/p1/c1'),ping)); await assertSucceeds(get(r('tablet','commands')));
  await assertFails(set(r('p1','commands/p1/c1'),ping)); await assertFails(set(r('p1','commands/p1/c1'),null)); await assertFails(set(r('p1','commands/p2/c1'),ping));
  await assertFails(set(r('stranger','commands/stranger/c1'),ping)); await assertFails(get(r('p2','commands/p1')));
  await assertFails(set(r('p1','commands/p1/c2'),{...ping,id:'c2',epoch:'old'})); await assertFails(set(r('p1','commands/p1/c2'),{...ping,id:'c2',extra:true}));
});
test('revoked member loses access',async()=>{
  await assertSucceeds(set(r('tablet','members/p1'),null)); await assertFails(get(r('p1','public'))); await assertFails(get(r('p1','private/p1'))); await assertFails(set(r('p1','commands/p1/c2'),{...ping,id:'c2'}));
});
test('other room stays isolated', async()=>{
  await assertSucceeds(set(roomRef('other-tablet','r2'),{ownerUid:'other-tablet',public:{epoch:'e2',counter:0}}));
  await assertFails(get(roomRef('tablet','r2','public')));
  await assertFails(get(r('other-tablet','public')));
});
test('real anonymous auth through local emulator',async()=>{
  const {initializeApp,deleteApp}=await import('firebase/app');
  const {getAuth,connectAuthEmulator,signInAnonymously}=await import('firebase/auth');
  const app=initializeApp({projectId:'demo-un-triste-ritorno',apiKey:'demo-key'},'auth-f0a-test');
  try {
    const auth=getAuth(app); connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
    const {user}=await signInAnonymously(auth); assert.ok(user.uid); assert.equal(user.isAnonymous,true);
  } finally { await deleteApp(app); }
});

const roomRef=(uid,room,path='')=>ref(db(uid),'rooms/'+fixtureCode(room)+(path?'/'+path:''));
import { randomUUID } from 'node:crypto';
async function grant(room,owner,uid,id=randomUUID()){
  await assertSucceeds(set(roomRef(uid,room,'requests/'+uid),{name:uid}));
  await assertSucceeds(update(roomRef(owner,room),{['admissions/'+uid]:{status:'accepted',playerId:id},['members/'+uid]:true,['players/'+id]:uid}));
}
async function seed(room,owner,members){
  await assertSucceeds(set(roomRef(owner,room),{ownerUid:owner,public:{epoch:'e1',counter:0}}));
  for(const uid of members){
    await grant(room,owner,uid);
    await assertSucceeds(set(roomRef(owner,room,'private/'+uid),{notice:room+'-'+uid}));
  }
}
async function value(uid,room,path){return (await assertSucceeds(get(roomRef(uid,room,path)))).val();}
test('F0AT-L02 required fields, partial updates and intentional deletions',async()=>{
  const room='fields',owner='fields-owner',p='fields-phone';await seed(room,owner,[p]);
  const pub=roomRef(owner,room,'public'),priv=roomRef(owner,room,'private/'+p);
  for(const field of ['epoch','counter']){
    await assertFails(set(roomRef(owner,room,'public/'+field),null));
    await assertFails(update(pub,{[field]:null}));
    assert.deepEqual(await value(owner,room,'public'),{epoch:'e1',counter:0});
  }
  await assertFails(update(pub,{counter:1.5}));await assertFails(update(pub,{epoch:'bad/path'}));
  await assertFails(update(pub,{extra:true}));await assertFails(set(pub,null));
  await assertSucceeds(update(pub,{counter:2}));await assertSucceeds(update(pub,{epoch:'e2'}));
  assert.deepEqual(await value(owner,room,'public'),{epoch:'e2',counter:2});
  await assertFails(update(priv,{notice:22}));await assertFails(update(priv,{extra:true}));
  await assertSucceeds(update(priv,{notice:'valid'}));assert.deepEqual(await value(p,room,'private/'+p),{notice:'valid'});
  // notice is the sole required child: removing it deletes the entire projection, intentionally permitted.
  await assertSucceeds(set(roomRef(owner,room,'private/'+p+'/notice'),null));assert.equal(await value(owner,room,'private/'+p),null);
  await assertSucceeds(set(priv,{notice:'restored'}));await assertSucceeds(set(priv,null));assert.equal(await value(owner,room,'private/'+p),null);
  for(const field of ['id','epoch','kind']){
    const c={id:'missing-'+field,epoch:'e2',kind:'PING'};delete c[field];
    await assertFails(set(roomRef(p,room,'commands/'+p+'/missing-'+field),c));
    assert.equal(await value(owner,room,'commands/'+p+'/missing-'+field),null);
  }
  const cmd=roomRef(p,room,'commands/'+p+'/c1'),c={id:'c1',epoch:'e2',kind:'PING'};
  await assertSucceeds(set(cmd,c));
  for(const field of ['id','epoch','kind']){
    await assertFails(set(roomRef(p,room,'commands/'+p+'/c1/'+field),null));
    await assertFails(update(cmd,{[field]:null}));
    assert.deepEqual(await value(owner,room,'commands/'+p+'/c1'),c);
  }
  await assertFails(update(cmd,{kind:'PING'}));await assertFails(set(cmd,null));
  await assertSucceeds(set(roomRef(owner,room,'members/'+p),null));assert.equal(await value(owner,room,'members/'+p),null);
});
test('F0AT-L02 multi-location atomic writes: valid, invalid schema and mixed permissions',async()=>{
  const room='atomic',owner='atomic-owner',p='atomic-phone',q='atomic-other';await seed(room,owner,[p,q]);
  const r=roomRef(owner,room); const before={epoch:'e1',counter:0};
  await assertSucceeds(update(r,{'public/counter':3,['private/'+p+'/notice']:'atomic-ok'}));
  assert.deepEqual(await value(owner,room,'public'),{...before,counter:3});
  assert.deepEqual(await value(owner,room,'private/'+p),{notice:'atomic-ok'});
  await assertFails(update(r,{'public/counter':4,['private/'+p+'/notice']:7}));
  await assertFails(update(r,{'public/epoch':null,['private/'+p+'/notice']:'must-not-write'}));
  assert.deepEqual(await value(owner,room,'public'),{...before,counter:3});
  assert.deepEqual(await value(owner,room,'private/'+p),{notice:'atomic-ok'});
  const c1={id:'c1',epoch:'e1',kind:'PING'},c2={id:'c2',epoch:'e1',kind:'PING'};
  const phone=roomRef(p,room);
  await assertFails(update(phone,{['commands/'+p+'/c1']:c1,'public/counter':99}));
  assert.equal(await value(owner,room,'commands/'+p+'/c1'),null);
  assert.equal((await value(owner,room,'public')).counter,3);
  await assertFails(update(phone,{['commands/'+p+'/c1']:c1,['commands/'+q+'/c2']:c2}));
  assert.equal(await value(owner,room,'commands/'+p+'/c1'),null);
  assert.equal(await value(owner,room,'commands/'+q+'/c2'),null);
  await assertFails(update(phone,{['commands/'+p+'/c1']:c1,['commands/'+p+'/c2']:{...c2,epoch:'old'}}));
  assert.equal(await value(owner,room,'commands/'+p+'/c1'),null);
  assert.equal(await value(owner,room,'commands/'+p+'/c2'),null);
  await assertSucceeds(update(phone,{['commands/'+p+'/c1']:c1,['commands/'+p+'/c2']:c2}));
  assert.deepEqual(await value(owner,room,'commands/'+p+'/c1'),c1);
  assert.deepEqual(await value(owner,room,'commands/'+p+'/c2'),c2);
});
test('F0AT-L03 shared UID across independent rooms, private isolation and room-specific revocation',async()=>{
  const p='shared-phone',q='only-a',a='shared-a',b='shared-b',oa='owner-a',ob='owner-b';
  await seed(a,oa,[p,q]);await seed(b,ob,[p]);
  await assertSucceeds(update(roomRef(ob,b,'public'),{counter:8}));
  assert.equal((await value(p,a,'public')).counter,0);assert.equal((await value(p,b,'public')).counter,8);
  assert.deepEqual(await value(p,a,'private/'+p),{notice:a+'-'+p});
  assert.deepEqual(await value(p,b,'private/'+p),{notice:b+'-'+p});
  await assertFails(get(roomRef(p,a,'private/'+q)));await assertFails(get(roomRef(q,b,'public')));
  await assertFails(get(roomRef(q,b,'private/'+p)));await assertFails(get(roomRef(oa,b,'public')));
  await assertFails(set(roomRef(oa,b,'members/'+p),null));
  const cmd={id:'same',epoch:'e1',kind:'PING'};
  await assertSucceeds(set(roomRef(p,a,'commands/'+p+'/same'),cmd));
  await assertSucceeds(set(roomRef(p,b,'commands/'+p+'/same'),cmd));
  await assertSucceeds(set(roomRef(oa,a,'members/'+p),null));
  await assertFails(get(roomRef(p,a,'public')));await assertFails(get(roomRef(p,a,'private/'+p)));
  await assertFails(get(roomRef(p,a,'commands/'+p)));
  await assertFails(set(roomRef(p,a,'commands/'+p+'/next'),{...cmd,id:'next'}));
  assert.equal((await value(p,b,'public')).counter,8);
  assert.deepEqual(await value(p,b,'private/'+p),{notice:b+'-'+p});
  await assertSucceeds(set(roomRef(p,b,'commands/'+p+'/next'),{...cmd,id:'next'}));
  assert.equal(await value(ob,b,'members/'+p),true);
  assert.equal(await value(oa,a,'members/'+p),null);
});

test('F0-B atomic room creation, collision and takeover resistance',async()=>{
  const room='collision',a='creator-a',b='creator-b',payload=uid=>({ownerUid:uid,public:{epoch:'e1',counter:0}});
  await assertFails(set(roomRef(a,'bad-owner'),payload(b)));
  await assertFails(set(roomRef(a,'missing-public'),{ownerUid:a}));
  await assertFails(set(roomRef(a,'injected'),{...payload(a),members:{[b]:true}}));
  await assertFails(set(roomRef(a,'extra'),{...payload(a),extra:'x'}));
  await assertFails(set(roomRef(a,'child-only','ownerUid'),a));
  await assertFails(set(ref(env.unauthenticatedContext().database(),'rooms/'+fixtureCode('anon')),payload(a)));
  const results=await Promise.allSettled([set(roomRef(a,room),payload(a)),set(roomRef(b,room),payload(b))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const winner=results[0].status==='fulfilled'?a:b,loser=winner===a?b:a;
  assert.equal(await value(winner,room,'ownerUid'),winner);
  assert.deepEqual(await value(winner,room,'public'),payload(winner).public);
  await assertFails(set(roomRef(loser,room),payload(loser)));
  await assertFails(set(roomRef(winner,room),payload(winner)));
  await assertFails(set(roomRef(loser,room,'ownerUid'),loser));
  await assertFails(set(roomRef(winner,room,'ownerUid'),null));
  await assertFails(set(roomRef(winner,room),null));
  await assertFails(get(roomRef(loser,room,'public')));
});
test('F0-B isolated requests, immutable identity and owner-only decisions',async()=>{
  const room='join',o='join-owner',p='join-phone',q='join-other',x='join-stranger';await seed(room,o,[]);
  const req=uid=>roomRef(uid,room,'requests/'+uid);
  await assertFails(set(roomRef(p,'no-room','requests/'+p),{name:'Alex'}));
  await assertFails(set(roomRef(p,room,'requests/'+q),{name:'Alex'}));
  await assertFails(set(req(p),{name:'Alex',status:'accepted'}));
  await assertFails(set(req(p),{name:''}));
  await assertFails(set(req(p),{name:'x'.repeat(61)}));
  await assertSucceeds(set(req(p),{name:'Alex'}));await assertSucceeds(set(req(q),{name:'Alex'}));
  await assertFails(set(req(p),{name:'Changed'}));await assertFails(set(req(p),{name:'Alex'}));await assertFails(set(req(p),null));
  await assertFails(get(roomRef(p,room,'requests')));await assertFails(get(roomRef(p,room,'requests/'+q)));await assertFails(get(roomRef(x,room,'requests/'+p)));
  assert.deepEqual(await value(p,room,'requests/'+p),{name:'Alex'});
  await assertSucceeds(get(roomRef(o,room,'requests')));
  await assertFails(get(roomRef(p,room,'public')));await assertFails(get(roomRef(p,room,'private/'+p)));
  await assertFails(set(roomRef(p,room,'commands/'+p+'/c1'),ping));
  const id=randomUUID(),grantPaths={['admissions/'+p]:{status:'accepted',playerId:id},['members/'+p]:true,['players/'+id]:p};
  await assertFails(update(roomRef(p,room),grantPaths));await assertFails(update(roomRef(x,room),grantPaths));
  await assertFails(set(roomRef(o,room,'members/'+p),true));
  await assertFails(set(roomRef(o,room,'admissions/'+p),grantPaths['admissions/'+p]));
  await assertFails(set(roomRef(o,room,'players/'+id),p));
  assert.equal(await value(o,room,'members/'+p),null);assert.equal(await value(o,room,'admissions/'+p),null);assert.equal(await value(o,room,'players/'+id),null);
  await assertSucceeds(update(roomRef(o,room),grantPaths));
  assert.deepEqual(await value(p,room,'admissions/'+p),{status:'accepted',playerId:id});
  assert.equal(await value(p,room,'members/'+p),true);await assertSucceeds(get(roomRef(p,room,'public')));
  await assertFails(get(roomRef(p,room,'players')));await assertFails(get(roomRef(p,room,'admissions')));await assertFails(get(roomRef(p,room,'admissions/'+q)));
  await assertFails(update(roomRef(o,room),{['admissions/'+q]:{status:'accepted',playerId:id},['members/'+q]:true,['players/'+id]:q}));
  assert.equal(await value(o,room,'members/'+q),null);assert.equal(await value(o,room,'players/'+id),p);
  await assertSucceeds(set(roomRef(o,room,'admissions/'+q),{status:'rejected'}));
  assert.deepEqual(await value(q,room,'admissions/'+q),{status:'rejected'});await assertFails(get(roomRef(q,room,'public')));
  await assertFails(set(roomRef(q,room,'members/'+q),true));await assertFails(set(roomRef(o,room,'members/'+q),true));
  await assertFails(set(roomRef(p,room,'public/counter'),77));
  await assertSucceeds(set(roomRef(o,room,'members/'+p),null));await assertFails(get(roomRef(p,room,'public')));
  await assertFails(update(roomRef(o,room),grantPaths));assert.equal(await value(o,room,'players/'+id),p);
  assert.deepEqual(await value(p,room,'admissions/'+p),{status:'accepted',playerId:id});
});
test('F0-B room-scoped requests, same names and independent stable player IDs',async()=>{
  const a='joins-a',b='joins-b',oa='joins-oa',ob='joins-ob',p='joins-p',q='joins-q';
  await seed(a,oa,[]);await seed(b,ob,[]);
  for(const [room,uid] of [[a,p],[a,q],[b,p]])await assertSucceeds(set(roomRef(uid,room,'requests/'+uid),{name:'Same'}));
  const paths=(uid,id)=>({['admissions/'+uid]:{status:'accepted',playerId:id},['members/'+uid]:true,['players/'+id]:uid});
  const ids=[randomUUID(),randomUUID(),randomUUID()];
  await assertFails(update(roomRef(oa,b),paths(p,ids[0])));await assertFails(get(roomRef(oa,b,'requests')));
  await assertSucceeds(update(roomRef(oa,a),paths(p,ids[0])));await assertSucceeds(update(roomRef(oa,a),paths(q,ids[1])));
  await assertSucceeds(update(roomRef(ob,b),paths(p,ids[2])));
  assert.equal(new Set(ids).size,3);
  assert.equal((await value(p,a,'admissions/'+p)).playerId,ids[0]);assert.equal((await value(q,a,'admissions/'+q)).playerId,ids[1]);assert.equal((await value(p,b,'admissions/'+p)).playerId,ids[2]);
  await assertFails(get(roomRef(q,b,'requests/'+p)));await assertFails(get(roomRef(q,b,'admissions/'+p)));
  await assertSucceeds(set(roomRef(oa,a,'members/'+p),null));await assertFails(get(roomRef(p,a,'public')));await assertSucceeds(get(roomRef(p,b,'public')));
});

test('F0BT-E01 differential JS trim and direct RTDB name validation',async()=>{
 const room='names-c',owner='names-owner';await seed(room,owner,[]);
 const {playerName}=await import('../dist/network/rooms.js');
 const spaces=[9,10,11,12,13,32,160,5760,...Array.from({length:11},(_,i)=>8192+i),8232,8233,8239,8287,12288,65279].map(n=>String.fromCodePoint(n));
 const cases=['','Alex','A B','Alex','a'.repeat(60),'a'.repeat(61),'😀'.repeat(30),'😀'.repeat(31),'\u0085','\u180e','\u200b','A\nB','A\rB','A\u2028B',...spaces.flatMap(w=>[w,w+'Alex','Alex'+w,'A'+w+'B']),spaces.join(''), '  '+ 'a'.repeat(60)+'  '];
 let accepted=0,rejected=0;
 for(let i=0;i<cases.length;i++){
   const name=cases[i],uid='names-'+i,path=roomRef(uid,room,'requests/'+uid);
   let normalized;try{normalized=playerName(name)}catch{}
   const expected=normalized!==undefined&&normalized===name;
   try{
     if(expected){await assertSucceeds(set(path,{name}));assert.deepEqual(await value(owner,room,'requests/'+uid),{name});accepted++;}
     else {await assertFails(set(path,{name}));assert.equal(await value(owner,room,'requests/'+uid),null);rejected++;}
   }catch(e){throw Error('Name mismatch '+JSON.stringify({name,codepoints:[...name].map(x=>x.codePointAt(0)),length:name.length,expected,normalized})+' '+e);}
 }
 // Non-string direct writes do not acquire a request.
 for(const [i,name] of [1,true,{},['Alex'],null].entries())await assertFails(set(roomRef('bad-type-'+i,room,'requests/bad-type-'+i),{name}));
 const n=playerName('\u00a0Alex\u3000');await assertSucceeds(set(roomRef('normalized',room,'requests/normalized'),{name:n}));
 assert.equal(n,'Alex');console.log('F0BT-E01 '+JSON.stringify({cases:cases.length,accepted,rejected,whitespace:spaces.length,normalized:n}));
});
test('F0BT-L02 complete and incomplete multi-location creations, mixed writes and rollback',async()=>{
 const uid='multipath-owner',rival='multipath-rival';
 const raw=async room=>{let result;await env.withSecurityRulesDisabled(async c=>{result=(await get(ref(c.database(),'rooms/'+fixtureCode(room)))).val();});return result;};
 const path=room=>'rooms/'+fixtureCode(room);
 const rootRef=ref(db(uid));
 const payload={ownerUid:uid,public:{epoch:'e1',counter:0}};
 const complete='multi-complete',leaf='multi-leaf';
 await assertSucceeds(update(rootRef,{[path(complete)]:payload}));
 assert.deepEqual(await raw(complete),payload);
 // Deep update syntax may be denied by Rules evaluation; both outcomes require a consistent final state.
 let deepAccepted=true;try{await update(rootRef,{[path(leaf)+'/ownerUid']:uid,[path(leaf)+'/public/epoch']:'e1',[path(leaf)+'/public/counter']:0});}
 catch(e){if(!/permission.denied|permission_denied/i.test(String(e)))throw e;deepAccepted=false;}
 assert.deepEqual(await raw(leaf),deepAccepted?payload:null);
 for(const [name,extra] of [
   ['multi-owner-only',{ownerUid:uid}],
   ['multi-public-only',{public:payload.public}],
   ['multi-incomplete',{ownerUid:uid,public:{epoch:'e1'}}],
   ['multi-members',{...payload,members:{other:true}}],
   ['multi-requests',{...payload,requests:{other:{name:'Alex'}}}],
   ['multi-extra',{...payload,other:true}]
 ]){
   await assertFails(update(rootRef,{[path(name)]:extra}));assert.equal(await raw(name),null);
 }
 for(const [name,extra] of [['deep-member',{'members/other':true}],['deep-request',{'requests/other/name':'Alex'}]]){
   const parts={ownerUid:uid,'public/epoch':'e1','public/counter':0,...extra};
   await assertFails(update(rootRef,Object.fromEntries(Object.entries(parts).map(([k,v])=>[path(name)+'/'+k,v]))));
   assert.equal(await raw(name),null);
 }
 await seed('multi-existing',rival,[]);
 const before=await raw('multi-existing');
 await assertFails(update(rootRef,{[path('multi-new')]:payload,[path('multi-existing')+'/public/counter']:9}));
 assert.equal(await raw('multi-new'),null);assert.deepEqual(await raw('multi-existing'),before);
 await assertFails(update(rootRef,{[path('multi-new')]:payload,[path('multi-existing')]:payload}));
 assert.equal(await raw('multi-new'),null);assert.deepEqual(await raw('multi-existing'),before);
 await assertFails(update(rootRef,{[path(complete)+'/ownerUid']:rival,[path('multi-new')]:payload}));
 assert.deepEqual(await raw(complete),payload);assert.equal(await raw('multi-new'),null);
 console.log('F0BT-L02 '+JSON.stringify({wholeNodeUpdate:true,deepUpdate:deepAccepted,invalidAndMixedAtomic:true}));
});

test('F0-C immutable personal receipts, atomic accepted publication, revoked rejection and replay denial',async()=>{
 const room='sync-rules',owner='sync-owner',p='sync-phone',q='sync-other';await seed(room,owner,[p,q]);
 const c={id:'sync1',epoch:'e1',kind:'PING'},rp='receipts/'+p+'/sync1',cp='commands/'+p+'/sync1';
 const accepted={id:c.id,epoch:c.epoch,status:'accepted',reason:'ok',counter:1,notice:'PING accettato: sync1'};
 const rootRef=roomRef(owner,room),patch={[rp]:accepted,public:{epoch:'e1',counter:1},['private/'+p]:{notice:accepted.notice}};
 await assertSucceeds(set(roomRef(p,room,cp),c));
 await assertFails(set(roomRef(p,room,rp),accepted));
 await assertFails(set(roomRef(owner,room,rp),accepted));
 await assertFails(update(rootRef,{...patch,['private/'+p]:{notice:'wrong'}}));
 assert.equal((await value(owner,room,'public')).counter,0);assert.equal(await value(owner,room,rp),null);
 await assertFails(update(roomRef(p,room),patch));assert.equal((await value(owner,room,'public')).counter,0);
 await assertSucceeds(update(rootRef,patch));
 assert.deepEqual(await value(p,room,rp),accepted);assert.equal((await value(p,room,'public')).counter,1);
 await assertFails(get(roomRef(q,room,rp)));await assertFails(get(roomRef(p,room,'receipts')));await assertFails(get(roomRef('stranger',room,rp)));
 await assertFails(update(rootRef,{...patch,public:{epoch:'e1',counter:2}}));
 await assertFails(set(roomRef(owner,room,rp),null));assert.equal((await value(owner,room,'public')).counter,1);
 const c2={...c,id:'sync2'},rp2='receipts/'+p+'/sync2';await assertSucceeds(set(roomRef(p,room,'commands/'+p+'/sync2'),c2));
 await assertSucceeds(set(roomRef(owner,room,'members/'+p),null));
 const r2={...accepted,id:'sync2',counter:2,notice:'PING accettato: sync2'};
 await assertFails(update(rootRef,{[rp2]:r2,public:{epoch:'e1',counter:2},['private/'+p]:{notice:r2.notice}}));
 assert.equal(await value(owner,room,rp2),null);assert.equal((await value(owner,room,'public')).counter,1);
 const rejected={...r2,status:'rejected',reason:'revoked',counter:1,notice:'PING rifiutato: revoked'};
 await assertSucceeds(set(roomRef(owner,room,rp2),rejected));assert.deepEqual(await value(owner,room,rp2),rejected);
 await assertFails(get(roomRef(p,room,rp)));await assertFails(get(roomRef(p,room,rp2)));
 await assertFails(set(roomRef(owner,room,rp2),rejected));await assertFails(set(roomRef(p,room,'commands/'+p+'/sync3'),{...c,id:'sync3'}));
});

test('F0CT-L03 receipt injection on creation denied and nonmember/multi-room receipt isolation',async()=>{
 const room='receipt-inject',o='receipt-owner',p='receipt-shared',q='receipt-other';
 const r={id:'same',epoch:'e1',status:'accepted',reason:'ok',counter:1,notice:'PING accettato: same'};
 await assertFails(set(roomRef(o,room),{ownerUid:o,public:{epoch:'e1',counter:0},receipts:{[p]:{same:r}}}));
 let snapshot;await env.withSecurityRulesDisabled(async c=>{snapshot=(await get(ref(c.database(),'rooms/'+fixtureCode(room)))).val();});assert.equal(snapshot,null);
 const a='receipt-room-a',b='receipt-room-b',other='receipt-owner-b';await seed(a,o,[p,q]);await seed(b,other,[p]);
 const pending='receipt-pending';await assertSucceeds(set(roomRef(pending,a,'requests/'+pending),{name:'Pending'}));
 for(const [code,owner] of [[a,o],[b,other]]){
   await assertSucceeds(set(roomRef(p,code,'commands/'+p+'/same'),{id:'same',epoch:'e1',kind:'PING'}));
   await assertSucceeds(update(roomRef(owner,code),{['receipts/'+p+'/same']:r,public:{epoch:'e1',counter:1},['private/'+p]:{notice:r.notice}}));
   assert.deepEqual(await value(p,code,'receipts/'+p+'/same'),r);
 }
 await assertFails(get(roomRef(pending,a,'receipts/'+p+'/same')));await assertFails(get(roomRef(q,a,'receipts/'+p+'/same')));await assertFails(get(roomRef(o,b,'receipts/'+p+'/same')));
 await assertSucceeds(set(roomRef(o,a,'members/'+p),null));await assertFails(get(roomRef(p,a,'receipts/'+p+'/same')));assert.deepEqual(await value(p,b,'receipts/'+p+'/same'),r);
});

test('F0-D protected session, marker tombstones, barrier, fenced atomic commands and cross-room isolation',async()=>{
 const room='d-rules',o='d-owner',other='d-other-owner',p=['d-p1','d-p2','d-p3'],absent='d-absent',foreign='d-foreign';
 const initial={phase:'waiting',epoch:'e1',generation:'g0',revision:'r0',previous:'none',counter:0,count:0,ownerConnection:'none'};
 const payload={ownerUid:o,public:{epoch:'e1',counter:0},session:initial};
 await assertFails(set(roomRef(o,'d-inject'),{...payload,presence:{[o]:{current:'old',links:{old:'live'}}}}));
 await assertFails(set(roomRef(o,'d-active-inject'),{...payload,session:{...initial,phase:'active',count:3}}));
 await assertSucceeds(set(roomRef(o,room),payload));await assertSucceeds(set(roomRef(other,'d-other'),{ownerUid:other,public:{epoch:'e1',counter:0},session:initial}));
 for(const uid of [...p,absent])await grant(room,o,uid);
 await assertFails(get(roomRef(foreign,room,'session')));await assertFails(get(roomRef(p[0],room,'presence')));
 await assertFails(set(roomRef(p[0],room,'tabletPresence/links/t'),'live'));
 await assertFails(set(roomRef(foreign,room,'presence/'+foreign+'/links/x'),'live'));
 await assertFails(set(roomRef(p[0],room,'presence/'+p[1]+'/links/x'),'live'));
 await assertFails(set(roomRef(p[0],'d-other','presence/'+p[0]+'/links/x'),'live'));
 await assertSucceeds(update(roomRef(o,room,'tabletPresence'),{'links/t':'live',current:'t'}));
 for(const uid of p)await assertSucceeds(update(roomRef(uid,room,'presence/'+uid),{'links/c':'live',current:'c'}));
 await assertSucceeds(set(roomRef(p[0],room,'presence/'+p[0]+'/links/retired'),'gone'));
 await assertFails(set(roomRef(p[0],room,'presence/'+p[0]+'/links/retired'),'live'));
 await assertFails(set(roomRef(p[0],room,'presence/'+p[0]+'/current'),'retired'));
 await assertFails(get(roomRef(p[0],room,'presence/'+p[1])));await assertFails(get(roomRef(p[0],room,'tabletPresence')));
 const expected=Object.fromEntries(p.map((uid,i)=>['s'+i,uid]));await assertSucceeds(set(roomRef(o,room,'expected'),expected));
 await assertFails(set(roomRef(o,room,'expected'),{s0:absent,s1:p[1],s2:p[2]}));
 const paused={...initial,phase:'suspended',count:3,generation:'g1',revision:'r1',previous:'r0',ownerConnection:'t'};
 const align={...paused,phase:'aligning',generation:'g2',revision:'r2',previous:'r1'};
 const active={...align,phase:'active',revision:'r3',previous:'r2'};
 await assertFails(set(roomRef(p[0],room,'session'),paused));
 await assertSucceeds(set(roomRef(o,room,'session'),paused));await assertSucceeds(set(roomRef(o,room,'session'),align));
 await assertFails(set(roomRef(o,room,'session'),active)); // missing ACKs
 const makeAck=async uid=>({generation:'g2',epoch:'e1',counter:0,playerId:(await value(o,room,'admissions/'+uid)).playerId,connection:'c',notice:''});
 const a=await makeAck(p[0]);await assertFails(set(roomRef(p[0],room,'acks/'+p[0]),{...a,generation:'g1'}));
 await assertFails(set(roomRef(p[0],room,'acks/'+p[0]),{...a,counter:1}));await assertFails(set(roomRef(p[0],room,'acks/'+p[0]),{...a,notice:'forged'}));
 await assertFails(set(roomRef(p[0],room,'acks/'+p[1]),a));
 for(const uid of p)await assertSucceeds(set(roomRef(uid,room,'acks/'+uid),await makeAck(uid)));
 await assertSucceeds(update(roomRef(absent,room,'presence/'+absent),{'links/c':'live',current:'c'}));
 await assertFails(set(roomRef(absent,room,'acks/'+absent),await makeAck(absent)));
 await assertFails(get(roomRef(p[0],room,'acks/'+p[1])));await assertFails(get(roomRef(p[0],room,'expected')));
 await assertSucceeds(set(roomRef(o,room,'session'),active));
 const command={id:'one',epoch:'e1',kind:'PING'},commandPatch=uid=>({['commands/'+uid+'/one']:command,['submissionFences/'+uid+'/one']:'g2'});
 await assertFails(set(roomRef(p[0],room,'commands/'+p[0]+'/one'),command));await assertFails(update(roomRef(absent,room),commandPatch(absent)));
 await assertSucceeds(update(roomRef(p[0],room),commandPatch(p[0])));
 const receipt={id:'one',epoch:'e1',status:'accepted',reason:'ok',counter:1,notice:'PING accettato: one'};
 const patch={public:{epoch:'e1',counter:1},['private/'+p[0]]:{notice:receipt.notice},['receipts/'+p[0]+'/one']:receipt,fence:{generation:'g2',uid:p[0],id:'one'}};
 await assertFails(set(roomRef(o,room,'public/counter'),1));await assertFails(update(roomRef(o,room),{...patch,fence:{...patch.fence,generation:'old'}}));
 await assertSucceeds(update(roomRef(o,room),patch));assert.equal((await value(o,room,'public')).counter,1);
 const two={...command,id:'two'};
 await assertSucceeds(update(roomRef(p[0],room),{['commands/'+p[0]+'/two']:two,['submissionFences/'+p[0]+'/two']:'g2'}));
 await assertSucceeds(set(roomRef(p[1],room,'presence/'+p[1]+'/links/c'),'gone'));
 await assertFails(update(roomRef(p[2],room),commandPatch(p[2])));
 const three={...command,id:'three'};await assertFails(update(roomRef(p[0],room),{['commands/'+p[0]+'/three']:three,['submissionFences/'+p[0]+'/three']:'g2'}));
 assert.equal(await value(o,room,'commands/'+p[0]+'/three'),null);
 await assertFails(update(roomRef(o,room),{...patch,public:{epoch:'e1',counter:2}}));
 await assertSucceeds(set(roomRef(o,room,'session'),{...active,phase:'suspended',generation:'g3',revision:'r4',previous:'r3',counter:1}));
 await assertFails(set(roomRef(o,room,'session'),active)); // stale CAS
 assert.equal((await value(o,room,'public')).counter,1);assert.deepEqual(await value(o,room,'receipts/'+p[0]+'/one'),receipt);
 assert.equal(await value(o,room,'members/'+p[1]),true);assert.equal(await value(o,room,'members/'+absent),true);
 await assertSucceeds(get(roomRef(p[0],room,'tabletPresence/links/t')));
 await assertSucceeds(update(roomRef(p[1],room,'presence/'+p[1]),{'links/c2':'live',current:'c2'}));
 const align2={...active,phase:'aligning',generation:'g4',revision:'r5',previous:'r4',counter:1};
 await assertSucceeds(set(roomRef(o,room,'session'),align2));
 for(const uid of p)await assertSucceeds(set(roomRef(uid,room,'acks/'+uid),{...await makeAck(uid),generation:'g4',counter:1,connection:uid===p[1]?'c2':'c',notice:uid===p[0]?receipt.notice:''}));
 await assertSucceeds(set(roomRef(o,room,'session'),{...align2,phase:'active',revision:'r6',previous:'r5'}));
 const r2={...receipt,id:'two',counter:2,notice:'PING accettato: two'};
 const batch={public:{epoch:'e1',counter:2},['private/'+p[0]]:{notice:r2.notice},['receipts/'+p[0]+'/two']:r2,fence:{generation:'g2',uid:p[0],id:'two'}};
 assert.equal(await value(o,room,'receipts/'+p[0]+'/two'),null);
 await assertFails(update(roomRef(o,room),batch));assert.equal(await value(o,room,'receipts/'+p[0]+'/two'),null);assert.equal((await value(o,room,'public')).counter,1);
 await assertSucceeds(update(roomRef(o,room),{...batch,fence:{...batch.fence,generation:'g4'}}));
 assert.equal((await value(o,room,'public')).counter,2);assert.deepEqual(await value(o,room,'receipts/'+p[0]+'/two'),r2);
 console.log('F0-D RULES '+JSON.stringify({oldGenerationDeniedWithoutReceipt:true,newGenerationAccepted:true,absencePreserved:true}));
});
