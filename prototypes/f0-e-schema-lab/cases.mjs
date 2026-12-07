import a from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {codec,engine,schema} from './original.mjs';
import {decode,digest,encode,initial,migrate} from './checkpoint.mjs';
import {MemoryArchive} from './archive.mjs';
import {LocalPublisher,Session,matchesReceipt,strategies} from './session.mjs';
import {checkpoint,hit,legacy,meta,players,prep,start,uids} from './fixtures.mjs';

export const cases=[];
function test(name,run){cases.push({name,run});}
const has=(code)=>({code});
const tweak=(base,change)=>{
  const o=JSON.parse(base);
  change(o);
  return JSON.stringify(o);
};

test('01 Codec reale: counter positivo + registro vuoto non e\' salvabile',()=>{
  let s=engine.initial('old-epoch');
  for(const [sender,id] of [['old-phone','ping-1'],['other-phone','ping-2'],['old-phone','ping-3']])
    s=engine.apply(s,sender,schema.command('old-epoch',id)).state;
  a.deepEqual(codec.decode(legacy),s);
  a.throws(()=>codec.encode({...s,epoch:'new-epoch',accepted:[]}),/Invalid checkpoint/);
  a.throws(()=>codec.encode({...s,counter:0}),/Invalid checkpoint/);
});
test('02 Migrazione deterministica e idempotente; copia originale intatta',()=>{
  const before=readFileSync(new URL('./fixtures/legacy-v1.json',import.meta.url),'utf8');
  const bytes=checkpoint(), d=decode(bytes);
  a.equal(d.data.state.pingTotal,3);
  a.equal(d.data.generation,0);
  a.equal(d.data.previousId,null);
  a.equal(d.data.boundary,'legacy-import');
  a.equal(bytes,checkpoint());
  a.equal(bytes,migrate(bytes,meta));
  a.equal(bytes,encode(d.data));
  a.equal(digest(before),digest(legacy));
  a.equal(readFileSync(new URL('./fixtures/legacy-v1.json',import.meta.url),'utf8'),before);
  a.doesNotMatch(bytes,/old-epoch|old-phone|ping-1|accepted/);
  a.throws(()=>migrate(bytes,{...meta,campaignId:'other'}),has('IMPORT_ID'));
  a.throws(()=>migrate(bytes,{...meta,players:[]}),has('IMPORT_ID'));
  a.deepEqual(decode(migrate(legacy,{campaignId:'without',checkpointId:'roster'})).data.state.players,[]);
});
test('03 Rifiuti v1: corrotto, duplicati, UID/ID invalidi, campo extra, versione e overflow',()=>{
  for(const invalid of ['{',legacy.replace('3,','2,'),legacy.replace('other-phone:ping-2','old-phone:ping-1'),
    legacy.replace('other-phone:ping-2','other:phone:ping-2'),legacy.replace('"counter":','"queue":[],"counter":'),
    legacy.replace('"schema": 1','"schema": 3'),legacy.replace('3,','9007199254740992,'),
    legacy.replace('"schema": 1','"schema": 1,"sc\\u0068ema":1')]) a.throws(()=>migrate(invalid,meta));
});
test('04 Rifiuti v2: digest, campi, versione, riferimenti, duplicati e interi non sicuri',()=>{
  const b=checkpoint(), {data}=decode(b);
  a.throws(()=>decode(tweak(b,x=>x.data.state.pingTotal++)),has('INTEGRITY'));
  a.throws(()=>decode(tweak(b,x=>x.schemaVersion=3)),has('FUTURE'));
  a.throws(()=>decode(tweak(b,x=>x.session={})),has('SHAPE'));
  a.throws(()=>decode(tweak(b,x=>x.data.state.queue=[])),has('STATE'));
  a.throws(()=>decode(b.replace('"schemaVersion":2','"schemaVersion":2,"schemaVersion":2')),has('DUPLICATE_FIELD'));
  a.throws(()=>encode({...data,generation:1}),has('LINEAGE'));
  a.throws(()=>encode({...data,generation:1,previousId:data.checkpointId,boundary:'turn-end'}),has('LINEAGE'));
  for(const bad of [NaN,-1,-0,1.1,Number.MAX_SAFE_INTEGER+1])
    a.throws(()=>encode({...data,state:{...data.state,pingTotal:bad}}),has('STATE'));
  a.throws(()=>encode({...data,state:{...data.state,players:[players[0],players[0]]}}),has('PLAYER'));
  a.equal(decode(JSON.stringify(JSON.parse(b),null,2)).bytes,b);
});
test('05 Archivio CAS: conflitto, retry stessa coppia e copia precedente conservata',()=>{
  const b=checkpoint(), ar=new MemoryArchive(b), s=start('base-plus',b);
  const x=s.candidate('cp-X'), y=s.candidate('cp-Y');
  a.equal(s.save(ar,x),'committed');
  a.equal(s.save(ar,x),'already');
  for(const candidate of [y.bytes,'{','{"schemaVersion":999}']) {
    a.throws(()=>ar.commit(b,candidate));
    a.deepEqual(ar.snapshot(),[x.bytes,b]);
  }
  const sameHeader=encode({...decode(b).data,state:{pingTotal:4,players}});
  a.throws(()=>ar.commit(sameHeader,y.bytes),has('STALE'));
  a.deepEqual(ar.snapshot(),[x.bytes,b]);
});
test('06 Fallback scelto esplicitamente; niente downgrade di una versione futura',()=>{
  const b=checkpoint(), s=start('base-plus',b), newer=s.candidate('cp-new').bytes;
  a.equal(MemoryArchive.inspectCopies(newer,b,meta.campaignId).slot,'current');
  a.deepEqual(MemoryArchive.inspectCopies('corrotto',b,meta.campaignId),{slot:'previous',checkpoint:decode(b)});
  a.throws(()=>MemoryArchive.inspectCopies('corrotto','anche rotto',meta.campaignId),has('JSON'));
  a.throws(()=>MemoryArchive.inspectCopies('{"schemaVersion":3}',b,meta.campaignId),has('FUTURE'));
  const wrong=initial('other','cp-import',players);
  a.throws(()=>new MemoryArchive(newer,wrong),has('LINEAGE'));
  a.throws(()=>MemoryArchive.inspectCopies('corrotto',wrong,meta.campaignId),has('CAMPAIGN'));
  a.throws(()=>MemoryArchive.inspectCopies(wrong,b,meta.campaignId),has('CAMPAIGN'));
});
test('07 Ricevuta con stesso UID/ID ma epoca, stanza, commit o stato diversi non e\' una prova',()=>{
  const r={room:'room',epoch:'new',uid:'u',id:'a',playerId:'crew-1',status:'accepted',counter:4,commitId:'witness'};
  a.equal(matchesReceipt(r,{...r}),true);
  for(const key of Object.keys(r)) a.equal(matchesReceipt(r,{...r,[key]:'other'}),false);
  a.equal(matchesReceipt(r,{...r,secret:'unrelated'}),false);
});
for (const layout of strategies) {
  const group=(n,label,run)=>test(n+' '+layout+' · '+label,run);
  group('08','riavvio da v1: stesso UID/ID distinto dal replay, per UID e stanza',()=>{
    const s=start(layout), now=s.alignment();
    a.equal(now.counter,3);
    a.notEqual(now.epoch,'old-epoch');
    a.equal(s.prepare(now.room,'old-phone',schema.command('old-epoch','ping-1')).status,'stale-or-invalid');
    a.equal(prep(s,'ping-1','old-phone',{...now,room:'old-room'}).status,'stale-or-invalid');
    a.equal(hit(s),'accepted');
    a.equal(hit(s),'duplicate');
    a.equal(hit(s,'ping-1','other-phone'),'accepted');
    a.equal(s.publicView().counter,5);
    a.equal(s.receipt('old-phone','ping-1').counter,4);
    a.equal(s.receipt('other-phone','ping-1').counter,5);
  });
  group('09','RAM viva: stessa epoca e registro, ACK mancanti/obsoleti non bastano',()=>{
    const s=start(layout);
    a.equal(hit(s),'accepted');
    const before=s.alignment();
    s.pause();
    a.equal(hit(s,'new'),'blocked');
    a.throws(()=>s.resume(before,uids),has('ALIGN'));
    const now=s.alignment();
    a.throws(()=>s.resume(now,uids.slice(0,2)),has('ALIGN'));
    a.throws(()=>s.bind('phone-new','crew-3'),has('BIND'));
    s.resume(now,uids);
    a.equal(before.epoch,now.epoch); a.equal(before.room,now.room);
    a.equal(s.publicView().counter,4);
    a.equal(hit(s),'duplicate');
  });
  group('10','ACK perso dopo commit: candidato preservato, promozione una volta',()=>{
    const s=start(layout);
    a.equal(hit(s,'lost','old-phone','lost-after'),'uncertain');
    a.equal(s.publicView().counter,3);
    a.equal(hit(s,'extra'),'blocked');
    a.throws(()=>s.resume(s.alignment(),uids),has('ALIGN'));
    a.throws(()=>s.candidate('not-yet'),has('BOUNDARY_BLOCKED'));
    a.equal(s.reconcile(),'accepted');
    a.equal(s.reconcile(),'idle');
    s.resume(s.alignment(),uids);
    a.equal(hit(s,'lost'),'duplicate');
    a.equal(s.publicView().counter,4);
  });
  group('11','ACK perso senza esito: non dedurre nessun commit da silenzio o proiezione',()=>{
    const s=start(layout), pub=new LocalPublisher();
    let witness;
    const spy={
      emit(plan,mode){witness=plan;return pub.emit(plan,mode);},
      proof(plan){return pub.proof(plan);}
    };
    a.equal(hit(s,'missing','old-phone','unknown',spy),'uncertain');
    a.equal(s.reconcile(),'uncertain');
    a.throws(()=>s.retryIntent(),has('RETRY'));
    a.equal(s.publicView().counter,3);
    pub.settle(witness,false);
    a.equal(s.reconcile(),'not-committed');
    s.resume(s.alignment(),uids);
    a.equal(hit(s,'different'),'blocked');
    const same=s.retryIntent();
    a.equal(same.status,'prepared');
    a.equal(hit(s,'also-different'),'blocked');
    a.deepEqual(Object.keys(witness).sort(),['input','receipt']);
    let retryWitness;
    const p=new LocalPublisher();
    a.equal(s.publish(same.handle,{emit(req,mode){retryWitness=req;return p.emit(req,mode);}}),'accepted');
    a.deepEqual(witness,retryWitness);
    a.equal(s.receipt('old-phone','missing').counter,4);
  });
  group('17','Ricevuta errata su richiesta incerta non promuove RAM',()=>{
    const s=start(layout), pub=new LocalPublisher();
    let wrong=true;
    const spy={
      emit(plan,mode){return pub.emit(plan,mode);},
      proof(plan){const got=pub.proof(plan);return wrong ? {...got,receipt:{...got.receipt,epoch:'old-epoch'}} : got;}
    };
    a.equal(hit(s,'scope','old-phone','lost-after',spy),'uncertain');
    a.throws(()=>s.reconcile(),has('PROOF'));
    a.equal(s.publicView().counter,3);
    a.throws(()=>s.resume(s.alignment(),uids),has('ALIGN'));
    wrong=false;
    a.equal(s.reconcile(),'accepted');
    a.equal(s.publicView().counter,4);
  });
  group('12','Piani concorrenti, altro processo e pausa invalidano la proposta non trasmessa',()=>{
    const s=start(layout), p=new LocalPublisher(), x=prep(s,'A'), y=prep(s,'B');
    const outsider=start(layout);
    a.throws(()=>outsider.publish(x.handle,p),has('STALE_PLAN'));
    a.equal(s.publish(x.handle,p),'accepted');
    a.throws(()=>s.publish(y.handle,p),has('STALE_PLAN'));
    const z=prep(s,'Z');
    s.pause();s.resume(s.alignment(),uids);
    a.throws(()=>s.publish(z.handle,p),has('STALE_PLAN'));
    a.equal(s.publicView().counter,4);
    a.equal(hit(s,'B'),'accepted');
  });
  group('13','Checkpoint dopo azioni: niente cancellazione marker; cold restart senza replay',()=>{
    const b=checkpoint(), ar=new MemoryArchive(b), s=start(layout,b);
    a.equal(hit(s,'saved'),'accepted');
    const one=s.candidate('one');
    a.equal(s.save(ar,one),'committed');
    a.equal(hit(s,'saved'),'duplicate');
    a.equal(hit(s,'second'),'accepted');
    const two=s.candidate('two');
    a.equal(s.save(ar,two),'committed');
    a.deepEqual(ar.snapshot(),[two.bytes,one.bytes]);
    a.equal(hit(s,'post'),'accepted');
    const old=s.alignment();
    s.abandon();
    const restarted=start(layout,ar.snapshot()[0],['replaced','other-phone','phone-3']);
    a.equal(restarted.publicView().counter,5);
    a.notEqual(restarted.alignment().epoch,old.epoch);
    a.equal(prep(restarted,'post','replaced',old).status,'stale-or-invalid');
    a.equal(restarted.prepare(restarted.alignment().room,'old-phone',schema.command(restarted.alignment().epoch,'post')).status,'unauthorized');
    a.equal(restarted.receipt('replaced','saved'),null);
    a.equal(hit(restarted,'new','replaced'),'accepted');
    a.equal(restarted.publicView().counter,6);
  });
  group('14','Checkpoint candidato stale dopo nuova RAM, pausa o consolidato concorrente',()=>{
    const b=checkpoint(), ar=new MemoryArchive(b), s=start(layout,b), other=start(layout,b);
    const x=s.candidate('cp-stale');
    hit(s,'moved');
    a.throws(()=>s.save(ar,x),has('BOUNDARY_STALE'));
    const y=s.candidate('cp-stale-after-pause');
    s.pause();s.resume(s.alignment(),uids);
    a.throws(()=>s.save(ar,y),has('BOUNDARY_STALE'));
    const z=s.candidate('cp-new');
    const winning=other.candidate('cp-other');
    other.save(ar,winning);
    a.throws(()=>s.save(ar,z),has('STALE'));
    a.deepEqual(ar.snapshot(),[winning.bytes,b]);
  });
  group('15','Limiti numerici e proiezioni separate',()=>{
    const b=decode(checkpoint()).data;
    const big=encode({...b,state:{...b.state,pingTotal:Number.MAX_SAFE_INTEGER-1}});
    const s=start(layout,big);
    a.equal(hit(s),'accepted');
    a.equal(hit(s,'excess'),'overflow');
    a.equal(hit(s),'duplicate');
    a.equal(s.receipt('old-phone','excess'),null);
    a.equal(s.publicView().counter,Number.MAX_SAFE_INTEGER);
    a.deepEqual(Object.keys(s.publicView()).sort(),['counter','epoch']);
    a.equal(s.personalView('old-phone').note,players[0].note);
    a.doesNotMatch(JSON.stringify(s.personalView('other-phone')),/ALFA|GAMMA|old-phone/);
    a.throws(()=>s.personalView('unbound'),has('BIND'));
    a.doesNotMatch(JSON.stringify(s.receipt('old-phone','ping-1')),/crew-|commitId|old-phone|ALFA/);
    a.deepEqual(new Session(initial('new','start',players),layout).publicView().counter,0);
  });
}
test('16 Parita differenziale tra le due strategie (sequenze riproducibili, 3 terminali)',()=>{
  const results=strategies.map(layout=>{
    const b=checkpoint(), ar=new MemoryArchive(b), s=start(layout,b);
    const trace=[];
    for(let i=0;i<60;i++){
      const uid=uids[(i*7)%3], id='ping-'+(i%8);
      trace.push([hit(s,id,uid),s.publicView().counter]);
      if(i===22 || i===43) {
        s.save(ar,s.candidate('checkpoint-'+i));
        s.pause(); s.resume(s.alignment(),uids);
      }
    }
    return {trace, durable:ar.snapshot()};
  });
  a.deepEqual(...results);
  a.equal(results[0].trace.at(-1)[1],27);
});
