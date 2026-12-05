import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, get, set } from 'firebase/database';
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
