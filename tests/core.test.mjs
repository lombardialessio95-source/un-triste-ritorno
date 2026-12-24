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
  const menu=readFileSync('dist/index.html','utf8');
  assert.match(menu,/<title>Un triste ritorno<\/title>/);
  for(const path of ['./game-tablet.html','./game-phone.html','./lan/index.html'])assert.ok(menu.includes('href="'+path+'"'));
  for (const v of ['tablet','phone']) assert.match(readFileSync(`dist/${v}.html`,'utf8'), /F0-A/);
  assert.match(readFileSync('dist/style.css','utf8'), /background:\s*#000;/);
});
test('loopback uses emulators only, production requires secure origin and explicit configuration', () => {
  const c=JSON.parse(readFileSync('firebase.json','utf8')); assert.equal(c.emulators.auth.host,'127.0.0.1'); assert.equal(c.emulators.database.host,'127.0.0.1');
  const s=readFileSync('src/network/firebase-sdk.mjs','utf8'); const [local,game]=s.split('export async function openGame(');
  assert.match(local,/demo-un-triste-ritorno/);
  assert.ok(!local.includes('un-triste-ritorno-c18a8'));
  assert.ok(local.includes("connectAuthEmulator(auth, 'http://127.0.0.1:9099'"));
  assert.ok(local.includes("connectDatabaseEmulator(db, '127.0.0.1', 9000)"));
  const route=game.indexOf("if(['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname))return openEmulator(");
  assert.ok(route>=0&&route<game.indexOf('await import('));
  assert.match(game,/!globalThis.isSecureContext/);
  assert.ok(game.includes('config?.enabled!==true')&&game.includes('config.projectId!==projectId'));
  assert.ok(game.includes("const projectId='un-triste-ritorno-c18a8'"));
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
 mode='deny';assert.equal(await sendPing(t,syncCode,c),'repeat');assert.ok(writes.every(([p,v])=>p.endsWith('/a/one')&&JSON.stringify(v)===JSON.stringify(c)));
 prior=null;assert.equal(await sendPing(t,syncCode,c),'uncertain');assert.equal(await sendPing(t,syncCode,pingAt('first-denied')),'denied');
});

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
test('F0CT-E01/L01 pending first send, denied retry, late commit; preserve payload and first denial',async()=>{
 const c=pingAt('late'),d=deferred(),writes=[];let stored=null;
 const t={uid:'a',write:async(p,v)=>{writes.push([p,v]);if(writes.length===1){await d.promise;stored=v;return;}throw Error('permission_denied');},readServer:async()=>stored};
 assert.equal(await sendPing(t,syncCode,c,15),'uncertain');
 assert.equal(await sendPing(t,syncCode,c,15),'uncertain');
 assert.equal(stored,null);d.resolve();await d.promise;await Promise.resolve();
 assert.equal(await sendPing(t,syncCode,c,15),'repeat');assert.deepEqual(stored,c);
 assert.ok(writes.every(([p,v])=>p.endsWith('/a/late')&&JSON.stringify(v)===JSON.stringify(c)&&Object.isFrozen(v)));
 await assert.rejects(sendPing(t,syncCode,{...c,epoch:'changed'},15),/replace/);
 const n={uid:'a',write:async()=>{throw Error('permission_denied');},readServer:async()=>null};
 assert.equal(await sendPing(n,syncCode,pingAt('first-denied'),15),'denied');
 console.log('F0CT-E01 '+JSON.stringify({attempts:writes.length,firstPending:true,retryDenied:'uncertain',lateCommit:'repeat',firstDenial:'denied'}));
});
test('F0CT-E02/L01 pending original publication wins before revocation, reconcile original plan',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,20);
 const original=f.t.update,read=f.t.readServer,d=deferred();let count=0,late=false;
 f.t.update=async(p,patch)=>{count++;if(count===1){await d.promise;await original(p,patch);return;}if(count===2)throw Error('permission_denied');return original(p,patch);};
 s.ingest({a:{late:pingAt('late')}});await s.idle();assert.equal(s.phase,'uncertain');assert.equal(s.snapshot.counter,0);
 f.t.readServer=async p=>{if(count===2&&p.endsWith('/members/a')&&!late){late=true;d.resolve();await d.promise;while(!f.data.receipts.a?.late)await Promise.resolve();delete f.data.members.a;}return read(p);};
 await s.retry();assert.equal(s.phase,'ready');assert.equal(s.snapshot.counter,1);assert.equal(f.data.public.counter,1);assert.equal(f.data.receipts.a.late.status,'accepted');assert.equal(s.stats.resolved,1);assert.equal(count,2);assert.equal(f.data.members.a,undefined);
 s.ingest({a:{late:pingAt('late')}});await s.idle();assert.equal(count,2);s.close();
 console.log('F0CT-E02 '+JSON.stringify({ram:1,remote:1,receipt:'accepted',revoked:true,attempts:count}));
});
test('F0CT-L01 original pending update cannot win after revocation and terminal negative receipt',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,20),d=deferred();const original=f.t.update;let n=0,lateDenied=false;
 f.t.update=async(p,patch)=>{if(++n===1){await d.promise;try{await original(p,patch);}catch(e){lateDenied=true;throw e;}return;}return original(p,patch);};
 const snap={a:{late:pingAt('late')}};s.ingest(snap);await s.idle();assert.equal(s.phase,'uncertain');
 delete f.data.members.a;await s.retry();assert.equal(s.phase,'ready');assert.equal(s.snapshot.counter,0);assert.equal(f.data.receipts.a.late.reason,'revoked');
 d.resolve();await d.promise;await new Promise(ok=>setTimeout(ok,0));assert.equal(lateDenied,true);
 s.ingest(snap);await s.idle();assert.equal(n,3);assert.equal(s.stats.resolved,1);assert.equal(f.data.public.counter,0);assert.equal(f.data.receipts.a.late.status,'rejected');s.close();
});
test('F0CT-E03/L04 nonsettling server transport, timeout and retry; close during reconcile and publication',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,20),read=f.t.readServer;
 let captured;const d=deferred();f.t.readServer=(p,signal)=>{captured=signal;return d.promise;};
 s.ingest({a:{one:pingAt('one')}});await s.idle();assert.equal(s.phase,'uncertain');assert.equal(captured.aborted,true);assert.equal(s.snapshot.counter,0);
 f.t.readServer=read;await s.retry();assert.equal(s.snapshot.counter,1);d.resolve(null);await Promise.resolve();assert.equal(s.snapshot.counter,1);s.close();
 for(const stage of ['publication','reconciliation']){
  const g=fakeTransport(),q=new RoomSequencer(g.t,syncCode,epoch,()=>{},()=>true,25),wait=deferred(),entered=deferred();
  const update=g.t.update,read2=g.t.readServer;let readsAfter=0,updates=0;
  g.t.update=async(p,patch)=>{updates++;if(stage==='publication'){entered.resolve();await wait.promise;return update(p,patch);}await update(p,patch);throw Error('lost response');};
  g.t.readServer=async(p,signal)=>{if(updates&&stage==='reconciliation'){readsAfter++;entered.resolve();return wait.promise;}return read2(p);};
  q.ingest({a:{one:pingAt('one'),two:pingAt('two')}});await entered.promise;q.close();await q.idle();assert.equal(q.phase,'stopped');assert.equal(q.snapshot.counter,0);
  wait.resolve(null);await new Promise(ok=>setTimeout(ok,0));assert.equal(updates,1);assert.equal(readsAfter,stage==='reconciliation'?1:0);assert.equal(q.snapshot.counter,0);
 }
});
test('F0CT-L04 commands listener error, obsolete callbacks, retry and no duplicate effect',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,30);let stops=0;const listeners=[];
 f.t.subscribe=(_p,next,error)=>{listeners.push({next,error});return()=>stops++;};
 s.start();listeners[0].next({a:{one:pingAt('one')}});await s.idle();assert.equal(s.snapshot.counter,1);
 listeners[0].error(Error('controlled error'));assert.equal(s.phase,'uncertain');
 listeners[0].next({a:{phantom:pingAt('phantom')}});assert.equal(s.stats.seen,1);
 await s.retry();assert.equal(listeners.length,2);assert.equal(stops,1);
 listeners[0].error(Error('stale'));listeners[1].next({a:{one:pingAt('one'),two:pingAt('two')}});await s.idle();
 assert.equal(s.phase,'ready');assert.equal(s.snapshot.counter,2);assert.equal(s.stats.seen,2);assert.equal(f.counts().updates,2);
 s.close();assert.equal(stops,2);
});
test('F0CT-C12 retention diagnostic increasing command counts and serialized checkpoint size',async()=>{
 const evidence=[];
 for(const n of [10,50,100]){
  const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,1000);
  const items=Object.fromEntries(Array.from({length:n},(_,i)=>['id'+i.toString().padStart(3,'0'),pingAt('id'+i.toString().padStart(3,'0'))]));
  const snapshot={a:items};s.ingest(snapshot);await s.idle();const before=f.counts();s.ingest(snapshot);await s.idle();assert.deepEqual(f.counts(),before);
  assert.equal(s.snapshot.counter,n);assert.equal(s.stats.seen,n);assert.equal(s.stats.resolved,n);assert.equal(Object.keys(f.data.receipts.a).length,n);
  evidence.push({n,reads:before.reads,updates:before.updates,checkpointBytes:Buffer.byteLength(encode(s.snapshot)),commandsBytes:Buffer.byteLength(JSON.stringify(snapshot)),receiptsBytes:Buffer.byteLength(JSON.stringify(f.data.receipts))});
  s.close();
 }
 console.log('F0CT-C12 '+JSON.stringify(evidence));
});

