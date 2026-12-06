import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, apply, project } from '../dist/core/engine.js';
import { command, isCommand } from '../dist/core/schema.js';
import { encode, decode } from '../dist/saves/checkpoint.js';
import { roomPath, commandPath, privatePath } from '../dist/network/paths.js';
import { readFileSync } from 'node:fs';
const base = () => initial('epoch1');
const ping = () => command('epoch1', 'id1');
test('valid command accepted once; original state unchanged', () => {
  const s = base(), r = apply(s, 'u1', ping());
  assert.equal(r.result, 'accepted'); assert.equal(r.state.counter, 1); assert.equal(s.counter, 0);
  const duplicate = apply(r.state, 'u1', ping()); assert.equal(duplicate.result, 'duplicate'); assert.equal(duplicate.state, r.state);
});
test('same command ID from different senders independent', () => {
  const s = apply(base(), 'u1', ping()).state; assert.equal(apply(s, 'u2', ping()).state.counter, 2);
});
test('invalid, extra fields, stale epoch and bad sender rejected', () => {
  for (const [u,c] of [['u1', null], ['u1', {...ping(), extra: true}], ['u1', command('old','id1')], ['a/b', ping()], ['u1', {...ping(), kind:'OTHER'}]]) {
    const s = base(), r = apply(s,u,c); assert.equal(r.result,'rejected'); assert.equal(r.state,s);
  }
  assert.equal(isCommand({id:'',epoch:'e',kind:'PING'}), false);
});
test('public projection excludes accepted IDs and schema', () => {
  assert.deepEqual(project(apply(base(), 'u1', ping()).state), {epoch:'epoch1',counter:1});
});
test('JSON codec roundtrip and duplicate preservation', () => {
  const s = apply(base(),'u1',ping()).state, restored = decode(encode(s)); assert.deepEqual(restored,s); assert.equal(apply(restored,'u1',ping()).result,'duplicate');
});
test('JSON codec rejects malformed or inconsistent checkpoint', () => {
  for (const x of ['null','{', JSON.stringify({...base(), schema:2}), JSON.stringify({...base(),counter:1}), JSON.stringify({...base(),counter:2,accepted:['u:id','u:id']}), JSON.stringify({...base(),counter:1,accepted:['bad/path:id']})]) assert.throws(()=>decode(x));
});
test('paths isolate identities and reject injection', () => {
  assert.equal(roomPath('r1'),'rooms/r1'); assert.equal(commandPath('r1','u1','c1'),'rooms/r1/commands/u1/c1'); assert.equal(privatePath('r1','u2'),'rooms/r1/private/u2');
  for (const s of ['a/b','..','', 'a#b']) assert.throws(()=>roomPath(s));
});
test('phone emitted entry imports no engine or saves', () => {
  const source = readFileSync('dist/ui/phone.js','utf8'); assert.ok(!source.includes('engine.js')); assert.ok(!source.includes('checkpoint.js'));
});
test('static views and black background included in build', () => {
  for (const v of ['index','tablet','phone']) assert.match(readFileSync(`dist/${v}.html`,'utf8'), /F0-A/);
  assert.match(readFileSync('dist/style.css','utf8'), /background: #000/);
});
test('emulator configuration is loopback-only and no production project in adapter', () => {
  const c=JSON.parse(readFileSync('firebase.json','utf8')); assert.equal(c.emulators.auth.host,'127.0.0.1'); assert.equal(c.emulators.database.host,'127.0.0.1');
  const s=readFileSync('src/network/firebase-sdk.mjs','utf8'); assert.match(s,/demo-un-triste-ritorno/); assert.ok(!s.includes('un-triste-ritorno-c18a8'));
});

test('F0AT-E01 inherited required properties with unrelated own keys rejected without state change', () => {
  const input = Object.assign(Object.create(ping()), {a:1,b:2,c:3});
  assert.equal(Object.keys(input).length,3); assert.equal(Object.hasOwn(input,'id'),false);
  assert.equal(isCommand(input),false);
  const s = Object.freeze({...base(),accepted:Object.freeze([])});
  const r = apply(s,'u1',input); assert.equal(r.result,'rejected'); assert.equal(r.state,s);
  assert.deepEqual(s,base());
});
test('F0AT-E01 rejects missing, inherited, extra, array, custom prototype and accessor fields', () => {
  const missing = ['id','epoch','kind'].map(k=>{const c={...ping()};delete c[k];return c;});
  const inherited = ['id','epoch','kind'].map(k=>{const c=Object.assign(Object.create({[k]:ping()[k]}),ping());delete c[k];return c;});
  const invalid = [...missing,...inherited,{...ping(),extra:1},Object.assign([],ping()),Object.assign(new Date(),ping()),
    Object.assign(Object.create({extra:true}),ping()),Object.assign({},ping(),{[Symbol('extra')]:1}),
    Object.defineProperty({...ping()},'hidden',{value:1}),Object.defineProperty({...ping()},'id',{enumerable:false}),
    Object.defineProperty({...ping()},'id',{get(){throw Error('accessor must not execute');},enumerable:true}),
    new Map(),null,42,'PING'];
  const s=Object.freeze({...base(),accepted:Object.freeze([])});
  for(const input of invalid){assert.equal(isCommand(input),false);const r=apply(s,'u1',input);assert.equal(r.result,'rejected');assert.equal(r.state,s);}
  assert.deepEqual(s,base());
});
test('F0AT-E01 valid plain and null-prototype own fields preserve PING semantics',()=>{
  for(const input of [ping(),JSON.parse(JSON.stringify(ping())),Object.assign(Object.create(null),ping()),Object.freeze({...ping()})]){
    assert.equal(isCommand(input),true); const r=apply(base(),'u1',input);assert.equal(r.result,'accepted');assert.equal(r.state.counter,1);
    assert.equal(apply(r.state,'u1',input).result,'duplicate');assert.equal(apply(base(),'u1',{...input,epoch:'old'}).result,'rejected');
  }
});

test('F0-B code and name validation and distinct status contract',async()=>{
  const {roomCode,normalizeCode,isRoomCode,playerName,entryStatus,isPlayerId}=await import('../dist/network/rooms.js');
  const codes=Array.from({length:128},()=>roomCode());assert.ok(codes.every(isRoomCode));assert.equal(new Set(codes).size,codes.length);
  assert.equal(normalizeCode(' 0123456789abcdef '),'0123456789ABCDEF');assert.throws(()=>normalizeCode('bad/path'));
  assert.equal(playerName(' Alex '),'Alex');assert.throws(()=>playerName(' '));assert.throws(()=>playerName('x'.repeat(61)));
  const d={status:'accepted',playerId:crypto.randomUUID()};assert.ok(isPlayerId(d.playerId));assert.equal(entryStatus(null,false),'pending');assert.equal(entryStatus(d,true),'accepted');assert.equal(entryStatus(d,false),'revoked');assert.equal(entryStatus({status:'rejected'},false),'rejected');
});

import {RoomSequencer} from '../dist/network/sequencer.js';
import {sendPing} from '../dist/network/receipts.js';
const syncCode='1234567890ABCDEF',syncRoot='rooms/'+syncCode,epoch='sync-e1';
function fakeTransport(){
 const data={public:{epoch,counter:0},members:{a:true,b:true},admissions:{a:{status:'accepted',playerId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'},b:{status:'accepted',playerId:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'}},players:{'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa':'a','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb':'b'},receipts:{},private:{},commands:{}};
 const read=p=>{const parts=p.slice(syncRoot.length+1).split('/');return structuredClone(parts.reduce((v,k)=>v?.[k],data)??null);};
 const write=(p,v)=>{const parts=p.split('/');const key=parts.pop();const parent=parts.reduce((o,k)=>o[k]??={},data);parent[key]=structuredClone(v);};
 let mode='normal',updates=0,reads=0,hook;
 const t={uid:'owner',read:async p=>read(p),readServer:async p=>{reads++;if(mode==='offline')throw Error('offline');return read(p);},write:async()=>{},update:async(_p,patch)=>{
   updates++;if(hook)await hook(patch);
   if(mode==='deny')throw Error('permission_denied');
   if(mode==='before')throw Error('network before commit');
   const receiptKey=Object.keys(patch).find(k=>k.startsWith('receipts/')),r=patch[receiptKey],uid=receiptKey.split('/')[1];
   if(read(syncRoot+'/'+receiptKey)!==null||(r.status==='accepted'&&!data.members[uid]))throw Error('permission_denied');
   for(const [k,v] of Object.entries(patch))write(k,v);
   if(mode==='lost')throw Error('response lost');
   if(mode==='lost-offline'){mode='offline';throw Error('response lost and offline');}
   if(mode==='hang')return new Promise(()=>{});
 },subscribe:()=>()=>{},close:async()=>{}};
 return {t,data,mode:v=>mode=v,hook:v=>hook=v,counts:()=>({updates,reads})};
}
const pingAt=(id,e=epoch)=>({id,epoch:e,kind:'PING'});
test('F0-C sequential queue, duplicate snapshots, same ID across UID, malformed and stale',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch);
 const snapshot={b:{same:pingAt('same')},a:{same:pingAt('same'),second:pingAt('second'),bad:{...pingAt('bad'),extra:true},old:pingAt('old','prior')}};
 s.ingest(snapshot);s.ingest(snapshot);await s.idle();s.ingest(snapshot);await s.idle();
 assert.equal(s.snapshot.counter,3);assert.equal(f.data.public.counter,3);
 assert.deepEqual(s.stats,{seen:5,resolved:5,accepted:3,queued:0,pending:false});
 assert.equal(f.data.receipts.a.bad.reason,'invalid');assert.equal(f.data.receipts.a.old.reason,'stale');
 assert.equal(f.data.receipts.a.same.status,'accepted');assert.equal(f.data.receipts.b.same.status,'accepted');
 assert.equal(f.counts().updates,5);assert.equal(new Set(s.snapshot.accepted).size,3);
 assert.deepEqual(decode(encode(s.snapshot)),s.snapshot);s.close();
});
test('F0-C publication rejection and lost ack: hold RAM and reconcile once',async()=>{
 for(const mode of ['deny','before','lost-offline','lost','hang']){
  const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,25);
  f.mode(mode);s.ingest({a:{one:pingAt('one'),two:pingAt('two')}});await s.idle();
  if(mode==='lost'||mode==='hang'){assert.equal(s.snapshot.counter,2);assert.equal(f.data.public.counter,2);}
  else{
   assert.equal(s.phase,'uncertain');assert.equal(s.snapshot.counter,0);assert.equal(s.stats.queued,2);
   assert.equal(f.data.public.counter,mode==='lost-offline'?1:0);
   f.mode('normal');await s.retry();assert.equal(s.snapshot.counter,2);assert.equal(f.data.public.counter,2);
  }
  assert.equal(Object.keys(f.data.receipts.a).length,2);assert.equal(s.snapshot.accepted.length,2);
  s.close();
 }
});
test('F0-C revoke while accepted publication pending and close before next operation',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch);
 let first=true;f.hook(async patch=>{if(first){first=false;delete f.data.members.a;}});
 s.ingest({a:{one:pingAt('one')},b:{two:pingAt('two')}});await s.idle();
 assert.equal(f.data.receipts.a.one.reason,'revoked');assert.equal(f.data.receipts.b.two.status,'accepted');assert.equal(s.snapshot.counter,1);
 let release;const f2=fakeTransport(),s2=new RoomSequencer(f2.t,syncCode,epoch);
 f2.t.readServer=()=>new Promise(ok=>release=ok);
 s2.ingest({a:{one:pingAt('one')}});s2.close();release(null);await s2.idle();
 assert.equal(f2.counts().updates,0);assert.equal(s2.snapshot.counter,0);
});
test('F0-C phone retry preserves identity and distinguishes uncertain, repeat and denied',async()=>{
 const c=pingAt('one'),writes=[];let prior=null,mode='before';
 const t={uid:'a',write:async(p,v)=>{writes.push([p,v]);if(mode==='before')throw Error('offline');if(mode==='deny')throw Error('permission_denied');prior=v;throw Error('response lost');},readServer:async()=>prior};
 assert.equal(await sendPing(t,syncCode,c),'uncertain');mode='lost';assert.equal(await sendPing(t,syncCode,c),'repeat');
 mode='deny';assert.equal(await sendPing(t,syncCode,c),'repeat');assert.ok(writes.every(([p,v])=>p.endsWith('/a/one')&&v===c));
 prior=null;assert.equal(await sendPing(t,syncCode,c),'denied');
});

