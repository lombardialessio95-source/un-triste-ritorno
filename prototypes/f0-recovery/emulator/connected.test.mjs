import test from 'node:test';
import assert from 'node:assert/strict';
import {TabletLab,ReceiptView} from '../recovery.mjs';
import {recoveryBridge} from './bridge.mjs';
import {phone,rest,content,seed,transfer,observe} from './sdk-fixture.mjs';

const elapsed=(from)=>+(performance.now()-from).toFixed(2);
const byteLength=o=>Buffer.byteLength(JSON.stringify(o));
const fixturePayload=bytes=>('demo-journal'.repeat(Math.ceil(bytes/12))).slice(0,bytes);

for(const n of [3,12]) for(const payload of [2048,8192,65536]) test(`Flusso collegato ${n} (${payload} B): Web Crypto sul tablet → SDK → proiezione autenticata → barriera`,
 {timeout:30000}, async t=>{
  const clients=[], stops=[];
  const counts={transactions:0,transactionCallbacks:0,listenerStarts:0,listenerStops:0,restReads:0};
  const get=async(...args)=>{counts.restReads++;return rest(...args);};
  try {
    const all=await Promise.all(Array.from({length:n+3},async()=>{const p=await phone();clients.push(p);return p;}));
    const [owner,x,y,...humans]=all;
    const lab=new TabletLab(n,null,humans.map(p=>p.user.uid));
    const old=humans[0], peer=humans[1];
    const who=p=>({uid:p.user.uid,client:p});
    const oldScope=lab.privateView(old.user.uid);
    lab.enqueue(oldScope,'old-1');lab.commit(oldScope,'old-1');lab.enqueue(oldScope,'pending-old');
    const {room,epoch}=lab.publicView();
    let code;
    await lab.issueFixture('p1',s=>{code=s;});
    const verifier=JSON.parse((await lab.checkpointFixture()).shape).verifiers[0][2];
    let roomSnapshot=content(owner.user.uid,humans);
    roomSnapshot.epoch=epoch;roomSnapshot.public.epoch=epoch;
    roomSnapshot.public.events=fixturePayload(payload);
    for(const human of humans) {
      const uid=human.user.uid,v=lab.privateView(uid);
      Object.assign(roomSnapshot.private[uid],v.personal,{playerId:v.playerId});
      if(v.characters.length)roomSnapshot.private[uid].characters=Object.fromEntries(v.characters.map(c=>[c.id,c]));
    }
    await seed(owner,room,roomSnapshot);
    const initialBytes=byteLength(roomSnapshot);
    const clientsAndListeners=humans.map(h=>{const l=observe(h,room,'/private/'+h.user.uid);stops.push(l.stop);counts.listenerStarts++;return l;});
    await Promise.all(clientsAndListeners.map(l=>l.first));
    const lateListener=clientsAndListeners[0], lateView=new ReceiptView();
    lateView.enable(oldScope);lateView.intend('old-1');
    const delayedRead=await get(old,room,'/receipts/'+old.user.uid);
    assert.equal(delayedRead.status,200);
    let deliver;
    const late=lateView.verify(()=>new Promise(r=>{deliver=r;}),s=>!!s&&!!lab.privateView(s.uid));

    lab.disconnect(old.user.uid);
    let dispatched=0;
    const confirm=async(p,r)=>{
      // RTDB non è la fonte del codice. Entrambe le letture usano le credenziali del telefono.
      const priv=await get(p.client,r,'/private/'+p.uid);
      const pub=await get(p.client,r,'/public');
      if(!priv.data||!pub.data) return null;
      return {epoch:pub.data.epoch, playerId:priv.data.playerId,generation:priv.data.generation,publicRevision:pub.data.revision};
    };
    const roomHead=async r=>(await get(owner,r,'')).data;
    const bridge=recoveryBridge(lab,{roomHead,confirm,dispatch:async plan=>{
      dispatched++;
      const serialized=JSON.stringify(plan);
      assert.equal(serialized.includes(code),false);
      assert.equal(serialized.includes(verifier),false);
      assert.equal(Object.hasOwn(plan,'ticket'),false);
      const result=await transfer(owner,room,plan,counts);
      if(!['committed','already-committed'].includes(result)) return result;
      const current=await roomHead(room);
      const binding=current?.bindings?.[plan.playerId], recorded=current?.outcomes?.[plan.requestId];
      if(recorded?.key!==plan.key||binding?.uid!==plan.newUid||binding?.generation!==plan.generation+1
         ||current.epoch!==plan.epoch) return 'unknown';
      return result;
    }});
    const request=lab.request(lab.pair(x.user.uid).ticket,'p1','request-p1');
    const rival=lab.request(lab.pair(y.user.uid).ticket,'p1','request-rival');
    const bad=await bridge.authorize(request, '0'.repeat(32));
    assert.equal(bad,null);assert.equal(await bridge.recover(bad),'denied');
    assert.equal(dispatched,0); assert.equal((await roomHead(room)).revision,0);
    const approved=await bridge.authorize(request,code), pretender=await bridge.authorize(rival,code);
    assert.ok(approved&&pretender);
    const start=performance.now();
    const [out,rivalOutcome]=await Promise.all([bridge.recover(approved,{simulateMissingReply:true}),bridge.recover(pretender)]);
    const transferMs=elapsed(start);
    assert.equal(out,'uncertain');assert.equal(rivalOutcome,'busy');
    assert.equal(await bridge.resume(),false);
    assert.equal((await roomHead(room)).revision,1);
    assert.equal((await get(old,room,'/private/'+old.user.uid)).status,401);
    assert.equal((await get(peer,room,'/private/'+x.user.uid)).status,401);
    const restored=await get(x,room,'/private/'+x.user.uid);
    assert.equal(restored.data.objective,'obiettivo-demo-1');
    assert.equal(restored.data.characters.pg2.controller,'p1');
    assert.equal(JSON.stringify(restored.data).includes('obiettivo-demo-2'),false);
    assert.equal((await get(x,room,'/receipts/'+x.user.uid)).data,null);
    assert.equal(lateListener.error(),true);

    const retry=performance.now();
    assert.equal(await bridge.recover(approved),'committed');
    const retryMs=elapsed(retry);
    assert.equal(await bridge.recover(approved),'committed'); // same handle, zero extra writes
    assert.equal(dispatched,2);
    assert.equal(await bridge.recover(pretender),'stale');
    assert.equal(lab.commit(oldScope,'pending-old').status,'denied');
    assert.equal(lab.publicView().effects,1);
    lateView.invalidate(); deliver(delayedRead.data.last);
    assert.equal(await late,false); assert.equal(lateView.state().receipt,null);

    const align=performance.now();
    assert.equal(await bridge.resume(),false);
    assert.equal(await bridge.acknowledge(who(old)),false);
    assert.equal(await bridge.acknowledge(who(x)),true);
    assert.equal(await bridge.resume(),false);
    for(const h of humans.slice(1)) assert.equal(await bridge.acknowledge(who(h)),true);
    assert.equal(await bridge.resume(),true);
    const alignmentMs=elapsed(align);
    roomSnapshot=await roomHead(room);
    assert.equal(roomSnapshot.revision,1);assert.equal(roomSnapshot.public.effects,1);
    const frozen=JSON.stringify(roomSnapshot);
    assert.equal(frozen.includes(verifier)||frozen.includes(code),false);
    const oldCallbacks=lateListener.count();
    assert.equal(oldCallbacks,1);
    stops.splice(0).forEach(stop=>{stop();counts.listenerStops++;});
    assert.equal(counts.listenerStarts,counts.listenerStops);
    t.diagnostic(JSON.stringify({n,payload,initialBytes,finalBytes:byteLength(roomSnapshot),transferMs,retryMs,alignmentMs,...counts,oldCallbacksAfterRevocation:oldCallbacks-1}));
  } finally {
    stops.forEach(stop=>{stop();counts.listenerStops++;});
    await Promise.all(clients.map(p=>p.stop()));
  }
});