import {ActiveTimer,readyRoster,initialSession} from '../dist/network/session.js';
import {ConnectionPresence,currentConnection} from '../dist/network/presence.js';
test('F0-D TC authorization listener failure before first publication closes gate; retry once',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,100);
 let listener,stops=0;f.t.subscribe=(_p,next,error)=>{listener={next,error};return()=>stops++;};
 const enter=deferred(),release=deferred(),read=f.t.readServer;let first=true;
 f.t.readServer=async p=>{if(first&&p.endsWith('/members/a')){first=false;enter.resolve();await release.promise;}return read(p);};
 s.start();listener.next({a:{one:pingAt('one'),two:pingAt('two')}});await enter.promise;listener.error(Error('commands lost'));release.resolve();await s.idle();
 assert.equal(s.snapshot.counter,0);assert.equal(f.counts().updates,0);assert.equal(s.phase,'uncertain');
 await s.retry();assert.equal(s.snapshot.counter,2);assert.equal(f.data.public.counter,2);assert.equal(f.counts().updates,2);
 s.close();assert.equal(stops,2);
});
test('F0-D TC commands listener fails while transmitted publication is pending; conserve confirmed effect',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,100);
 let listener,stops=0;f.t.subscribe=(_p,next,error)=>{listener={next,error};return()=>stops++;};
 const enter=deferred(),release=deferred();let first=true;
 f.hook(async()=>{if(first){first=false;enter.resolve();await release.promise;}});
 s.start();listener.next({a:{one:pingAt('one'),two:pingAt('two')}});await enter.promise;listener.error(Error('commands lost'));release.resolve();await s.idle();
 assert.equal(s.snapshot.counter,1);assert.equal(f.data.public.counter,1);assert.equal(f.counts().updates,1);assert.equal(s.phase,'uncertain');
 await s.retry();assert.equal(s.snapshot.counter,2);assert.equal(f.counts().updates,2);s.close();assert.equal(stops,2);
});
test('F0-D TC commands listener failure during reconciliation after lost ACK; original receipt wins',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,100);
 let listener,stops=0;f.t.subscribe=(_p,next,error)=>{listener={next,error};return()=>stops++;};
 const enter=deferred(),release=deferred(),update=f.t.update,read=f.t.readServer;let sent=false,held=false;
 f.t.update=async(p,v)=>{await update(p,v);if(!sent){sent=true;throw Error('lost ACK');}};
 f.t.readServer=async p=>{if(sent&&!held&&p.includes('/receipts/')){held=true;enter.resolve();await release.promise;}return read(p);};
 s.start();listener.next({a:{one:pingAt('one'),two:pingAt('two')}});await enter.promise;listener.error(Error('commands lost'));release.resolve();await s.idle();
 assert.equal(s.snapshot.counter,1);assert.equal(f.data.public.counter,1);assert.equal(f.counts().updates,1);assert.equal(s.phase,'uncertain');
 await s.retry();assert.equal(s.snapshot.counter,2);assert.equal(f.counts().updates,2);s.close();assert.equal(stops,2);
});
test('F0-D preparation gate, pause after send and fence-proven absence; timer/queue conserved',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,20);
 const enter=deferred(),release=deferred(),read=f.t.readServer;let first=true;
 f.t.readServer=async p=>{if(first&&p.endsWith('/members/a')){first=false;enter.resolve();await release.promise;}return read(p);};
 s.ingest({a:{one:pingAt('one'),two:pingAt('two')}});await enter.promise;s.pause();release.resolve();await s.idle();
 assert.equal(f.counts().updates,0);assert.equal(s.snapshot.counter,0);assert.equal(s.stats.queued,2);
 assert.equal(await s.settlePaused(),true);s.resume('fence-a');await s.idle();assert.equal(s.snapshot.counter,2);
 s.pause();s.ingest({b:{three:pingAt('three')}});await s.idle();assert.equal(s.snapshot.counter,2);assert.equal(s.stats.queued,1);
 s.resume('fence-b');await s.idle();assert.equal(s.snapshot.counter,3);s.close();
});
test('F0-D presence arms before publication, disconnect during arm, repeated fresh IDs, obsolete callbacks',async()=>{
 const registrations=[],updates=[],changes=[];let callback,stop=0;const first=deferred();
 const t={uid:'a',subscribe:(_p,next)=>{callback=next;return()=>stop++;},armDisconnect:async(p,v)=>{registrations.push([p,v]);if(registrations.length===1)await first.promise;},update:async(p,v)=>updates.push([p,v]),connection:()=>{}};
 const p=new ConnectionPresence(t,syncRoot,id=>changes.push(id),()=>{},100);
 p.start();callback(true);assert.equal(registrations.length,1);callback(false);first.resolve();await new Promise(ok=>setTimeout(ok,0));assert.equal(updates.length,0);
 callback(true);await new Promise(ok=>setTimeout(ok,0));const a=p.current;assert.ok(a);assert.equal(updates.length,1);assert.ok(registrations[1][0].endsWith(a));
 callback(false);assert.equal(p.current,undefined);callback(true);await new Promise(ok=>setTimeout(ok,0));const b=p.current;assert.notEqual(a,b);assert.equal(updates.length,2);
 p.close();callback(true);await new Promise(ok=>setTimeout(ok,0));assert.equal(updates.length,2);assert.equal(stop,1);assert.equal(p.current,undefined);
 assert.equal(currentConnection({a:{current:b,links:{[a]:'live',[b]:'gone'}}},'a'),undefined);
});
test('F0-D barrier rejects stale generation, obsolete connection, invalid binding, wrong epoch/counter, voluntary absent fixture',()=>{
 const s={...initialSession(epoch),phase:'aligning',count:3,counter:7};
 const members={a:true,b:true,c:true,d:true},uids=['a','b','c'],admissions={},players={},presence={},acks={};
 for(const uid of [...uids,'d']){admissions[uid]={status:'accepted',playerId:'id-'+uid};players['id-'+uid]=uid;presence[uid]={current:'new-'+uid,links:{['new-'+uid]:'live',['old-'+uid]:'live'}};acks[uid]={generation:s.generation,epoch,counter:7,connection:'new-'+uid,playerId:'id-'+uid,notice:''};}
 assert.ok(readyRoster(uids,members,admissions,players,presence,acks,s)); // d intentionally absent in fixture
 for(const [key,value] of [['generation','old'],['connection','old-b'],['counter',6],['epoch','wrong'],['playerId','id-a']]){
  assert.equal(readyRoster(uids,members,admissions,players,presence,{...acks,b:{...acks.b,[key]:value}},s),false);
 }
 assert.equal(readyRoster(uids,{...members,b:false},admissions,players,presence,acks,s),false);
 assert.equal(readyRoster(uids,members,admissions,players,{...presence,b:{current:'new-b',links:{'new-b':'gone','old-b':'live'}}},acks,s),false);
 assert.equal(readyRoster(['a','a','c'],members,admissions,players,presence,acks,s),false);
 assert.equal(readyRoster(['a','b'],members,admissions,players,presence,acks,s),false);
});
test('F0-D active timer retains residual during pause, ignores stale/suspended elapsed time and clock rollback',()=>{
 let now=0;const t=new ActiveTimer(10000,()=>now,1000);t.start();now=500;assert.equal(t.sample(),9500);
 now=800;t.pause();assert.equal(t.remaining,9200);now=100800;assert.equal(t.sample(),9200);t.start();
 now=101300;assert.equal(t.sample(),8700);now=151300;assert.equal(t.sample(),7700); // at most one scheduled tick after freeze
 now=151100;assert.equal(t.sample(),7700);t.pause();now=999999;assert.equal(t.sample(),7700);
});

