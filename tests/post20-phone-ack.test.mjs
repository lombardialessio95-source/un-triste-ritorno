import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmGameAck} from '../dist/network/phone-game-ack.js';

test('lost before commit: repeats one current ACK and writes no duplicate effect', async()=>{
 let attempts=0,commits=0;
 const ok=await confirmGameAck('s',()=>true,async()=>{
  if(++attempts===1)throw Error('response lost');
  commits++;
 },async()=>null);
 assert.deepEqual({ok,attempts,commits},{ok:true,attempts:2,commits:1});
});
test('lost after commit: observed same stamp confirms without rewriting', async()=>{
 let attempts=0,commits=0;
 const ok=await confirmGameAck('s',()=>true,async()=>{
  attempts++;commits++;throw Error('response lost');
 },async()=>'s');
 assert.deepEqual({ok,attempts,commits},{ok:true,attempts:1,commits:1});
});
test('revocation while reading, including a matching observed ACK, never reopens gate',async()=>{
 for(const observed of ['s',null]){
  let allowed=true,attempts=0;
  const ok=await confirmGameAck('s',()=>allowed,async()=>{attempts++;throw Error('response lost');},async()=>{
   allowed=false;return observed;
  });
  assert.equal(ok,false);assert.equal(attempts,1);
 }
});
test('authoritative denial never reads or retries',async()=>{
 let attempts=0,reads=0;
 await assert.rejects(confirmGameAck('s',()=>true,async()=>{
  attempts++;throw Error('PERMISSION_DENIED');
 },async()=>{reads++;return null;}),/PERMISSION_DENIED/);
 assert.equal(attempts,1);assert.equal(reads,0);
});
test('stamp change during retry or logout after confirmation never reopens gate',async()=>{
 for(const retried of [false,true]){
  let stamp='s',attempts=0;
  const ok=await confirmGameAck('s',()=>stamp==='s',async()=>{
   if(++attempts===1&&retried)throw Error('response lost');
   stamp=retried?'next':null;
  },async()=>null);
  assert.equal(ok,false);assert.equal(attempts,retried?2:1);
 }
});
