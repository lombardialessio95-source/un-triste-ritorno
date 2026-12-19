import test from 'node:test';
import assert from 'node:assert/strict';
import {ConfirmedPhoneProjection,samePhonePhoto} from '../dist/network/phone-projection.js';
import {GameplayWire} from '../dist/network/gameplay-wire.js';

const make=(generation,stamp,revision,personal={name:'Ada'},epoch='origin')=>({epoch,generation,stamp,revision,payload:JSON.stringify({public:{phase:'operations'},personal})});

test('POST-19: ordinary out-of-order publication retains the last confirmed phone frame, never authorizes it',()=>{
 const cache=new ConfirmedPhoneProjection();
 const old=make('g1','old',2);
 const next=make('g1','next',3,{name:'Ada',message:'Nuova scelta'});
 const display=(p,v)=>cache.display(p,v,'g1',true)?.data;
 assert.equal(display(old,old).personal.name,'Ada');
 assert.equal(display(next,old).personal.message,undefined);
 assert.equal(samePhonePhoto(next,old,'g1'),false);
 assert.equal(display(old,next).personal.message,undefined);
 assert.equal(display(next,next).personal.message,'Nuova scelta');
 assert.equal(samePhonePhoto(next,next,'g1'),true);
 assert.equal(display(old,old).personal.message,'Nuova scelta','origin cannot drag a live screen backwards');
});

test('POST-19: no private fallback on removal, denied/gone session, epoch or generation change',()=>{
 const old=make('g1','old',2);
 const next=make('g1','next',3);
 const empty=make('g1','next',3,null);
 const unusual=make('g1','next',3,undefined,'different');
 const malformed={...next,payload:'{badJSON'};
 const newGen=make('g2','reset',3);
 for(const [pub,priv,generation,authorized] of [
  [next,null,'g1',true],
  [old,empty,'g1',true],
  [old,old,'g1',false],
  [old,unusual,'g1',true],
  [old,malformed,'g1',true],
  [newGen,old,'g2',true]
 ]){
  const cache=new ConfirmedPhoneProjection();
  assert.ok(cache.display(old,old,'g1',true));
  assert.equal(cache.display(pub,priv,generation,authorized),undefined);
  assert.equal(cache.display(next,old,'g1',true),undefined,'old data was erased');
 }
});

test('POST-19: tablet updates and public readbacks are not a connection pause',()=>{
 const session={phase:'active'};
 const w=new GameplayWire({}, {code:'0011223344556677',session}, {tabletView:()=>({phase:'speculative'}),suspend(){}});
 const old=make('g1','old',2);
 try{
  w.current=old;
  assert.equal(w.synchronization,'ready');
  assert.equal(w.view.public.phase,'operations');
  w.busy=true;
  assert.equal(w.ready,false);
  assert.equal(w.synchronization,'updating');
  assert.equal(w.view.public.phase,'operations','do not render speculative motor during network wait');
  session.phase='suspended';
  assert.equal(w.synchronization,'paused');
  w.boundaryId='saving';
  assert.equal(w.synchronization,'updating');
  w.fault=true;
  assert.equal(w.synchronization,'paused','a failed checkpoint must not look like a harmless update');
 }finally{w.close();}
});