test('F0-D timed-out old publication is fenced before replanning; delayed original denied',async()=>{
 const f=fakeTransport(),s=new RoomSequencer(f.t,syncCode,epoch,()=>{},()=>true,25),original=f.t.update;
 const old=deferred(),entered=deferred(),newEntered=deferred(),newRelease=deferred();let generation='g-old',deniedOld=false,attempts=0;
 f.t.update=async(p,patch)=>{
  attempts++;
  if(attempts===1){entered.resolve();await old.promise;if(patch.fence.generation!==generation){deniedOld=true;throw Error('permission_denied');}}
  else{newEntered.resolve();await newRelease.promise;}
  return original(p,patch);
 };
 s.resume('g-old');s.ingest({a:{one:pingAt('one')}});await entered.promise;s.pause();await s.idle();
 assert.equal(s.inFlight,true);assert.equal(s.snapshot.counter,0);assert.equal(f.data.public.counter,0);
 assert.equal(await s.settlePaused(false),false);
 generation='g-new';assert.equal(await s.settlePaused(true),true);assert.equal(s.stats.queued,1);assert.equal(s.snapshot.counter,0);
 s.resume('g-new');await newEntered.promise;old.resolve();await old.promise;await new Promise(ok=>setTimeout(ok,0));
 assert.equal(deniedOld,true);assert.equal(f.data.public.counter,0);newRelease.resolve();await s.idle();
 assert.equal(s.snapshot.counter,1);assert.equal(f.data.public.counter,1);assert.equal(attempts,2);assert.equal(s.stats.resolved,1);s.close();
});