test('F0CT-E01 ORIGINAL: denied retry after unresolved first write',async()=>{
 const c=pingAt('late');let finish,stored=null,n=0;
 const t={uid:'a',write:async()=>{if(++n===1)return new Promise(ok=>finish=()=>{stored=c;ok();});throw Error('permission_denied');},readServer:async()=>stored};
 assert.equal(await sendPing(t,syncCode,c,15),'uncertain');
 const retry=await sendPing(t,syncCode,c,15);assert.equal(retry,'denied');assert.equal(stored,null);
 finish();assert.deepEqual(stored,c);console.log('F0CT-E01 ORIGINAL '+JSON.stringify({retry,firstCommittedLater:true,id:c.id}));
});
test('F0CT-E02 ORIGINAL: accepted plan replaced after absent receipt and delayed membership read',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,15);
 const update=f.t.update,read=f.t.readServer;let firstPatch,first=true,deniedRetry=false;
 f.t.update=async(p,patch)=>{if(first){first=false;firstPatch=patch;throw Error('response lost');}if(!deniedRetry){deniedRetry=true;throw Error('permission_denied');}return update(p,patch);};
 s.ingest({a:{late:pingAt('late')}});await s.idle();assert.equal(s.phase,'uncertain');
 f.t.readServer=async p=>{if(deniedRetry&&p.endsWith('/members/a')&&f.data.members.a){await update(syncRoot,firstPatch);delete f.data.members.a;}return read(p);};
 await s.retry();assert.equal(s.phase,'uncertain');assert.equal(s.snapshot.counter,0);assert.equal(f.data.public.counter,1);assert.equal(f.data.receipts.a.late.status,'accepted');
 await s.retry();assert.equal(s.snapshot.counter,0);assert.equal(s.phase,'uncertain');s.close();
 console.log('F0CT-E02 ORIGINAL '+JSON.stringify({ram:0,remote:1,receipt:'accepted',retryBlocked:true}));
});
test('F0CT-E03 ORIGINAL: caller server read never settles within write deadline',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,15);let release;
 f.t.readServer=()=>new Promise(ok=>release=ok);
 s.ingest({a:{late:pingAt('late')}});
 const outcome=await Promise.race([s.idle().then(()=> 'settled'),new Promise(ok=>setTimeout(()=>ok('pending'),60))]);
 assert.equal(outcome,'pending');assert.equal(s.phase,'processing');s.close();release(null);await s.idle();
 console.log('F0CT-E03 ORIGINAL '+JSON.stringify({deadline:15,observed:60,outcome}));
});
