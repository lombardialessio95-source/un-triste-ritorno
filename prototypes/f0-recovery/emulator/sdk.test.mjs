import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';
import {planRecovery} from './wire.mjs';
import {initializeApp,deleteApp,getAuth,connectAuthEmulator,updateCurrentUser,getDatabase,
  connectDatabaseEmulator,ref,set,onValue,goOffline,host,port,authPort,ns,phone,route,rest,read,
  content,seed,transfer,observe} from './sdk-fixture.mjs';
function proposal(players,newUid,seat=0,index=0) {
  return {epoch:'fixture',playerId:'p'+(seat+1),oldUid:players[seat].user.uid,newUid,
    generation:1,requestId:'q'+index,key:'fixture:'+(seat+1)+':'+index+':'+newUid,
    authorizedView:{objective:'synthetic-'+(seat+1),clue:'clue-'+(seat+1),card:'card-'+(seat+1)}};
}
for(const n of [3,12]) test(`SDK + Auth / RTDB reali: ${n} posti, 2 candidati, due schede tablet, Rules e listener`,{timeout:30_000},async(t)=>{
  const apps=await Promise.all(Array.from({length:n+3},phone));
  const [owner,x,y,...players]=apps, room='r'+randomUUID(), clean=[], secondApp=await phone();
  let extraDb, extra;
  try {
    const base=content(owner.user.uid,players);await seed(owner,room,base);
    const old=players[0], other=players[1], a=proposal(players,x.user.uid,0,1),b=proposal(players,y.user.uid,0,2);
    const privateTail=uid=>'/private/'+uid, receiptTail=uid=>'/receipts/'+uid;
        const listeners=players.map((client,i)=>{
      const listener=observe(client,room,privateTail(client.user.uid));clean.push(listener.stop);
      return listener;
    });
    const oldListener=listeners[0];
    const initial=await Promise.all(listeners.map(listener=>listener.first));
    assert.deepEqual(initial.map(v=>v.objective),players.map((_,i)=>'synthetic-'+(i+1)));
    assert.equal((await rest(old,room,receiptTail(old.user.uid))).data.last.status,'committed');
    assert.equal((await rest(x,room,privateTail(x.user.uid))).status,401);
    assert.equal((await rest(other,room,privateTail(old.user.uid))).status,401);
    assert.equal((await rest(other,room,'/private')).status,401);
    assert.equal((await rest(other,room,'')).status,401);

    const blocked=planRecovery(base,a).next;
    await assert.rejects(set(ref(secondApp.db,route(room)),blocked),/permission_denied/i);
    assert.deepEqual(await read(owner,room,''),base);
    // Denial via invalid revision must not atomically revoke access or publish new projection.
    blocked.revision=base.revision;
    await assert.rejects(set(ref(owner.db,route(room)),blocked),/permission_denied/i);
    assert.deepEqual(await read(owner,room,''),base);

    // Independent RTDB SDK app/socket but the same real anonymous Auth UID, for tablet contention.
    extra=initializeApp({projectId:'demo-utr-recovery',apiKey:'synthetic-demo',
      databaseURL:'http://127.0.0.1:19160?ns='+ns},randomUUID());
    const sameAuth=getAuth(extra);connectAuthEmulator(sameAuth,`http://${host}:${authPort}`,{disableWarnings:true});
    await updateCurrentUser(sameAuth,owner.user);
    assert.equal(sameAuth.currentUser.uid,owner.user.uid);
    extraDb=getDatabase(extra);connectDatabaseEmulator(extraDb,host,port);
    const start=performance.now(), results=await Promise.all([transfer(owner,room,a),transfer({db:extraDb},room,b)]),
      elapsed=performance.now()-start;
    assert.equal(results.filter(r=>r==='committed').length,1);
    assert.equal(results.filter(r=>r==='stale').length,1);
    const [win,lose,winner]=results[0]==='committed'?[x,y,a]:[y,x,b];
    const current=await read(owner,room,'');
    assert.equal(current.revision,1);assert.equal(current.public.effects,1);
    assert.equal(current.bindings.p1.uid,win.user.uid);
    assert.equal(current.receipts[old.user.uid].last.status,'committed');
    assert.equal(current.receipts[win.user.uid],undefined);
    assert.equal(await transfer(owner,room,winner),'already-committed');
    assert.equal(await transfer(owner,room,proposal(players,win.user.uid,1,3)),'stale');
    assert.equal((await rest(old,room,privateTail(old.user.uid))).status,401);
    assert.equal((await rest(old,room,receiptTail(old.user.uid))).status,401);
    assert.equal((await rest(lose,room,privateTail(lose.user.uid))).status,401);
    assert.equal((await rest(other,room,privateTail(win.user.uid))).status,401);

    const newListener=observe(win,room,privateTail(win.user.uid));clean.push(newListener.stop);
    assert.equal((await newListener.first).objective,'synthetic-1');
    assert.equal((await rest(win,room,privateTail(win.user.uid))).data.card,'card-1');
    const before=oldListener.count();
    // Update the currently authorized projection via tablet, and use that receipt to verify an actual subsequent event.
    current.revision=2;current.private[win.user.uid].card='card-1-b';
    const confirmed=new Promise((resolve,reject)=>{
      clean.push(onValue(ref(win.db,route(room,privateTail(win.user.uid))), snap=>{if(snap.val()?.card==='card-1-b')resolve();},reject));
    });
    await set(ref(owner.db,route(room)),current);await confirmed;
    assert.equal(oldListener.error(),true);
    assert.equal(oldListener.count(),before);
    assert.equal((await rest(old,room,privateTail(old.user.uid))).status,401);
    t.diagnostic(JSON.stringify({n,activeInitialPhoneListeners:listeners.length,authAccounts:apps.length+1,tabletSockets:2,pairedCandidates:2,parallelRoundTripMs:+elapsed.toFixed(2),
      oldListenerCancelled:oldListener.error(),oldPostRevocationCallbacks:oldListener.count()-before,
      newCallbacks:newListener.count()}));
  } finally {clean.forEach(f=>f()); if(extraDb)goOffline(extraDb); if(extra)await deleteApp(extra); await Promise.all([...apps,secondApp].map(a=>a.stop()));}
});