test('F0-D stale timer generation and unavailable terminal ignore queued callbacks after resume',async()=>{
 let now=0;const timer=new ActiveTimer(2000,()=>now,1000);timer.start();const old=timer.generation;
 now=400;timer.pause();assert.equal(timer.remaining,1600);now=10000;timer.start();const fresh=timer.generation;
 now=10400;assert.equal(timer.sample(old),1600);assert.equal(timer.sample(fresh),1200);now=11400;assert.equal(timer.sample(fresh),200);now=11600;assert.equal(timer.sample(fresh),0);assert.equal(timer.sample(old),0);
 let callback,arms=0,updates=0;const t={uid:'a',subscribe:(_p,next)=>{callback=next;return()=>{};},armDisconnect:async()=>{arms++;},update:async()=>{updates++;},connection:()=>{}};
 const p=new ConnectionPresence(t,syncRoot,()=>{},()=>{},100);p.start();p.availability(false);callback(true);await new Promise(ok=>setTimeout(ok,0));assert.equal(arms,0);assert.equal(updates,0);
 p.availability(true);callback(true);await new Promise(ok=>setTimeout(ok,0));assert.equal(arms,1);assert.equal(updates,1);
 p.availability(false);callback(true);await new Promise(ok=>setTimeout(ok,0));assert.equal(arms,1);assert.equal(updates,1);assert.equal(p.current,undefined);p.close();
});

