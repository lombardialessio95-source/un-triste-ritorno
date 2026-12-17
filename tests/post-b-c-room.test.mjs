import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {config} from '../dist/game-firebase-config.mjs';
import {openingMessage,RoomOpeningError} from '../dist/network/room-opening.js';
import {ManagedSession} from '../dist/network/managed-session.js';

const key='campaignSessions/campaign', uid='host_user';
function bench({denyRoom=false,dropReply=false}={}){
 const data=Object.create(null);
 const calls=[];
 const read=path=>path.split('/').reduce((value,k)=>value?.[k],data)??null;
 const t={
  uid,
  async armDisconnect(){},connection(){},
  async readServer(path){calls.push('read '+path);return structuredClone(read(path));},
  async write(path,value){
   const room=path.startsWith('rooms/');
   calls.push('write '+path);
   if(room&&denyRoom)throw Object.assign(Error('rules refused'),{code:'PERMISSION_DENIED'});
   const [parent,child]=path.split('/');
   ((data[parent]??={})[child])=structuredClone(value);
   if(room&&dropReply)throw Error('Network response lost');
  },
  subscribe(){return ()=>{};}
 };
 const a={active:true,consolidated:{players:['A','B','C'],schema:4,generation:0},snapshot:{session:{counter:0}},
   ticket:{campaignId:'campaign',epoch:'initial_epoch'}, async assertCurrent(){},
   async close(){this.active=false;}
 };
 return {a,t,read,calls};
}

test('POST-B-C A01: a room write denial is reported without exposing SDK error details',async()=>{
 const {a,t,read,calls}=bench({denyRoom:true});
 await assert.rejects(ManagedSession.open(t,a),(error)=>{
  assert.ok(error instanceof RoomOpeningError);
  assert.equal(error.stage,'room');
  assert.equal(error.reason,'denied');
  assert.match(openingMessage(error),/non ha autorizzato.*campagna è salvata/i);
  assert.doesNotMatch(openingMessage(error),/rules refused|PERMISSION_DENIED/);
  return true;
 });
 assert.equal(a.active,false);
 const registered=read(key);
 assert.equal(registered.epoch,'initial_epoch');
 assert.equal(read('rooms/'+registered.room),null);
 assert.ok(calls.includes('read rooms/'+registered.room+'/ownerUid'));
});

test('POST-B-C A01: authorized room readback recovers a lost write response',async()=>{
 const {a,t,read}=bench({dropReply:true});
 const m=await ManagedSession.open(t,a);
 try{
  assert.equal(m.active,true);
  assert.equal(read('rooms/'+m.code+'/ownerUid'),uid);
  assert.equal(read(key).room,m.code);
 }finally{await m.close();}
});

test('POST-B-C A01: access configuration errors distinguished from network failures',()=>{
 const e=new RoomOpeningError('auth',{code:'auth/operation-not-allowed'});
 const n=new RoomOpeningError('auth',{code:'auth/network-request-failed'});
 assert.equal(e.reason,'configuration');
 assert.equal(n.reason,'timeout');
 assert.match(openingMessage(e),/non è configurato/);
 assert.match(openingMessage(n),/controlla Internet/);
});

test('POST-B-C A01: built application points to the pinned realtime database and Rules are configured',async()=>{
 assert.equal(config.enabled,true);
 assert.equal(config.projectId,'un-triste-ritorno-c18a8');
 assert.equal(config.authDomain,config.projectId+'.firebaseapp.com');
 assert.equal(new URL(config.databaseURL).hostname,config.projectId+'-default-rtdb.europe-west1.firebasedatabase.app');
 assert.ok(config.apiKey&&config.appId);
 const descriptor=JSON.parse(await readFile(new URL('../firebase.json',import.meta.url),'utf8'));
 assert.equal(descriptor.database.rules,'database.rules.json');
 const {rules}=JSON.parse(await readFile(new URL('../'+descriptor.database.rules,import.meta.url),'utf8'));
 for(const collection of ['campaignSessions','rooms','campaignInvites'])assert.ok(rules[collection]);
});
