import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, get, set, update } from 'firebase/database';
let env;
const root = 'rooms/r1';
const db = uid => env.authenticatedContext(uid).database();
const r = (uid,path) => ref(db(uid),`${root}/${path}`);
const ping = {id:'c1',epoch:'e1',kind:'PING'};
before(async()=>{
  env = await initializeTestEnvironment({projectId:'demo-un-triste-ritorno',database:{host:'127.0.0.1',port:9000,rules:readFileSync('database.rules.json','utf8')}});
  await env.clearDatabase();
  await assertSucceeds(set(r('tablet','ownerUid'),'tablet'));
  await assertSucceeds(set(r('tablet','public'),{epoch:'e1',counter:0}));
  for (const uid of ['p1','p2']) await assertSucceeds(set(r('tablet',`members/${uid}`),true));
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
  const other = ref(db('other-tablet'),'rooms/r2/ownerUid');
  await assertSucceeds(set(other,'other-tablet'));
  await assertSucceeds(set(ref(db('other-tablet'),'rooms/r2/public'),{epoch:'e2',counter:0}));
  await assertFails(get(ref(db('tablet'),'rooms/r2/public')));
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

const roomRef=(uid,room,path='')=>ref(db(uid),'rooms/'+room+(path?'/'+path:''));
async function seed(room,owner,members){
  await assertSucceeds(set(roomRef(owner,room,'ownerUid'),owner));
  await assertSucceeds(set(roomRef(owner,room,'public'),{epoch:'e1',counter:0}));
  for(const uid of members){
    await assertSucceeds(set(roomRef(owner,room,'members/'+uid),true));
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