import {SessionCoordinator} from '../dist/network/session.js';
import {PhoneReadiness} from '../dist/network/readiness.js';
const dWait=async(fn,label='condition')=>{const end=Date.now()+1500;while(!fn()){if(Date.now()>end)throw Error('timeout '+label);await new Promise(ok=>setTimeout(ok,1));}};
function dPhone(){
 const listeners=[],writes=[],connections=[];let reads=0,readHook;
 const playerId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 const session={phase:'aligning',epoch,generation:'g1',revision:'r1',previous:'r0',counter:0,count:3,ownerConnection:'tablet1'};
 const t={uid:'a',subscribe:(p,next,error)=>{const l={p,next,error,active:true};listeners.push(l);return()=>l.active=false;},armDisconnect:async()=>{},connection:v=>connections.push(v),update:async()=>{},write:async(p,v)=>writes.push([p,v]),readServer:async p=>{reads++;if(readHook)await readHook(p);return p.endsWith('/public')?{epoch,counter:0}:p.endsWith('/members/a')?true:p.endsWith('/admissions/a')?{status:'accepted',playerId}:null;}};
 let view={};const phone=new PhoneReadiness(t,syncCode,playerId,async()=>true,()=>{},(s,can,detail)=>view={phase:s?.phase,can,detail},100);
 const listener=suffix=>listeners.filter(l=>l.active&&l.p.endsWith(suffix)).at(-1);
 const connect=async()=>{phone.start();listener('.info/connected').next(true);await dWait(()=>!!phone.presence.current);};
 const align=()=>{listener('/session').next(session);listener('/tabletPresence/links/tablet1').next('live');};
 return {phone,t,session,listeners,writes,connections,listener,connect,align,view:()=>view,reads:()=>reads,hook:f=>readHook=f};
}
function dOwner(mode){
 let remote={phase:'active',epoch,generation:'g1',revision:'r1',previous:'r0',counter:0,count:3,ownerConnection:'t'},offline=false,modeNow=mode,writes=0,closed=0,settled=0,resumes=0;
 const seq={snapshot:{epoch,counter:0},pause(){this.isPaused=true;},resume(){this.isPaused=false;resumes++;},settlePaused:async()=>{settled++;return true;},close(){closed++;}};
 const t={uid:'owner',readServer:async p=>{if(offline)throw Error('offline');return p.endsWith('/session')?structuredClone(remote):null;},write:async(p,v)=>{writes++;if(modeNow==='denied')throw Error('permission_denied');remote=structuredClone(v);if(modeNow==='lost'){offline=true;throw Error('lost ACK');}}};
 const owner=new SessionCoordinator(t,syncCode,epoch,seq,()=>{},30);
 // White-box fixture: set an already active coordinator without running F0-D admission.
 owner.status=structuredClone(remote);owner.connection='t';owner.expected=['a','b','c'];seq.resume();
 return {owner,seq,remote:()=>remote,counts:()=>({writes,closed,settled,resumes}),recover:()=>{offline=false;modeNow='ok';}};
}
test('F0DT E01 active marker error diagnostic',async()=>{
 const h=dPhone();await h.connect();h.align();await dWait(()=>h.writes.length===1);h.listener('/session').next({...h.session,phase:'active'});await dWait(()=>h.phone.canSend);
 h.listener('/tabletPresence/links/tablet1').error(Error('marker lost'));
 assert.equal(h.phone.canSend,false);assert.equal(h.phone.presence.current,undefined);assert.deepEqual(h.connections,[false]);
 console.log('F0DT FIXED E01-active '+JSON.stringify({canSend:h.phone.canSend,markerLive:!!h.phone.presence.current,disconnects:h.connections.length,acks:h.writes.length}));h.phone.close();
});
test('F0DT E01 aligning marker error diagnostic',async()=>{
 const h=dPhone(),entered=deferred(),release=deferred();let once=true;h.hook(async()=>{if(once){once=false;entered.resolve();await release.promise;}});
 await h.connect();h.align();await entered.promise;h.listener('/tabletPresence/links/tablet1').error(Error('marker lost'));release.resolve();await dWait(()=>!h.phone.busy);
 assert.equal(h.writes.length,0);assert.equal(h.phone.presence.current,undefined);assert.deepEqual(h.connections,[false]);h.listener('/session').next({...h.session,phase:'active'});assert.equal(h.phone.canSend,false);
 console.log('F0DT FIXED E01-aligning '+JSON.stringify({ackAfterError:h.writes.length,markerLive:!!h.phone.presence.current,disconnects:h.connections.length}));h.phone.close();
});
test('F0DT E02 denied termination diagnostic',async()=>{
 const h=dOwner('denied');await h.owner.terminate();assert.equal(h.owner.phase,'suspended');assert.equal(h.remote().phase,'active');assert.equal(h.seq.isPaused,true);assert.equal(h.owner.termination,'denied');
 console.log('F0DT FIXED E02-denied '+JSON.stringify({local:h.owner.phase,remote:h.remote().phase,paused:h.seq.isPaused}));h.owner.close();
});
test('F0DT E02 committed termination with lost ACK and reads diagnostic',async()=>{
 const h=dOwner('lost');await h.owner.terminate();assert.equal(h.owner.phase,'suspended');assert.equal(h.owner.termination,'uncertain');assert.equal(h.remote().phase,'terminated');h.recover();h.owner.retry();await dWait(()=>h.owner.phase==='terminated');assert.equal(h.owner.termination,'confirmed');assert.equal(h.counts().writes,1);assert.equal(h.counts().closed,1);
 console.log('F0DT FIXED E02-lost '+JSON.stringify({local:h.owner.phase,remote:h.remote().phase,...h.counts()}));h.owner.close();
});
test('F0DT E03 lost concurrent reevaluation diagnostic',async()=>{
 const h=dPhone(),entered=deferred(),release=deferred();let once=true;h.hook(async()=>{if(once){once=false;entered.resolve();await release.promise;throw Error('read error');}});
 await h.connect();h.align();await entered.promise;h.phone.kick();release.resolve();await dWait(()=>!h.phone.busy);
 assert.equal(h.reads(),8);assert.equal(h.writes.length,1);
 console.log('F0DT FIXED E03 '+JSON.stringify({reads:h.reads(),acks:h.writes.length,explicitRetry:false}));h.phone.close();
});

import {reconcileIntent} from '../dist/network/intent.js';
test('F0DT L02 marker subscription recovery, obsolete callback, fresh presence and alignment',async()=>{
 const h=dPhone();await h.connect();h.align();await dWait(()=>h.writes.length===1);h.listener('/session').next({...h.session,phase:'active'});await dWait(()=>h.phone.canSend);
 const oldMarker=h.listener('/tabletPresence/links/tablet1'),oldConnection=h.phone.presence.current;oldMarker.error(Error('marker lost'));
 assert.equal(h.phone.canSend,false);assert.equal(h.phone.presence.current,undefined);oldMarker.next('live');assert.equal(h.phone.canSend,false);
 h.phone.availability(true);h.listener('.info/connected').next(true);await dWait(()=>!!h.phone.presence.current);
 assert.notEqual(h.phone.presence.current,oldConnection);assert.equal(h.phone.canSend,false);
 const next={...h.session,generation:'g2',revision:'r2',previous:'r1'};h.listener('/session').next(next);h.listener('/tabletPresence/links/tablet1').next('live');
 await dWait(()=>h.writes.length===2);assert.equal(h.writes[1][1].generation,'g2');assert.notEqual(h.writes[1][1].connection,oldConnection);
 h.listener('/session').next({...next,phase:'active'});await dWait(()=>h.phone.canSend);oldMarker.error(Error('obsolete'));assert.equal(h.phone.canSend,true);
 h.phone.close();assert.ok(h.listeners.every(l=>!l.active));
});
test('F0DT L02 .info error, read failure and unconfirmed ACK failure close availability; explicit retry',async()=>{
 for(const mode of ['info','read','ack']){
  const h=dPhone();await h.connect();
  let old;
  if(mode==='info'){old=h.listener('.info/connected');old.error(Error('info fault'));assert.equal(h.phone.presence.current,undefined);}
  else{
   if(mode==='read')h.hook(async()=>{throw Error('projection fault');});
   else h.t.write=async()=>{throw Error('ACK fault');};
   h.align();await dWait(()=>h.connections.includes(false));
  }
  assert.equal(h.phone.canSend,false);assert.equal(h.phone.presence.current,undefined);
  h.hook(undefined);h.t.write=async(p,v)=>h.writes.push([p,v]);h.phone.availability(true);
  if(old){assert.notEqual(h.listener('.info/connected'),old);old.next(true);assert.equal(h.phone.presence.current,undefined);}
  h.listener('.info/connected').next(true);await dWait(()=>!!h.phone.presence.current);
  h.listener('/session').next({...h.session,generation:'g2'});h.listener('/tabletPresence/links/tablet1').next('live');await dWait(()=>h.writes.some(w=>w[1].generation==='g2'),'ACK g2 '+mode);
  h.listener('/session').next({...h.session,generation:'g2',phase:'active'});await dWait(()=>h.phone.canSend,'canSend '+mode);h.phone.close();assert.ok(h.listeners.every(l=>!l.active));
 }
});
test('F0DT L01 denied termination retry, retained candidate, no automatic reopen',async()=>{
 const h=dOwner('denied');await h.owner.terminate();assert.equal(h.owner.termination,'denied');const original=h.owner.terminalCandidate;
 h.recover();await h.owner.terminate();assert.equal(h.owner.phase,'terminated');assert.equal(h.owner.termination,'confirmed');assert.equal(h.remote().revision,original.revision);
 assert.equal(h.counts().writes,2);assert.equal(h.counts().resumes,1);await h.owner.terminate();assert.equal(h.counts().writes,2);h.owner.close();
});
test('F0DT L01 termination requested during activation await suppresses local resume',async()=>{
 const h=dOwner('ok'),entered=deferred(),release=deferred();
 // White-box race: activation is in flight, then the owner requests termination.
 h.owner.status={...h.remote(),phase:'aligning'};h.owner.step=async()=>{entered.resolve();await release.promise;};
 h.owner.kick();await entered.promise;const done=h.owner.terminate();assert.equal(h.owner.phase,'suspended');assert.equal(h.seq.isPaused,true);
 release.resolve();await done;assert.equal(h.owner.phase,'terminated');assert.equal(h.remote().phase,'terminated');assert.equal(h.counts().resumes,1);assert.equal(h.counts().closed,1);
});
test('F0DT L03 original intention retained, queued/receipt/old generation outcomes and late reads',async()=>{
 const c=pingAt('pending'),status={...initialSession(epoch),phase:'aligning',generation:'new'};
 let receipt=null,queued=null,remote=status,reads=[],online=true;const t={uid:'a',readServer:async p=>{reads.push(p);if(!online)throw Error('offline');return p.includes('/receipts/')?receipt:p.includes('/commands/')?queued:remote;}};
 const resolve=(f='old')=>reconcileIntent(t,syncCode,c,f,status,()=>true,undefined,30);
 online=false;assert.equal((await resolve()).kind,'uncertain');online=true;
 queued=c;assert.equal((await resolve()).kind,'queued');
 receipt={id:c.id,epoch,status:'accepted',reason:'ok',counter:1,notice:'PING accettato: pending'};assert.deepEqual(await resolve(),{kind:'terminal',receipt});
 receipt=null;queued=null;assert.equal((await resolve('new')).kind,'uncertain');remote={...status,generation:'different'};assert.equal((await resolve()).kind,'uncertain');
 remote=status;assert.equal((await resolve()).kind,'not-queued');assert.deepEqual(c,pingAt('pending'));
 let active=true;const d=deferred();t.readServer=async p=>{reads.push(p);return d.promise;};const n=reads.length;
 const r=reconcileIntent(t,syncCode,c,'old',status,()=>active,undefined,30);active=false;d.resolve(null);assert.equal((await r).kind,'uncertain');assert.equal(reads.length,n+1);
});

test('F0DT L04 late presence publication acknowledgement after disconnect does not reactivate marker',async()=>{
 const release=deferred(),entered=deferred();let callback,updates=0,arms=0,stops=0;
 const t={uid:'a',subscribe:(_p,next)=>{callback=next;return()=>stops++;},armDisconnect:async()=>{arms++;},update:async()=>{updates++;if(updates===1){entered.resolve();await release.promise;}},connection:()=>{}};
 const p=new ConnectionPresence(t,syncRoot,()=>{},()=>{},100);p.start();callback(true);await entered.promise;callback(false);release.resolve();await release.promise;await Promise.resolve();
 assert.equal(p.current,undefined);callback(true);await dWait(()=>!!p.current);assert.equal(updates,2);assert.equal(arms,2);p.close();assert.equal(stops,1);assert.equal(p.current,undefined);
});

import {genesis,migrateLegacy,parseDurable,successor,lineage,openPing,total,proposePing} from '../dist/saves/persistent.js';
test('F0EA-A01 legacy migration is non-destructive, aggregate only, strict codec retained',async()=>{
 const original=JSON.stringify({schema:1,epoch:'old',counter:3,accepted:['a:a','a:b','b:a']});
 const a=await migrateLegacy(original,'campaign','root'),b=await migrateLegacy(original,'campaign','root');
 assert.deepEqual(a,b);assert.equal(a.pingTotal,3);assert.equal(a.schema,2);assert.equal(a.generation,0);assert.equal(a.previousId,null);
 assert.deepEqual(JSON.parse(original),decode(original));assert.deepEqual(await parseDurable(JSON.stringify(a)),a);
 assert.deepEqual(Object.keys(a).sort(),['schema','campaignId','checkpointId','previousId','generation','boundary','pingTotal','digest'].sort());
 for(const x of ['epoch','accepted','owner','receipt','uid'])assert.equal(Object.hasOwn(a,x),false);
 await assert.rejects(migrateLegacy(original.replace('"counter":3','"counter":4'),'campaign'));
 await assert.rejects(migrateLegacy(original.replace('"schema":1','"schema":1,"schema":1'),'campaign'));
 assert.throws(()=>decode(JSON.stringify(a)));
});
test('F0EA-A01 cumulative anchor, same epoch markers, new cold epoch and repeat identity',async()=>{
 const root=await migrateLegacy(JSON.stringify({schema:1,epoch:'old',counter:1,accepted:['a:a']}),'c','root');
 let state=await openPing(root,'e1');assert.equal(total(state),1);
 const c=command('e1','a');state=proposePing(state,'a',c).state;
 assert.equal(total(state),2);assert.equal(state.anchor,1);assert.equal(state.session.counter,1);
 assert.equal(proposePing(state,'a',c).result,'duplicate');
 const c1=await successor(root,total(state),'cp1');const c2=await successor(c1,total(state),'cp2');
 assert.ok(lineage(root,c1)&&lineage(c1,c2));assert.equal(state.anchor,1);assert.deepEqual(state.session.accepted,['a:a']);
 assert.equal(proposePing(state,'a',c).result,'duplicate');
 const cold=await openPing(c2,'e2');assert.equal(total(cold),2);assert.equal(cold.session.counter,0);assert.equal(proposePing(cold,'a',c).result,'rejected');
 const next=proposePing(cold,'a',command('e2','a'));assert.equal(total(next.state),3);assert.equal(next.state.session.accepted.length,1);
 assert.equal(proposePing(next.state,'a',command('e2','a')).result,'duplicate');
});
test('F0EA-A01 version, digest, duplicate keys, lineage and numerical limits',async()=>{
 const root=await genesis('c','root'),json=JSON.stringify(root);
 for(const bad of [json.replace('"schema":2','"schema":3'),json.replace('"pingTotal":0','"pingTotal":1'),json.replace('"schema":2','"schema":2,"schema":2'),json.replace('"schema":2','"schema":2,"\\u0073chema":2'),json.replace('"boundary":"initial"','"boundary":["initial"]'),json.replace('"digest":','"extra":1,"digest":'),'{',json.replace(root.digest,'0'.repeat(64))])await assert.rejects(parseDurable(bad));
 const max=await successor(root,Number.MAX_SAFE_INTEGER,'max'),s=await openPing(max,'e1');
 assert.equal(total(s),Number.MAX_SAFE_INTEGER);assert.equal(proposePing(s,'a',command('e1','x')).result,'rejected');
 await assert.rejects(successor(max,Number.MAX_SAFE_INTEGER+1,'overflow'));
 await assert.rejects(successor(max,0,'rollback'));await assert.rejects(successor(root,0,'root'));
 const other=await genesis('different','other');assert.equal(lineage(other,max),false);
 assert.throws(()=>total({...s,anchor:Number.MAX_SAFE_INTEGER,session:{schema:1,epoch:'e1',counter:1,accepted:['a:a']}}));
 assert.throws(()=>total({...s,session:{schema:1,epoch:'e1',counter:2,accepted:['a:a']}}));
 console.log('F0EA schema '+JSON.stringify({max:total(s),migration:true,duplicateKeys:'rejected',oldCodec:'retained'}));
});
