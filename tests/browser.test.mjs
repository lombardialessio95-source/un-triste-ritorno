import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';
let browser, server, origin;
const root=resolve('dist');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript'};
before(async()=>{
  server=createServer(async(req,res)=>{
    try{
      const path=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
      if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
      const body=await readFile(path);
      res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'}).end(body);
    }catch{res.writeHead(404).end();}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close(); if(server) await new Promise(ok=>server.close(ok));});
for(const viewport of [{width:1280,height:800},{width:360,height:740}]){
  test('tablet and phone '+viewport.width+'x'+viewport.height,{timeout:30000},async()=>{
    const ctx=await browser.newContext({viewport});
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    try{
      const nav=await page.goto(origin+'/index.html'); assert.equal(nav.status(),200);
      await page.getByRole('link',{name:'Tablet',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#state').textContent.includes('counter'));
      const before=JSON.parse(await page.locator('#state').textContent());assert.equal(before.counter,0);
      await page.locator('#ping').click();
      const state=JSON.parse(await page.locator('#state').textContent());assert.equal(state.counter,1);assert.equal(state.epoch,before.epoch);
      await page.locator('#snapshot').click();
      const save=JSON.parse(await page.locator('#json').textContent());assert.equal(save.counter,1);assert.equal(save.epoch,state.epoch);assert.equal(save.schema,1);assert.equal(save.accepted.length,1);
      const checkLayout=async()=>{const v=await page.evaluate(()=>({bg:getComputedStyle(document.documentElement).backgroundColor,width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.equal(v.bg,'rgb(0, 0, 0)');assert.ok(v.width<=v.viewport);};
      await checkLayout();
      await page.getByRole('link',{name:'Menu'}).click();await page.getByRole('link',{name:'Telefono',exact:true}).click();
      await page.locator('#epoch').fill(state.epoch);await page.locator('#prepare').click();
      const cmd=JSON.parse(await page.locator('#output').textContent());assert.equal(cmd.kind,'PING');assert.equal(cmd.epoch,state.epoch);assert.ok(cmd.id);
      await page.locator('#epoch').fill('bad/path');await page.locator('#prepare').click();assert.equal(await page.locator('#output').textContent(),'Epoca non valida.');
      await checkLayout();assert.deepEqual(errors,[]);
    }finally{await ctx.close();}
  });
}
test('real browser SDK adapter: auth, isolation, reads, writes, listener, revocation and cleanup',{timeout:60000},async()=>{
  const ctx=await browser.newContext();
  const page=await ctx.newPage();
  try{
    await page.goto(origin+'/index.html');
    const result=await page.evaluate(async()=>{
      const {openEmulator}=await import('/network/firebase-sdk.mjs');
      const opened=[];
      const open=async()=>{const x=await openEmulator();opened.push(x);return x;};
      const mustFail=async fn=>{try{await fn();}catch(e){if(!/permission.denied|permission_denied/i.test(String(e)))throw e;return true;}throw Error('Unauthorized operation succeeded');};
      let unsubscribe;
      try{
        const tablet=await open(),p1=await open(),p2=await open(),stranger=await open();
        if(new Set(opened.map(x=>x.uid)).size!==4)throw Error('UIDs not distinct');
        const {createRoom,requestJoin,decide}=await import('/network/rooms.js');
        const code=await createRoom(tablet,'e1'),room='rooms/'+code;
        for(const p of [p1,p2]){await requestJoin(p,code,'Phone');await decide(tablet,code,p.uid,true);}
        await tablet.write(room+'/private/'+p1.uid,{notice:'one'});
        await tablet.write(room+'/private/'+p2.uid,{notice:'two'});
        if((await p1.read(room+'/public')).counter!==0)throw Error('Public read failed');
        if((await p1.read(room+'/private/'+p1.uid)).notice!=='one')throw Error('Private read failed');
        await mustFail(()=>p1.read(room+'/private/'+p2.uid));
        await mustFail(()=>stranger.read(room+'/public'));
        await mustFail(()=>p1.write(room+'/public/counter',9));
        await mustFail(()=>p1.read(room));
        const cmd=room+'/commands/'+p1.uid+'/c1';
        await p1.write(cmd,{id:'c1',epoch:'e1',kind:'PING'});
        if((await tablet.read(cmd)).kind!=='PING')throw Error('Command read failed');
        await mustFail(()=>p1.write(cmd,{id:'c1',epoch:'e1',kind:'PING'}));
        await mustFail(()=>p1.write(room+'/commands/'+p1.uid+'/c2',{id:'c2',epoch:'old',kind:'PING'}));
        const received=new Promise((ok,fail)=>{
          const timeout=setTimeout(()=>fail(Error('Listener timeout')),10000);
          unsubscribe=p1.subscribe(room+'/public',x=>{if(x?.counter===1){clearTimeout(timeout);ok(true);}},e=>{clearTimeout(timeout);fail(e);});
        });
        await tablet.write(room+'/public/counter',1);await received;unsubscribe();unsubscribe=undefined;
        await tablet.write(room+'/members/'+p1.uid,null);
        await mustFail(()=>p1.read(room+'/public'));
        await mustFail(()=>p1.write(room+'/commands/'+p1.uid+'/c3',{id:'c3',epoch:'e1',kind:'PING'}));
        return {identities:opened.length,verified:true};
      }finally{unsubscribe?.();await Promise.all(opened.map(x=>x.close()));}
    });
    assert.deepEqual(result,{identities:4,verified:true});
  }finally{await ctx.close();}
});

test('F0AT-L01 active public/private listeners at revocation, positive control and cleanup',{timeout:60000},async()=>{
  const ctx=await browser.newContext(),page=await ctx.newPage();
  try{
    await page.goto(origin+'/index.html');
    const evidence=await page.evaluate(async()=>{
      const {openEmulator}=await import('/network/firebase-sdk.mjs');
      const opened=[],subscriptions=[],events={},errors={};
      const open=async()=>{const x=await openEmulator();opened.push(x);return x;};
      const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
      const until=async(fn,label)=>{const end=Date.now()+10000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label+' '+JSON.stringify({events,errors}));await sleep(25);}};
      const listen=(client,path,label)=>{events[label]=[];errors[label]=[];subscriptions.push(client.subscribe(path,v=>events[label].push(v),e=>errors[label].push(String(e))));};
      const seen=(label,key,v)=>events[label].some(x=>x?.[key]===v);
      try{
        const tablet=await open(),revoked=await open(),allowed=await open();
        const {createRoom,requestJoin,decide}=await import('/network/rooms.js');
        const code=await createRoom(tablet,'e1'),room='rooms/'+code;
        await tablet.write(room+'/public/counter',101);
        for(const [client,notice] of [[revoked,'rev-initial'],[allowed,'ok-initial']]){
          await requestJoin(client,code,'Phone');await decide(tablet,code,client.uid,true);
          await tablet.write(room+'/private/'+client.uid,{notice});
        }
        listen(revoked,room+'/public','revPublic');listen(revoked,room+'/private/'+revoked.uid,'revPrivate');
        listen(allowed,room+'/public','okPublic');listen(allowed,room+'/private/'+allowed.uid,'okPrivate');
        await until(()=>seen('revPublic','counter',101)&&seen('okPublic','counter',101)&&seen('revPrivate','notice','rev-initial')&&seen('okPrivate','notice','ok-initial'),'initial');
        await tablet.write(room+'/public/counter',102);
        await tablet.write(room+'/private/'+revoked.uid+'/notice','rev-before');
        await tablet.write(room+'/private/'+allowed.uid+'/notice','ok-before');
        await until(()=>seen('revPublic','counter',102)&&seen('okPublic','counter',102)&&seen('revPrivate','notice','rev-before')&&seen('okPrivate','notice','ok-before'),'before revoke');
        if(Object.values(errors).some(x=>x.length))throw Error('Premature listener errors '+JSON.stringify(errors));
        // No unsubscribe or close before or during revocation.
        await tablet.write(room+'/members/'+revoked.uid,null);
        if(await tablet.read(room+'/members/'+revoked.uid)!==null)throw Error('Revocation not confirmed');
        for(const n of [201,202]){
          await tablet.write(room+'/public/counter',n);
          await tablet.write(room+'/private/'+revoked.uid+'/notice','rev-after-'+n);
          await tablet.write(room+'/private/'+allowed.uid+'/notice','ok-after-'+n);
          await until(()=>seen('okPublic','counter',n)&&seen('okPrivate','notice','ok-after-'+n),'positive control '+n);
        }
        await sleep(1200);
        const leaked=events.revPublic.some(x=>x?.counter>=201)||events.revPrivate.some(x=>x?.notice?.startsWith('rev-after-'));
        const snapshot={events,errors,leaked};
        console.log('F0AT-L01 evidence '+JSON.stringify(snapshot));
        if(leaked)throw Error('POST-REVOCATION DISCLOSURE '+JSON.stringify(snapshot));
        if(errors.okPublic.length||errors.okPrivate.length)throw Error('Authorized listener error '+JSON.stringify(snapshot));
        for(const label of ['revPublic','revPrivate'])if(errors[label].some(e=>!/permission.denied|permission_denied/i.test(e)))throw Error('Unexpected cancellation '+JSON.stringify(snapshot));
        // Cleanup only now, then prove no callbacks on the still-authorized former subscriptions.
        subscriptions.splice(0).forEach(off=>off());
        const counts=Object.fromEntries(Object.entries(events).map(([k,v])=>[k,v.length]));
        await tablet.write(room+'/public/counter',301);
        await tablet.write(room+'/private/'+allowed.uid+'/notice','ok-after-cleanup');
        await sleep(500);
        if(Object.entries(counts).some(([k,v])=>events[k].length!==v))throw Error('Callback after unsubscribe');
        return {snapshot,counts,cleanup:true};
      }finally{subscriptions.splice(0).forEach(off=>off());await Promise.all(opened.map(x=>x.close()));}
    });
    console.log('F0AT-L01 '+JSON.stringify(evidence));
    assert.equal(evidence.snapshot.leaked,false);assert.equal(evidence.cleanup,true);
  }finally{await ctx.close();}
});

test('F0-B browser tablet and phone: admission, same-tab repeat, rejection, revocation',{timeout:90000},async()=>{
  const contexts=await Promise.all([browser.newContext({viewport:{width:1280,height:800}}),browser.newContext({viewport:{width:360,height:740}}),browser.newContext({viewport:{width:360,height:740}})]);
  const [tablet,p1,p2]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];
  for(const p of [tablet,p1,p2])p.on('pageerror',e=>errors.push(e.message));
  try{
    await tablet.goto(origin+'/tablet.html');await tablet.locator('#create-room').click();
    await tablet.waitForFunction(()=>/^[0-9A-F]{16}$/.test(document.querySelector('#room-code').textContent));
    const code=await tablet.locator('#room-code').textContent();
    async function join(page){await page.goto(origin+'/phone.html');await page.locator('#join-code').fill(code);await page.locator('#player-name').fill('Alex');await page.locator('#join-room').click();}
    await join(p1);await p1.waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');
    assert.equal(await p1.locator('#room-public').textContent(),'');assert.equal(await p1.locator('#room-private').textContent(),'');
    await tablet.getByRole('button',{name:'Accetta',exact:true}).click();
    await p1.waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato'&&document.querySelector('#room-public').textContent.includes('counter'));
    const playerId=await p1.locator('#player-id').textContent();assert.match(playerId,/^[0-9a-f-]{36}$/);
    // New load in the same browser tab reuses the technical session UID and the existing request.
    await join(p1);await p1.waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');
    assert.equal(await p1.locator('#player-id').textContent(),playerId);
    assert.equal(await tablet.locator('#player-count').textContent(),'1');
    await join(p2);await p2.waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');
    await tablet.getByRole('button',{name:'Rifiuta',exact:true}).click();
    await p2.waitForFunction(()=>document.querySelector('#join-status').textContent==='Richiesta rifiutata');
    assert.equal(await p2.locator('#room-public').textContent(),'');assert.equal(await p2.locator('#player-id').textContent(),'');
    await tablet.getByRole('button',{name:'Revoca',exact:true}).click();
    await p1.waitForFunction(()=>document.querySelector('#join-status').textContent==='Accesso revocato'&&document.querySelector('#room-public').textContent==='');
    assert.equal(await p1.locator('#room-private').textContent(),'');assert.equal(await p1.locator('#player-id').textContent(),'');
    await tablet.waitForFunction(()=>document.querySelector('#player-count').textContent==='0');
    for(const p of [tablet,p1,p2])assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor),'rgb(0, 0, 0)');
    assert.deepEqual(errors,[]);
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});
for(const size of [3,12])test('F0-B '+size+' concurrent anonymous SDK phone clients, duplicate requests and collision handling',{timeout:120000},async()=>{
  const ctx=await browser.newContext(),page=await ctx.newPage();
  try{
    await page.goto(origin+'/index.html');
    const result=await page.evaluate(async size=>{
      const {openEmulator}=await import('/network/firebase-sdk.mjs');
      const {createRoom,roomCode,requestJoin,decide,revoke}=await import('/network/rooms.js');
      const opened=[];
      const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
      const fail=async fn=>{try{await fn();}catch(e){if(!/permission.denied|permission_denied/i.test(String(e)))throw e;return;}throw Error('Unexpected authorization');};
      const check=(v,msg)=>{if(!v)throw Error(msg);};
      try{
        const [tablet,rival]=await Promise.all([open(),open()]),collision=roomCode();
        const codes=await Promise.all([tablet,rival].map(t=>{let first=true;return createRoom(t,'e1',()=>{if(first){first=false;return collision;}return roomCode();});}));
        check(new Set(codes).size===2&&codes.includes(collision),'collision resolution');
        const code=codes[0],root='rooms/'+code,other='rooms/'+codes[1];
        check(await tablet.read(root+'/ownerUid')===tablet.uid,'tablet ownership');check(await rival.read(other+'/ownerUid')===rival.uid,'rival ownership');
        await fail(()=>rival.write(root,{ownerUid:rival.uid,public:{epoch:'e1',counter:0}}));
        await fail(()=>rival.read(root+'/requests'));await fail(()=>tablet.read(other+'/requests'));
        const phones=await Promise.all(Array.from({length:size},()=>open()));
        check(new Set(phones.map(p=>p.uid)).size===size,'distinct UID');
        await Promise.all(phones.map(p=>Promise.all([requestJoin(p,code,'Alex'),requestJoin(p,code,'Alex')])));
        const requests=await tablet.read(root+'/requests');check(Object.keys(requests).length===size,'request deduplication');
        await Promise.all(phones.map(async p=>{await fail(()=>p.read(root+'/public'));await fail(()=>p.read(root+'/private/'+p.uid));await fail(()=>p.write(root+'/members/'+p.uid,true));}));
        await fail(()=>phones[0].write(root+'/requests/'+phones[1].uid,{name:'Spoof'}));
        const first=await decide(tablet,code,phones[0].uid,true);
        // Force one player-ID collision; the service retries without changing the existing mapping.
        let firstId=true;const second=await decide(tablet,code,phones[1].uid,true,()=>{if(firstId){firstId=false;return first.playerId;}return crypto.randomUUID();});
        const rest=await Promise.all(phones.slice(2).map(p=>decide(tablet,code,p.uid,true)));
        const ids=[first,second,...rest].map(d=>d.playerId);check(new Set(ids).size===size,'unique player IDs');
        check(ids.every((id,i)=>id!==phones[i].uid&&id!=='Alex'),'separate identity');
        const duplicate=await Promise.all([decide(tablet,code,phones[0].uid,true),requestJoin(phones[0],code,'Alex')]);
        check(duplicate[0].playerId===ids[0],'stable repeated decision');
        await Promise.all(phones.map(async(p,i)=>{check((await p.read(root+'/public')).counter===0,'public access');check((await p.read(root+'/admissions/'+p.uid)).playerId===ids[i],'own ID');await tablet.write(root+'/private/'+p.uid,{notice:'private-'+i});check((await p.read(root+'/private/'+p.uid)).notice==='private-'+i,'private read');await fail(()=>p.read(root+'/private/'+phones[(i+1)%size].uid));await fail(()=>p.read(root+'/admissions/'+phones[(i+1)%size].uid));await fail(()=>p.write(root+'/public/counter',9));}));
        await requestJoin(phones[0],codes[1],'Alex');await decide(rival,codes[1],phones[0].uid,true);
        await revoke(tablet,code,phones[0].uid);await fail(()=>phones[0].read(root+'/public'));await fail(()=>phones[0].read(root+'/private/'+phones[0].uid));
        check((await phones[0].read(other+'/public')).counter===0,'other room still authorized');
        check((await phones[1].read(root+'/public')).counter===0,'remaining member authorized');
        check(Object.keys(await tablet.read(root+'/players')).length===size,'retained stable IDs');
        check(Object.keys(await tablet.read(root+'/members')).length===size-1,'one revocation');
        return {phones:size,distinctIds:new Set(ids).size,requests:Object.keys(requests).length,collisionResolved:true,revoked:1,authorized:size-1};
      }finally{await Promise.all(opened.map(t=>t.close()));}
    },size);
    console.log('F0-B clients '+JSON.stringify(result));assert.deepEqual(result,{phones:size,distinctIds:size,requests:size,collisionResolved:true,revoked:1,authorized:size-1});
  }finally{await ctx.close();}
});

test('F0BT-L01 genuinely concurrent decisions on pending UID, concurrent ID collisions and revoked retry',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{
  await page.goto(origin+'/index.html');
  const evidence=await page.evaluate(async()=>{
   const {openEmulator}=await import('/network/firebase-sdk.mjs');
   const {createRoom,requestJoin,decide,revoke}=await import('/network/rooms.js');
   const opened=[],out=[];
   const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
   const check=(v,m)=>{if(!v)throw Error(m);};
   function raceTransport(t,path){
     let count=0,release;const barrier=new Promise(ok=>release=ok);
     let inFlight=0,peak=0,writes=0,initial=[];
     const write=async(fn)=>{writes++;inFlight++;peak=Math.max(peak,inFlight);try{return await fn();}finally{inFlight--;}};
     return {t:{...t,read:async p=>{const v=await t.read(p);if(p.startsWith(path)&&count<2){count++;initial.push(v);if(count===2)release();await barrier;}return v;},write:(p,v)=>write(()=>t.write(p,v)),update:(p,v)=>write(()=>t.update(p,v))},stats:()=>({count,initial,peak,writes})};
   }
   try{
     const tablet=await open();
     for(const [name,choices] of [['AA',[true,true]],['AR',[true,false]],['RR',[false,false]]]){
       const phone=await open(),code=await createRoom(tablet,'e1'),root='rooms/'+code;
       await requestJoin(phone,code,'Alex');
       const race=raceTransport(tablet,root+'/admissions/');
       const rs=await Promise.allSettled(choices.map(a=>decide(race.t,code,phone.uid,a)));
       const stats=race.stats();check(stats.count===2&&stats.initial.every(v=>v===null)&&stats.peak===2,'not concurrent '+JSON.stringify(stats));
       const d=await tablet.read(root+'/admissions/'+phone.uid),m=await tablet.read(root+'/members/'+phone.uid),p=await tablet.read(root+'/players');
       check(d&&['accepted','rejected'].includes(d.status),'missing decision');
       if(d.status==='accepted'){check(m===true&&Object.keys(p).length===1&&p[d.playerId]===phone.uid,'inconsistent accepted');}
       else check(m===null&&p===null&&!('playerId' in d),'inconsistent rejected');
       if(name==='AA')check(d.status==='accepted'&&rs.every(r=>r.status==='fulfilled'&&r.value.playerId===d.playerId),'AA mismatch');
       if(name==='RR')check(d.status==='rejected'&&rs.every(r=>r.status==='fulfilled'&&r.value.status==='rejected'),'RR mismatch');
       if(name==='AR')check(rs.filter(r=>r.status==='fulfilled').length===1&&rs.find(r=>r.status==='fulfilled').value.status===d.status,'AR mismatch');
       if(d.status==='accepted'){
        await revoke(tablet,code,phone.uid);const retry=await decide(tablet,code,phone.uid,true);
        check(retry.playerId===d.playerId&&await tablet.read(root+'/members/'+phone.uid)===null,'reactivated');
        check(JSON.stringify(await tablet.read(root+'/players'))===JSON.stringify(p),'registry changed');
       }
       out.push({scenario:name,decision:d.status,peak:stats.peak,pendingReads:stats.count,outcomes:rs.map(r=>r.status),revokedRetry:d.status==='accepted'});
     }
     const code=await createRoom(tablet,'e1'),root='rooms/'+code,[a,b]=await Promise.all([open(),open()]);
     await Promise.all([requestJoin(a,code,'Alex'),requestJoin(b,code,'Alex')]);
     const shared=crypto.randomUUID(),race=raceTransport(tablet,root+'/admissions/');
     const choices=[a,b].map(p=>{let first=true;return decide(race.t,code,p.uid,true,()=>{if(first){first=false;return shared;}return crypto.randomUUID();});});
     const result=await Promise.all(choices),stats=race.stats(),players=await tablet.read(root+'/players'),members=await tablet.read(root+'/members');
     check(stats.peak===2&&stats.initial.every(x=>x===null)&&stats.writes===3,'collision was not concurrent '+JSON.stringify(stats));
     check(new Set(result.map(d=>d.playerId)).size===2&&result.some(d=>d.playerId===shared),'collision ID failure');
     check(Object.keys(players).length===2&&Object.keys(members).length===2,'partial collision effects');
     for(const [i,p] of [a,b].entries())check(players[result[i].playerId]===p.uid&&members[p.uid]===true&&(await tablet.read(root+'/admissions/'+p.uid)).playerId===result[i].playerId,'bad mapping');
     out.push({scenario:'ID collision',peak:stats.peak,writes:stats.writes,players:Object.keys(players).length});
     return out;
   }finally{await Promise.all(opened.map(t=>t.close()));}
  });
  console.log('F0BT-L01 '+JSON.stringify(evidence));assert.equal(evidence.length,4);
 }finally{await ctx.close();}
});

// Controlled transport, intentionally not a Firebase network test. The browser executes the actual built UI.
const delayedModule=`
 const h=globalThis.harness;
 h.loaded=true;
 async function step(op,path='',value){
   h.calls.push({op,path,value});
   if(h.hold===op){h.hold=null;await new Promise((ok,fail)=>{h.release=kind=>kind==='deny'?fail(Error('permission_denied')):ok();});}
 }
 export async function openEmulator(role,active){
   await step('open',role);
   return {
     uid:'mock-uid',
     read:async p=>{await step('read',p);return null;},
     write:async(p,v)=>step('write',p,v),
     update:async(p,v)=>step('update',p,v),
     subscribe:(p,next,error)=>{
       h.calls.push({op:'subscribe',path:p});const s={path:p,next,error,active:true};h.subs.push(s);
       const key=p.split('/').pop();
       const v=key==='requests'?{'mock-phone':{name:'Alex'}}:key==='admissions'?(h.admitted?{'mock-phone':{status:'accepted',playerId:'12345678-1234-1234-1234-123456789abc'}}:null):key==='members'?(h.admitted?{'mock-phone':true}:null):null;
       queueMicrotask(()=>{if(s.active)next(v);});
       return ()=>{h.calls.push({op:'unsubscribe',path:p});s.active=false;};
     },
     close:async()=>{h.calls.push({op:'close'});if(h.closeError)throw Error('controlled cleanup failure');}
   };
 }
`;
async function mockPage(role,{hold=null,admitted=false,delayImport=false,closeError=false}={}){
 const ctx=await browser.newContext(),page=await ctx.newPage();
 let releaseImport,importSeen;
 const imported=new Promise(ok=>importSeen=ok);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({hold,admitted,closeError})=>{globalThis.harness={calls:[],subs:[],hold,admitted,closeError};},{hold,admitted,closeError});
 await page.route('**/network/firebase-sdk.mjs',async route=>{
   if(delayImport){await new Promise(ok=>{releaseImport=ok;importSeen();});}
   await route.fulfill({contentType:'text/javascript',body:delayedModule});
 });
 await page.goto(origin+'/'+role+'.html');
 if(role==='phone'){await page.locator('#join-code').fill('0123456789ABCDEF');await page.locator('#player-name').fill('Alex');}
 return {ctx,page,errors,imported,releaseImport:()=>releaseImport?.()};
}
async function startMock(p,role){await p.locator(role==='tablet'?'#create-room':'#join-room').click();}
async function freezeMock(p){await p.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));});}
async function frozenSnapshot(p){return p.evaluate(()=>({body:document.body.innerText,buttons:[...document.querySelectorAll('button')].map(b=>b.disabled)}));}
async function finishMock(p,kind='ok'){
 await p.evaluate(kind=>{globalThis.harness.release(kind);},kind);
 await p.waitForFunction(()=>globalThis.harness.calls.filter(x=>x.op==='close').length===1);
 await p.waitForTimeout(100);
}
async function assertFrozen(p,snapshot,errors){
 assert.deepEqual(await frozenSnapshot(p),snapshot);
 await p.evaluate(()=>{for(const s of globalThis.harness.subs){s.next({counter:999,notice:'STALE'});s.error(Error('permission_denied'));}window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});
 assert.deepEqual(await frozenSnapshot(p),snapshot);
 assert.deepEqual(errors,[]);
}
test('F0BT-E02 delayed import and late transport on tablet and phone, idempotent close',{timeout:60000},async()=>{
 const evidence=[];
 for(const role of ['tablet','phone']){
   const m=await mockPage(role,{delayImport:true});
   try{
    await startMock(m.page,role);await m.imported;await freezeMock(m.page);const snap=await frozenSnapshot(m.page);m.releaseImport();
    await m.page.waitForFunction(()=>globalThis.harness.loaded);await m.page.waitForTimeout(100);
    assert.deepEqual(await m.page.evaluate(()=>globalThis.harness.calls),[]);await assertFrozen(m.page,snap,m.errors);
    evidence.push({role,stage:'import',operations:0});
   }finally{await m.ctx.close();}
   const n=await mockPage(role,{hold:'open',closeError:role==='phone'});
   try{
    await startMock(n.page,role);await n.page.waitForFunction(()=>typeof globalThis.harness.release==='function');
    await freezeMock(n.page);const snap=await frozenSnapshot(n.page);await finishMock(n.page);
    const calls=await n.page.evaluate(()=>globalThis.harness.calls.map(c=>c.op));assert.deepEqual(calls,['open','close']);
    await assertFrozen(n.page,snap,n.errors);evidence.push({role,stage:'open',calls});
   }finally{await n.ctx.close();}
 }
 console.log('F0BT-E02 open '+JSON.stringify(evidence));
});
test('F0BT-E02 pagehide during create/request already sent, confirmed or denied without retries',{timeout:60000},async()=>{
 const evidence=[];
 for(const role of ['tablet','phone'])for(const kind of ['ok','deny']){
  const m=await mockPage(role,{hold:'write'});
  try{
   await startMock(m.page,role);await m.page.waitForFunction(()=>typeof globalThis.harness.release==='function');
   await freezeMock(m.page);const snap=await frozenSnapshot(m.page);await finishMock(m.page,kind);
   const calls=await m.page.evaluate(()=>globalThis.harness.calls.map(c=>c.op));assert.deepEqual(calls,['open','write','close']);
   await assertFrozen(m.page,snap,m.errors);evidence.push({role,outcome:kind,calls});
  }finally{await m.ctx.close();}
 }
 console.log('F0BT-E02 pending '+JSON.stringify(evidence));
});
test('F0BT-E02 close during accept/reject/revoke, no subsequent operations or stale callbacks',{timeout:90000},async()=>{
 const evidence=[];
 for(const [action,hold,kind] of [['Accetta','read','ok'],['Rifiuta','read','ok'],['Accetta','update','deny'],['Rifiuta','write','deny'],['Revoca','write','ok']]){
  const m=await mockPage('tablet',{admitted:action==='Revoca'});
  try{
   await startMock(m.page,'tablet');const button=m.page.getByRole('button',{name:action,exact:true});await button.waitFor();
   await m.page.evaluate(hold=>{globalThis.harness.hold=hold;},hold);await button.click();
   await m.page.waitForFunction(()=>typeof globalThis.harness.release==='function');
   const before=await m.page.evaluate(()=>globalThis.harness.calls.filter(x=>['read','write','update'].includes(x.op)).length);
   await freezeMock(m.page);const snap=await frozenSnapshot(m.page);await finishMock(m.page,kind);
   const info=await m.page.evaluate(()=>({ops:globalThis.harness.calls.filter(x=>['read','write','update'].includes(x.op)).length,subscriptions:globalThis.harness.subs.length,active:globalThis.harness.subs.filter(x=>x.active).length,unsub:globalThis.harness.calls.filter(x=>x.op==='unsubscribe').length,close:globalThis.harness.calls.filter(x=>x.op==='close').length}));
   assert.deepEqual(info,{ops:before,subscriptions:4,active:0,unsub:4,close:1});await assertFrozen(m.page,snap,m.errors);
   evidence.push({action,hold,outcome:kind,...info});
  }finally{await m.ctx.close();}
 }
 console.log('F0BT-E02 roster '+JSON.stringify(evidence));
});
test('F0BT-E02 actual navigation back/forward and persisted pageshow fail closed',{timeout:60000},async()=>{
 const m=await mockPage('tablet');
 try{
  await m.page.addInitScript(()=>{window.addEventListener('pageshow',e=>sessionStorage.setItem('test-pageshow',String(e.persisted)));});
  await startMock(m.page,'tablet');await m.page.waitForFunction(()=>document.querySelector('#room-code').textContent.length===16);
  await m.page.getByRole('link',{name:'Menu'}).click();await m.page.waitForURL('**/index.html');
  await m.page.goBack();await m.page.waitForURL('**/tablet.html');
  const back=await m.page.evaluate(()=>({code:document.querySelector('#room-code').textContent,opens:globalThis.harness.calls.filter(c=>c.op==='open').length,disabled:document.querySelector('#create-room').disabled,persisted:sessionStorage.getItem('test-pageshow')}));
  assert.equal(back.code,'');assert.ok(back.opens===0||(back.opens===1&&back.disabled));
  await m.page.goForward();await m.page.waitForURL('**/index.html');await m.page.goBack();await m.page.waitForURL('**/tablet.html');
  const code=await m.page.locator('#room-code').textContent();assert.equal(code,'');
  await freezeMock(m.page);const snap=await frozenSnapshot(m.page);await assertFrozen(m.page,snap,m.errors);
  console.log('F0BT-E02 navigation '+JSON.stringify(back));
 }finally{await m.ctx.close();}
});
test('F0BT-L03 real UI distinctive public/private data, revocation, positive control, listener cleanup',{timeout:90000},async()=>{
 const contexts=await Promise.all([browser.newContext(),browser.newContext(),browser.newContext()]);
 const [tablet,p1,p2]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];
 const wrapper=`
 import {openEmulator as real} from '/network/firebase-sdk.mjs?real';
 export async function openEmulator(...args){
   const raw=await real(...args);globalThis.audit={raw,subs:[],closes:0};
   return {...raw,subscribe:(path,next,error)=>{
     const s={path,active:true,events:[],errors:[],stops:0};globalThis.audit.subs.push(s);
     const stop=raw.subscribe(path,v=>{s.events.push(v);next(v);},e=>{s.errors.push(String(e));error(e);});
     return ()=>{s.active=false;s.stops++;stop();};
   },close:async()=>{globalThis.audit.closes++;await raw.close();}};
 }
 `;
 try{
  for(const p of [tablet,p1,p2]){p.on('pageerror',e=>errors.push(e.message));await p.route('**/network/firebase-sdk.mjs',route=>route.fulfill({contentType:'text/javascript',body:wrapper}));}
  await tablet.goto(origin+'/tablet.html');await tablet.locator('#create-room').click();await tablet.waitForFunction(()=>document.querySelector('#room-code').textContent.length===16);
  const code=await tablet.locator('#room-code').textContent();
  for(const [p,name] of [[p1,'Revoked'],[p2,'Allowed']]){
   await p.goto(origin+'/phone.html');await p.locator('#join-code').fill(code);await p.locator('#player-name').fill(name);await p.locator('#join-room').click();
   await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');
   await tablet.getByRole('button',{name:'Accetta',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');
  }
  const uids=await Promise.all([p1,p2].map(p=>p.evaluate(()=>globalThis.audit.raw.uid)));
  const write=async(n)=>tablet.evaluate(async({code,uids,n})=>{
   const t=globalThis.audit.raw,root='rooms/'+code;await t.write(root+'/public/counter',n);
   await t.write(root+'/private/'+uids[0],{notice:'rev-'+n});await t.write(root+'/private/'+uids[1],{notice:'ok-'+n});
  },{code,uids,n});
  await write(701);
  for(const [p,notice] of [[p1,'rev-701'],[p2,'ok-701']]){
   await p.waitForFunction(notice=>document.querySelector('#room-public').textContent.includes('701')&&document.querySelector('#room-private').textContent.includes(notice)&&document.querySelector('#player-id').textContent.length===36,notice);
  }
  await tablet.locator('#roster li').filter({hasText:'Revoked'}).getByRole('button',{name:'Revoca'}).click();
  await p1.waitForFunction(()=>document.querySelector('#join-status').textContent==='Accesso revocato'&&['#room-public','#room-private','#player-id'].every(s=>document.querySelector(s).textContent===''));
  await write(702);
  await p2.waitForFunction(()=>document.querySelector('#room-public').textContent.includes('702')&&document.querySelector('#room-private').textContent.includes('ok-702'));
  await p1.waitForTimeout(1000);
  const audit=await p1.evaluate(()=>globalThis.audit.subs.filter(s=>s.path.includes('/public')||s.path.includes('/private/')).map(s=>({active:s.active,events:s.events,errors:s.errors,stops:s.stops})));
  assert.equal(audit.length,2);assert.ok(audit.every(s=>!s.active&&s.stops===1));assert.ok(audit.every(s=>!s.events.some(v=>v?.counter===702||v?.notice==='rev-702')));
  assert.ok(audit.flatMap(s=>s.errors).every(e=>/permission.denied|permission_denied/i.test(e)));
  for(const selector of ['#room-public','#room-private','#player-id'])assert.equal(await p1.locator(selector).textContent(),'');
  await freezeMock(p1);await freezeMock(p2);
  for(const p of [p1,p2]){await p.waitForFunction(()=>globalThis.audit.closes===1);assert.ok(await p.evaluate(()=>globalThis.audit.subs.every(s=>!s.active&&s.stops===1)));}
  assert.deepEqual(errors,[]);console.log('F0BT-L03 '+JSON.stringify({revoked:audit,authorizedReceived:true,cleanup:true}));
 }finally{await Promise.all(contexts.map(c=>c.close()));}
});
test('F0BT-L03 controlled listener error clears both projections and identity, rejects stale callbacks',{timeout:30000},async()=>{
 const m=await mockPage('phone');
 try{
  await startMock(m.page,'phone');await m.page.waitForFunction(()=>globalThis.harness.subs.length===2);
  await m.page.evaluate(()=>{const h=globalThis.harness;h.subs.find(s=>s.path.includes('/admissions/')).next({status:'accepted',playerId:'12345678-1234-1234-1234-123456789abc'});h.subs.find(s=>s.path.includes('/members/')).next(true);});
  await m.page.waitForFunction(()=>globalThis.harness.subs.length===4);
  await m.page.evaluate(()=>{const h=globalThis.harness;h.subs.find(s=>s.path.endsWith('/public')).next({counter:701});h.subs.find(s=>s.path.includes('/private/')).next({notice:'private-701'});});
  assert.match(await m.page.locator('#room-public').textContent(),/701/);assert.match(await m.page.locator('#room-private').textContent(),/private-701/);
  await m.page.evaluate(()=>{const h=globalThis.harness;h.subs.find(s=>s.path.endsWith('/public')).error(Error('permission_denied'));for(const s of h.subs.filter(s=>!s.active))s.next({notice:'STALE',counter:999});h.subs.find(s=>s.path.includes('/members/')).next(true);});
  for(const sel of ['#room-public','#room-private','#player-id'])assert.equal(await m.page.locator(sel).textContent(),'');
  assert.match(await m.page.locator('#join-status').textContent(),/permission_denied/);
  assert.equal(await m.page.evaluate(()=>globalThis.harness.subs.length),4);assert.equal(await m.page.evaluate(()=>globalThis.harness.subs.filter(s=>s.active).length),2);
  await m.page.evaluate(()=>globalThis.harness.subs.find(s=>s.path.includes('/members/')).next(null));
  assert.equal(await m.page.locator('#join-status').textContent(),'Accesso revocato');
  await freezeMock(m.page);await m.page.waitForFunction(()=>globalThis.harness.calls.filter(c=>c.op==='close').length===1);
  assert.ok(await m.page.evaluate(()=>globalThis.harness.subs.every(s=>!s.active)));assert.deepEqual(m.errors,[]);
 }finally{await m.ctx.close();}
});

for(const size of [3,12])test('F0-C '+size+' real SDK clients concurrent PING, durable terminal receipts and exact final state',{timeout:120000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{
  await page.goto(origin+'/index.html');
  const result=await page.evaluate(async size=>{
   const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createRoom,requestJoin,decide}=await import('/network/rooms.js');
   const {RoomSequencer}=await import('/network/sequencer.js'),{sendPing}=await import('/network/receipts.js');
   const opened=[];const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
   const check=(v,m)=>{if(!v)throw Error(m);};
   const until=async(fn,label)=>{const end=Date.now()+90000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label);await new Promise(ok=>setTimeout(ok,25));}};
   let s;
   try{
    const tablet=await open(),code=await createRoom(tablet,'e1'),root='rooms/'+code;
    const phones=await Promise.all(Array.from({length:size},()=>open()));
    await Promise.all(phones.map(p=>requestJoin(p,code,'Alex')));await Promise.all(phones.map(p=>decide(tablet,code,p.uid,true)));
    check((await tablet.readServer(root+'/public')).counter===0,'server-only initial read');
    s=new RoomSequencer(tablet,code,'e1');s.start();
    const commands=phones.flatMap(p=>['same','second'].map(id=>({p,c:{id,epoch:'e1',kind:'PING'}})));
    const sends=await Promise.all(commands.map(({p,c})=>sendPing(p,code,c)));
    check(sends.every(x=>x==='queued'),'first sends '+JSON.stringify(sends));
    await until(()=>s.snapshot.counter===size*2||s.phase==='uncertain','resolution');
    check(s.phase!=='uncertain','sequencer blocked '+JSON.stringify(s.stats));await s.idle();
    const receipt=await tablet.readServer(root+'/receipts'),remote=await tablet.readServer(root+'/public'),privateData=await tablet.readServer(root+'/private/'+phones[0].uid);
    check(remote.counter===size*2&&s.snapshot.counter===size*2,'counter');
    check(s.snapshot.accepted.length===size*2&&new Set(s.snapshot.accepted).size===size*2,'registry');
    for(const {p,c} of commands){const r=receipt[p.uid][c.id];check(r.status==='accepted'&&r.id===c.id&&r.epoch===c.epoch,'receipt');check((await p.readServer(root+'/receipts/'+p.uid+'/'+c.id)).counter===r.counter,'personal receipt');}
    check(Object.values(receipt).flatMap(Object.values).length===size*2,'receipt count');
    const before=JSON.stringify(s.snapshot);
    const retry=await Promise.all(commands.map(({p,c})=>sendPing(p,code,c)));check(retry.every(x=>x==='repeat'),'retry '+JSON.stringify(retry));
    s.ingest(await tablet.readServer(root+'/commands'));await s.idle();
    check(JSON.stringify(s.snapshot)===before&&(await tablet.readServer(root+'/public')).counter===size*2,'replay');
    check(privateData.notice.startsWith('PING accettato:'),'private projection');
    return {clients:size,commands:size*2,accepted:s.snapshot.counter,receipts:Object.values(receipt).flatMap(Object.values).length,registry:s.snapshot.accepted.length,repeats:retry.length};
   }finally{s?.close();await Promise.all(opened.map(t=>t.close()));}
  },size);
  console.log('F0-C concurrent '+JSON.stringify(result));assert.deepEqual(result,{clients:size,commands:size*2,accepted:size*2,receipts:size*2,registry:size*2,repeats:size*2});
 }finally{await ctx.close();}
});
test('F0-C actual UI PING and receipt, public/private sync and close',{timeout:60000},async()=>{
 const contexts=await Promise.all([browser.newContext(),browser.newContext()]);const [tablet,phone]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];
 try{
  for(const p of [tablet,phone])p.on('pageerror',e=>errors.push(e.message));
  await tablet.goto(origin+'/tablet.html');await tablet.locator('#create-room').click();await tablet.waitForFunction(()=>document.querySelector('#room-code').textContent.length===16);
  const code=await tablet.locator('#room-code').textContent();
  await phone.goto(origin+'/phone.html');await phone.locator('#join-code').fill(code);await phone.locator('#player-name').fill('Alex');await phone.locator('#join-room').click();
  await phone.waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');
  assert.equal(await phone.locator('#send-ping').isDisabled(),true);
  await tablet.getByRole('button',{name:'Accetta',exact:true}).click();
  await phone.waitForFunction(()=>!document.querySelector('#send-ping').disabled);
  await phone.locator('#send-ping').click();
  await phone.waitForFunction(()=>document.querySelector('#receipt-status').textContent.startsWith('Accettato')&&JSON.parse(document.querySelector('#room-public').textContent).counter===1&&document.querySelector('#room-private').textContent.includes('PING accettato'));
  await tablet.waitForFunction(()=>JSON.parse(document.querySelector('#sync-state').textContent).counter===1);
  assert.equal(JSON.parse(await tablet.locator('#state').textContent()).counter,0);
  await phone.locator('#send-ping').click();await phone.waitForFunction(()=>document.querySelector('#receipt-status').textContent.startsWith('Accettato')&&JSON.parse(document.querySelector('#room-public').textContent).counter===2);
  await tablet.waitForFunction(()=>JSON.parse(document.querySelector('#sync-state').textContent).counter===2);
  await tablet.getByRole('button',{name:'Revoca',exact:true}).click();
  await phone.waitForFunction(()=>document.querySelector('#join-status').textContent==='Accesso revocato'&&document.querySelector('#send-ping').disabled&&document.querySelector('#receipt-status').textContent==='');
  await freezeMock(phone);await freezeMock(tablet);assert.deepEqual(errors,[]);
 }finally{await Promise.all(contexts.map(c=>c.close()));}
});
test('F0-C emulator publication lost response and revocation immediately before commit',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{
  await page.goto(origin+'/index.html');
  const result=await page.evaluate(async()=>{
   const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createRoom,requestJoin,decide,revoke}=await import('/network/rooms.js'),{RoomSequencer}=await import('/network/sequencer.js'),{sendPing}=await import('/network/receipts.js');
   const opened=[];const open=async()=>{const t=await openEmulator();opened.push(t);return t;};const check=(v,m)=>{if(!v)throw Error(m);};
   let s;
   try{
    const tablet=await open(),a=await open(),b=await open(),code=await createRoom(tablet,'e1'),root='rooms/'+code;
    for(const p of [a,b]){await requestJoin(p,code,'Alex');await decide(tablet,code,p.uid,true);}
    const one={id:'one',epoch:'e1',kind:'PING'},two={id:'two',epoch:'e1',kind:'PING'};
    await sendPing(a,code,one);await sendPing(b,code,two);
    let loss=true,offline=false,revokeOnce=true,updates=0;
    const guarded={...tablet,readServer:async p=>{if(offline)throw Error('controlled server offline');return tablet.readServer(p);},update:async(p,patch)=>{
     updates++;
     const key=Object.keys(patch).find(k=>k.startsWith('receipts/'));
     if(key.includes('/'+b.uid+'/')&&patch[key].status==='accepted'&&revokeOnce){revokeOnce=false;await revoke(tablet,code,b.uid);}
     await tablet.update(p,patch);
     if(key.includes('/'+a.uid+'/')&&loss){loss=false;offline=true;throw Error('controlled response lost after server ack');}
    }};
    s=new RoomSequencer(guarded,code,'e1'); // force a as first batch; b queued before a completes
    s.ingest({[a.uid]:{one}});s.ingest({[b.uid]:{two}});await s.idle();
    check(s.phase==='uncertain'&&s.snapshot.counter===0&&s.stats.queued===2,'uncertain block');
    check((await tablet.readServer(root+'/public')).counter===1,'server committed');
    offline=false;await s.retry();check(s.snapshot.counter===1&&s.phase==='ready','reconciled');
    const r=await tablet.readServer(root+'/receipts'),remote=await tablet.readServer(root+'/public');
    check(r[a.uid].one.status==='accepted'&&r[b.uid].two.reason==='revoked'&&remote.counter===1,'terminal state');
    check(s.snapshot.accepted.length===1&&s.stats.resolved===2&&updates===3,'no duplicate');
    return {counter:remote.counter,updates,accepted:s.snapshot.accepted.length,rejected:r[b.uid].two.reason};
   }finally{s?.close();await Promise.all(opened.map(t=>t.close()));}
  });
  console.log('F0-C uncertain '+JSON.stringify(result));assert.deepEqual(result,{counter:1,updates:3,accepted:1,rejected:'revoked'});
 }finally{await ctx.close();}
});

test('F0CT-E03 full REST deadline covers token, fetch and body, abort and late results',{timeout:30000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {readServerDeadline}=await import('/network/firebase-sdk.mjs');
  const delay=()=>{let resolve;const promise=new Promise(ok=>resolve=ok);return{promise,resolve};};
  const expectError=async p=>{try{await p;}catch(e){if(!String(e).includes('uncertain or closed'))throw e;return;}throw Error('Unexpected successful read');};
  const cases=[];
  for(const stage of ['token','fetch','body','close-token','close-body']){
   const d=delay(),controller=new AbortController();let fetches=0,bodyCalls=0,signal,active=true;
   const token=()=>stage.endsWith('token')?d.promise:Promise.resolve('test-token');
   const request=async(_url,opts)=>{fetches++;signal=opts.signal;if(stage==='fetch')await d.promise;return{ok:true,json:async()=>{bodyCalls++;return stage.endsWith('body')?d.promise:{value:1};}};};
   const p=readServerDeadline('rooms/test',token,request,()=>active,35,controller.signal);
   if(stage.startsWith('close')){await new Promise(ok=>setTimeout(ok,5));active=false;controller.abort();}
   await expectError(p);const before={fetches,bodyCalls};
   d.resolve(stage.endsWith('token')?'late-token':{value:1});await new Promise(ok=>setTimeout(ok,5));
   if(fetches!==before.fetches||bodyCalls!==before.bodyCalls)throw Error('Late operation '+stage);
   if(signal&&!signal.aborted)throw Error('Fetch not aborted');
   cases.push({stage,...before,aborted:signal?.aborted??true});
  }
  const ok=await readServerDeadline('rooms/test',async()=> 'test',async(_url,options)=>{if(options.cache!=='no-store')throw Error('cache');return{ok:true,json:async()=>({ok:true})};},()=>true,100);
  if(!ok.ok)throw Error('retry failed');return cases;
 });console.log('F0CT-E03 deadline '+JSON.stringify(evidence));assert.equal(evidence.length,5);}
 finally{await ctx.close();}
});
const syncUiModule=`
export async function openEmulator(){
 const h=globalThis.syncHarness;
 return {uid:'phone-test',read:async()=>null,readServer:async p=>{h.reads.push(p);return h.serverReceipt??null;},
 write:async(p,v)=>{if(!p.includes('/commands/'))return;h.writes.push({p,v});if(h.hold){h.hold=false;return new Promise((ok,fail)=>{h.release=kind=>kind==='deny'?fail(Error('permission_denied')):ok();});}},
 update:async()=>{},subscribe:(p,next,error)=>{const s={p,next,error,active:true,stops:0};h.subs.push(s);return()=>{s.active=false;s.stops++;};},
 close:async()=>{h.closes++;}};
}
`;
async function syncPhone(){
 const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{globalThis.syncHarness={writes:[],reads:[],subs:[],closes:0,hold:false};});
 await page.route('**/network/firebase-sdk.mjs',route=>route.fulfill({contentType:'text/javascript',body:syncUiModule}));
 await page.goto(origin+'/phone.html');await page.locator('#join-code').fill('0123456789ABCDEF');await page.locator('#player-name').fill('Alex');await page.locator('#join-room').click();
 await page.waitForFunction(()=>globalThis.syncHarness.subs.length===2);
 await page.evaluate(()=>{const h=globalThis.syncHarness;h.subs.find(s=>s.p.includes('/admissions/')).next({status:'accepted',playerId:'12345678-1234-1234-1234-123456789abc'});h.subs.find(s=>s.p.includes('/members/')).next(true);});
 await page.waitForFunction(()=>globalThis.syncHarness.subs.length===4);
 await page.evaluate(()=>{globalThis.syncHarness.subs.find(s=>s.p.endsWith('/public')).next({epoch:'e1',counter:0});});
 await page.waitForFunction(()=>!document.querySelector('#send-ping').disabled);return{ctx,page,errors};
}
test('F0CT-L02 receipt before/after projections, private delayed, obsolete receipt errors and late send result',{timeout:60000},async()=>{
 const {ctx,page,errors}=await syncPhone();
 try{
  await page.locator('#send-ping').click();await page.waitForFunction(()=>globalThis.syncHarness.writes.length===1);
  await page.evaluate(()=>{const h=globalThis.syncHarness,c=h.writes[0].v,r={...c,status:'accepted',reason:'ok',counter:1,notice:'PING accettato: '+c.id};delete r.kind;h.r1=r;h.subs.find(s=>s.p.includes('/receipts/')).next(r);});
  assert.match(await page.locator('#receipt-status').textContent(),/^Accettato/);assert.match(await page.locator('#projection-status').textContent(),/non ancora/);
  await page.evaluate(()=>{const h=globalThis.syncHarness;h.subs.find(s=>s.p.endsWith('/public')).next({epoch:'e1',counter:1});});
  assert.match(await page.locator('#projection-status').textContent(),/non ancora/);
  await page.evaluate(()=>{const h=globalThis.syncHarness;h.subs.find(s=>s.p.includes('/private/')).next({notice:h.r1.notice});});
  assert.equal(await page.locator('#projection-status').textContent(),'Proiezioni riallineate');
  await page.evaluate(()=>globalThis.syncHarness.hold=true);await page.locator('#send-ping').click();await page.waitForFunction(()=>globalThis.syncHarness.writes.length===2);
  await page.evaluate(()=>{const h=globalThis.syncHarness,c=h.writes[1].v,r={id:c.id,epoch:c.epoch,status:'accepted',reason:'ok',counter:2,notice:'PING accettato: '+c.id};h.r2=r;const old=h.subs.find(s=>s.p.endsWith(h.r1.id));old.next(h.r1);old.error(Error('obsolete error'));h.subs.find(s=>s.p.endsWith('/public')).next({epoch:'e1',counter:2});h.subs.find(s=>s.p.includes('/private/')).next({notice:r.notice});});
  assert.doesNotMatch(await page.locator('#receipt-status').textContent(),/obsolete|Accettato/);
  await page.evaluate(()=>{const h=globalThis.syncHarness;h.subs.find(s=>s.p.endsWith(h.r2.id)).error(Error('controlled receipt failure'));h.release('ok');});
  await page.waitForFunction(()=>!document.querySelector('#send-ping').disabled);
  assert.match(await page.locator('#receipt-status').textContent(),/Esito incerto/);assert.equal(await page.locator('#send-ping').textContent(),'Ripeti stesso PING');
  await page.evaluate(()=>globalThis.syncHarness.serverReceipt=globalThis.syncHarness.r2);
  await page.locator('#send-ping').click();await page.waitForFunction(()=>document.querySelector('#receipt-status').textContent.startsWith('Accettato'));
  assert.equal(await page.locator('#projection-status').textContent(),'Proiezioni riallineate');assert.equal(await page.evaluate(()=>globalThis.syncHarness.writes.length),2);
  assert.deepEqual(errors,[]);console.log('F0CT-L02 '+JSON.stringify({receiptFirst:true,privateDelayed:true,projectionFirst:true,obsoleteIgnored:true,listenerErrorReconciled:true,writes:2}));
 }finally{await ctx.close();}
});
test('F0CT-L04 phone pagehide/revocation during pending PING, late callbacks and cleanup',{timeout:30000},async()=>{
 for(const mode of ['close','revoke']){
  const {ctx,page,errors}=await syncPhone();
  try{
   await page.evaluate(()=>globalThis.syncHarness.hold=true);await page.locator('#send-ping').click();await page.waitForFunction(()=>typeof globalThis.syncHarness.release==='function');
   if(mode==='close')await freezeMock(page);else await page.evaluate(()=>globalThis.syncHarness.subs.find(s=>s.p.includes('/members/')).next(null));
   await page.evaluate(()=>{const h=globalThis.syncHarness,c=h.writes[0].v;for(const s of h.subs.filter(s=>s.p.includes('/receipts/'))){s.next({id:c.id,epoch:c.epoch,status:'accepted',reason:'ok',counter:1,notice:'late'});s.error(Error('late'));}h.release('deny');});
   await page.waitForTimeout(100);assert.equal(await page.locator('#receipt-status').textContent(),'');assert.equal(await page.locator('#send-ping').isDisabled(),true);
   const audit=await page.evaluate(()=>({writes:globalThis.syncHarness.writes.length,reads:globalThis.syncHarness.reads.length,receiptActive:globalThis.syncHarness.subs.some(s=>s.p.includes('/receipts/')&&s.active)}));
   assert.deepEqual(audit,{writes:1,reads:0,receiptActive:false});assert.deepEqual(errors,[]);
   if(mode==='revoke')await freezeMock(page);
   await page.waitForFunction(()=>globalThis.syncHarness.closes===1);assert.ok(await page.evaluate(()=>globalThis.syncHarness.subs.every(s=>!s.active&&s.stops===1)));
  }finally{await ctx.close();}
 }
});
test('F0CT-L03 SDK/REST receipt permissions, active listener revocation and shared UID two rooms',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createRoom,requestJoin,decide,revoke}=await import('/network/rooms.js'),{RoomSequencer}=await import('/network/sequencer.js'),{sendPing}=await import('/network/receipts.js');
  const opened=[],seqs=[],stops=[];const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const deny=async fn=>{try{await fn();}catch(e){if(/permission.denied|permission_denied/i.test(String(e)))return;throw e;}throw Error('unexpected permission');};
  const until=async fn=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout');await new Promise(ok=>setTimeout(ok,20));}};
  try{
   const [owner,other,p,q,pending,stranger]=await Promise.all(Array.from({length:6},open));
   const a=await createRoom(owner,'e1'),b=await createRoom(other,'e1'),ar='rooms/'+a,br='rooms/'+b;
   for(const u of [p,q]){await requestJoin(u,a,'Alex');await decide(owner,a,u.uid,true);}
   await requestJoin(p,b,'Alex');await decide(other,b,p.uid,true);await requestJoin(pending,a,'Waiting');
   const s=new RoomSequencer(owner,a,'e1'),s2=new RoomSequencer(other,b,'e1');seqs.push(s,s2);s.start();s2.start();
   const c=id=>({id,epoch:'e1',kind:'PING'});
   await sendPing(p,a,c('first'));await sendPing(q,a,c('first'));await sendPing(p,b,c('first'));await until(()=>s.snapshot.counter===2&&s2.snapshot.counter===1);
   const path=(r,u,id='first')=>r+'/receipts/'+u.uid+'/'+id;
   for(const t of [pending,stranger,q,other])for(const method of ['read','readServer'])await deny(()=>t[method](path(ar,p)));
   for(const method of ['read','readServer']){await deny(()=>p[method](ar+'/receipts'));await deny(()=>q[method](path(br,p)));check((await p[method](path(br,p))).status==='accepted','other room receipt');}
   const revoked=[],allowed=[],errors=[],allowedErrors=[];
   stops.push(p.subscribe(ar+'/receipts/'+p.uid,v=>revoked.push(v),e=>errors.push(String(e))),q.subscribe(ar+'/receipts/'+q.uid,v=>allowed.push(v),e=>allowedErrors.push(String(e))));
   await until(()=>revoked.some(v=>v?.first?.status==='accepted')&&allowed.some(v=>v?.first?.status==='accepted'));
   // Queue a second command without resolving it using a stopped sequencer, then revoke.
   s.close();await sendPing(p,a,c('second'));await revoke(owner,a,p.uid);
   const deniedReceipt={id:'second',epoch:'e1',status:'rejected',reason:'revoked',counter:2,notice:'PING rifiutato: revoked'};
   await owner.write(path(ar,p,'second'),deniedReceipt);
   await sendPing(q,a,c('second'));
   const good={id:'second',epoch:'e1',status:'accepted',reason:'ok',counter:3,notice:'PING accettato: second'};
   await owner.update(ar,{public:{epoch:'e1',counter:3},['private/'+q.uid]:{notice:good.notice},['receipts/'+q.uid+'/second']:good});
   await until(()=>allowed.some(v=>v?.second?.status==='accepted'));await new Promise(ok=>setTimeout(ok,500));
   check(!revoked.some(v=>v?.second),'revoked receipt disclosed');check(errors.length===1&&/permission.denied|permission_denied/i.test(errors[0]),'missing cancellation');check(!allowedErrors.length,'authorized error');
   for(const method of ['read','readServer']){await deny(()=>p[method](path(ar,p)));await deny(()=>p[method](path(ar,p,'second')));check((await p[method](path(br,p))).status==='accepted','other room lost');}
   check((await owner.readServer(path(ar,p,'second'))).reason==='revoked','missing rejected receipt');
   return {revokedInitial:true,revokedNew:false,allowedNew:true,sharedUID:true,sdkAndREST:true,cancellations:errors.length};
  }finally{stops.forEach(off=>off());seqs.forEach(s=>s.close());await Promise.all(opened.map(t=>t.close()));}
 });console.log('F0CT-L03 '+JSON.stringify(evidence));assert.deepEqual(evidence,{revokedInitial:true,revokedNew:false,allowedNew:true,sharedUID:true,sdkAndREST:true,cancellations:1});}
 finally{await ctx.close();}
});

for(const size of [3,12])test('F0-D '+size+' real SDK clients presence, readiness, native disconnect/reconnect, no replay',{timeout:150000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{
  await page.goto(origin+'/index.html');
  const result=await page.evaluate(async size=>{
   const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom,SessionCoordinator}=await import('/network/session.js'),{ConnectionPresence}=await import('/network/presence.js'),{PhoneReadiness}=await import('/network/readiness.js'),{RoomSequencer}=await import('/network/sequencer.js'),{requestJoin,decide,revoke}=await import('/network/rooms.js');
   const opened=[],readiness=[],phoneStates=[],measurements=[],ops={reads:0,writes:0,updates:0,arms:0,subs:0,stops:0};let controller,tabletPresence,s;
   const check=(v,m)=>{if(!v)throw Error(m);};
   const deny=async fn=>{try{await fn();}catch(e){if(/permission.denied|permission_denied/i.test(String(e)))return;throw e;}throw Error('Unexpected permission');};
   const open=async()=>{const raw=await openEmulator();opened.push(raw);return {...raw,
     readServer:(p,a)=>{ops.reads++;return raw.readServer(p,a);},write:(p,v)=>{ops.writes++;return raw.write(p,v);},update:(p,v)=>{ops.updates++;return raw.update(p,v);},
     armDisconnect:(p,v)=>{ops.arms++;return raw.armDisconnect(p,v);},subscribe:(p,n,e)=>{ops.subs++;const off=raw.subscribe(p,n,e);let live=true;return()=>{if(live){live=false;ops.stops++;off();}};}};};
   const until=async(fn,label,ms=20000)=>{const deadline=Date.now()+ms;while(!fn()){if(Date.now()>deadline)throw Error('Timeout '+label+' phase='+controller?.phase+' states='+JSON.stringify(phoneStates.map(x=>({phase:x.phase,can:x.can,detail:x.detail})))+' owner='+JSON.stringify(ownerLog.slice(-5)));await new Promise(ok=>setTimeout(ok,20));}};
   const ownerLog=[],hold=new Set();let finalResult;
   try{
    const owner=await open(),code=await createSessionRoom(owner,'e1'),root='rooms/'+code;
    const phones=await Promise.all(Array.from({length:size},()=>open()));
    await Promise.all(phones.map(p=>requestJoin(p,code,'Alex')));const admissions=await Promise.all(phones.map(p=>decide(owner,code,p.uid,true)));
    s=new RoomSequencer(owner,code,'e1',(_s,phase)=>{if(phase==='uncertain')controller?.syncUncertain();});
    controller=new SessionCoordinator(owner,code,'e1',s,(phase,remaining,detail)=>{ownerLog.push({phase,remaining,detail});});
    controller.startListening();tabletPresence=new ConnectionPresence(owner,root,id=>controller.localConnection(id),e=>controller.connectionError(e),5000,true);tabletPresence.start();s.start();
    for(let i=0;i<size;i++){
     const p=phones[i];phoneStates.push({phase:'waiting',can:false,detail:''});
     const ready=new PhoneReadiness(p,code,admissions[i].playerId,async()=>!hold.has(i),()=>{},(status,can,detail)=>{phoneStates[i]={phase:status?.phase,can,detail};});
     readiness.push(ready);ready.start();
    }
    await until(()=>!!tabletPresence.current,'tablet presence');
    // No action or forced active transition before the actual barrier.
    await deny(()=>phones[0].write(root+'/commands/'+phones[0].uid+'/before',{id:'before',epoch:'e1',kind:'PING'}));
    await controller.begin();await until(()=>controller.phase==='active'&&readiness.every(p=>p.canSend),'initial barrier');
    const before=await owner.readServer(root+'/session'),presenceBefore=await owner.readServer(root+'/presence');
    const send=(i,id,gen=readiness[i].generation)=>{const p=phones[i],c={id,epoch:'e1',kind:'PING'};return p.update(root,{['commands/'+p.uid+'/'+id]:c,['submissionFences/'+p.uid+'/'+id]:gen});};
    await Promise.all(phones.map((_p,i)=>send(i,'one')));await until(()=>s.snapshot.counter===size,'first concurrent PING');
    const pauseAt=performance.now();readiness[0].availability(false);await until(()=>controller.phase==='suspended','single disconnect');measurements.push({event:'single',ms:Math.round(performance.now()-pauseAt)});
    const prior=presenceBefore[phones[0].uid].current;
    await until(()=>!readiness.every(p=>p.canSend),'remote pause gate');
    await deny(()=>send(1,'paused',before.generation));
    check(s.snapshot.counter===size,'RAM after disconnect');
    const marker=await owner.readServer(root+'/presence/'+phones[0].uid+'/links/'+prior);check(marker==='gone','native tombstone');
    // Reconnect same UID, deliberately delay one readiness acknowledgement.
    hold.add(0);readiness[0].availability(true);await until(()=>controller.phase==='aligning','alignment without readiness');
    check(!readiness[0].canSend,'not ready must not send');const align1=await owner.readServer(root+'/session');
    const stale=await owner.readServer(root+'/acks/'+phones[1].uid);
    const multiAt=performance.now();readiness[1].availability(false);readiness[2].availability(false);await until(()=>controller.phase==='suspended','multi disconnect during alignment');measurements.push({event:'multiple during alignment',ms:Math.round(performance.now()-multiAt)});
    hold.delete(0);readiness[1].availability(true);readiness[2].availability(true);await until(()=>controller.phase==='active'&&readiness.every(p=>p.canSend),'second barrier');
    const after=await owner.readServer(root+'/session'),presenceAfter=await owner.readServer(root+'/presence');
    check(after.generation!==before.generation&&after.generation!==align1.generation,'fresh generation');
    check(presenceAfter[phones[0].uid].current!==prior&&presenceAfter[phones[0].uid].links[prior]==='gone','same UID fresh conn');
    await deny(()=>phones[0].write(root+'/presence/'+phones[0].uid+'/links/'+prior,'live'));
    await deny(()=>send(1,'old-fence',before.generation));
    if(stale)await deny(()=>phones[1].write(root+'/acks/'+phones[1].uid,stale));
    // Tablet disconnects while RAM process survives; all phones observe its tombstone.
    const tabletAt=performance.now(),ownerConn=tabletPresence.current;tabletPresence.availability(false);
    check(controller.phase==='suspended','local tablet gate immediate');measurements.push({event:'tablet local',ms:Math.round(performance.now()-tabletAt)});
    await until(()=>readiness.every(p=>!p.canSend),'tablet tombstone observed on phones');
    measurements.push({event:'tablet phones',ms:Math.round(performance.now()-tabletAt)});
    check(s.snapshot.counter===size,'tablet RAM conserved');
    tabletPresence.availability(true);await until(()=>controller.phase==='active'&&readiness.every(p=>p.canSend),'tablet reconnect barrier');
    check(tabletPresence.current!==ownerConn,'new tablet conn');
    await Promise.all(phones.map((_p,i)=>send(i,'two')));await until(()=>s.snapshot.counter===size*2,'second concurrent PING');
    await deny(()=>send(0,'one')); // old command/receipt cannot be replayed
    const remote=await owner.readServer(root+'/public'),receipts=await owner.readServer(root+'/receipts');
    check(remote.counter===size*2&&Object.values(receipts).flatMap(Object.values).length===size*2,'counter and receipts');
    // Direct owner publication without receipt is denied in D rooms.
    await deny(()=>owner.write(root+'/public/counter',size*2+1));
    await revoke(owner,code,phones[0].uid);await until(()=>controller.phase==='suspended','expected member revoked');
    await deny(()=>phones[0].readServer(root+'/session'));await deny(()=>phones[0].readServer(root+'/receipts/'+phones[0].uid+'/one'));
    check((await owner.readServer(root+'/members/'+phones[0].uid))===null,'revocation only explicit');
    check((await owner.readServer(root+'/public')).counter===size*2,'revoked no rollback');
    finalResult={clients:size,accepted:s.snapshot.counter,receipts:Object.values(receipts).flatMap(Object.values).length,measurements,ops:{...ops},sameUID:true,staleRejected:true};
    return finalResult;
   }finally{controller?.close();tabletPresence?.close();readiness.forEach(p=>p.close());s?.close();await Promise.all(opened.map(t=>t.close()));if(finalResult)finalResult.cleanup={subs:ops.subs,stops:ops.stops,residual:ops.subs-ops.stops};if(ops.subs!==ops.stops)throw Error('Residual D subscriptions');}
  },size);
  console.log('F0-D SDK '+JSON.stringify(result));assert.equal(result.clients,size);assert.equal(result.accepted,size*2);assert.equal(result.receipts,size*2);assert.equal(result.sameUID,true);assert.equal(result.staleRejected,true);
 }finally{await ctx.close();}
});
test('F0-D actual UI three phones, initial gate, freeze/resume event, timer and same player identity',{timeout:90000},async()=>{
 const contexts=await Promise.all(Array.from({length:4},()=>browser.newContext()));const [tablet,...phones]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];
 try{
  for(const p of [tablet,...phones])p.on('pageerror',e=>errors.push(e.message));
  await tablet.goto(origin+'/tablet-presence.html');await tablet.locator('#create-room').click();await tablet.waitForFunction(()=>document.querySelector('#room-code').textContent.length===16);
  const code=await tablet.locator('#room-code').textContent();
  for(let i=0;i<phones.length;i++){
   const p=phones[i];await p.goto(origin+'/phone-presence.html');await p.locator('#join-code').fill(code);await p.locator('#player-name').fill('P'+i);await p.locator('#join-room').click();
   await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');await tablet.getByRole('button',{name:'Accetta',exact:true}).click();
   await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');
   assert.equal(await p.locator('#send-ping').isDisabled(),true);
  }
  await tablet.waitForFunction(()=>!document.querySelector('#begin-session').disabled);await tablet.locator('#begin-session').click();
  await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent==='Attiva');
  await Promise.all(phones.map(p=>p.waitForFunction(()=>!document.querySelector('#send-ping').disabled)));
  const id=await phones[0].locator('#player-id').textContent();
  await phones[0].locator('#send-ping').click();
  await phones[0].waitForFunction(()=>document.querySelector('#receipt-status').textContent.startsWith('Accettato'));
  await tablet.waitForFunction(()=>JSON.parse(document.querySelector('#sync-state').textContent).counter===1);
  await tablet.waitForFunction(()=>parseInt(document.querySelector('#active-timer').textContent)<60);
  await phones[0].evaluate(()=>document.dispatchEvent(new Event('freeze')));
  await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent.startsWith('Sospesa'));
  const residual=await tablet.locator('#active-timer').textContent();await tablet.waitForTimeout(1200);assert.equal(await tablet.locator('#active-timer').textContent(),residual);
  assert.equal(await phones[0].locator('#send-ping').isDisabled(),true);
  await phones[0].evaluate(()=>document.dispatchEvent(new Event('resume')));
  await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent==='Attiva');await phones[0].waitForFunction(()=>!document.querySelector('#send-ping').disabled);
  assert.equal(await phones[0].locator('#player-id').textContent(),id);assert.equal(JSON.parse(await tablet.locator('#sync-state').textContent()).counter,1);
  await phones[1].locator('#send-ping').click();await tablet.waitForFunction(()=>JSON.parse(document.querySelector('#sync-state').textContent).counter===2);
  const lastId=await phones[2].locator('#player-id').textContent();
  await freezeMock(phones[2]);await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent.startsWith('Sospesa'));
  assert.equal(await tablet.locator('#player-count').textContent(),'3');assert.equal(await phones[2].locator('#send-ping').isDisabled(),true);
  await phones[2].reload();await phones[2].locator('#join-code').fill(code);await phones[2].locator('#player-name').fill('P2');await phones[2].locator('#join-room').click();
  await phones[2].waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');
  await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent==='Attiva');
  assert.equal(await phones[2].locator('#player-id').textContent(),lastId);assert.equal(await tablet.locator('#player-count').textContent(),'3');
  await tablet.locator('#end-session').click();await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent==='Terminata');
  await Promise.all(phones.map(p=>p.waitForFunction(()=>document.querySelector('#send-ping').disabled)));
  assert.deepEqual(errors,[]);console.log('F0-D UI '+JSON.stringify({phones:3,initialGate:true,freezeEvent:true,residual,resumed:true,samePlayer:true,pagehide:true,sameTabReload:true,finalCounter:2,terminated:true}));
 }finally{await Promise.all(contexts.map(c=>c.close()));}
});

test('F0-D real emulator publication ACK lost, pause fencing and voluntary absent fixture',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom,SessionCoordinator}=await import('/network/session.js'),{ConnectionPresence}=await import('/network/presence.js'),{PhoneReadiness}=await import('/network/readiness.js'),{RoomSequencer}=await import('/network/sequencer.js'),{requestJoin,decide}=await import('/network/rooms.js');
  const opened=[],phones=[],states=[],logs=[];let s,controller,tabletPresence;
  const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label+' '+JSON.stringify(logs.slice(-5)));await new Promise(ok=>setTimeout(ok,15));}};
  try{
   const owner=await open(),code=await createSessionRoom(owner,'e1'),root='rooms/'+code;
   const clients=await Promise.all(Array.from({length:4},open));
   await Promise.all(clients.map(p=>requestJoin(p,code,'Alex')));const admissions=await Promise.all(clients.map(p=>decide(owner,code,p.uid,true)));
   let first=true,committed=false,release,delayedPatch,updates=0;
   const wrapped={...owner,update:async(p,patch)=>{
    if(!patch.fence)return owner.update(p,patch);
    updates++;
    if(first){first=false;await owner.update(p,patch);committed=true;return new Promise((_ok,fail)=>release=()=>fail(Error('controlled ACK loss')));}
    return owner.update(p,patch);
   }};
   s=new RoomSequencer(wrapped,code,'e1',(_s,phase)=>{if(phase==='uncertain')controller?.syncUncertain();},()=>true,3000);
   controller=new SessionCoordinator(owner,code,'e1',s,(phase,_remaining,detail)=>logs.push({phase,detail}));
   controller.startListening();tabletPresence=new ConnectionPresence(owner,root,id=>controller.localConnection(id),e=>controller.connectionError(e),5000,true);tabletPresence.start();s.start();
   for(let i=0;i<3;i++){const ready=new PhoneReadiness(clients[i],code,admissions[i].playerId,async()=>true,()=>{},(status,can)=>states[i]={phase:status?.phase,can});phones.push(ready);ready.start();}
   await until(()=>!!tabletPresence.current,'owner marker');await controller.begin(new Set([clients[3].uid]));
   await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'initial');
   const gen=phones[0].generation,uid=clients[0].uid;
   const send=id=>clients[0].update(root,{['commands/'+uid+'/'+id]:{id,epoch:'e1',kind:'PING'},['submissionFences/'+uid+'/'+id]:gen});
   await send('one');await until(()=>committed,'server commit');check(s.snapshot.counter===0,'RAM not advanced before ACK');
   await send('two');phones[1].availability(false);await until(()=>controller.phase==='suspended','pause');
   release();await until(()=>s.snapshot.counter===1,'original receipt reconciled');check(s.snapshot.counter===1,'original committed effect');
   const remote=await owner.readServer(root+'/public');check(remote.counter===1,'remote still 1');
   const oldReceipt={id:'two',epoch:'e1',status:'accepted',reason:'ok',counter:2,notice:'PING accettato: two'};
   delayedPatch={public:{epoch:'e1',counter:2},['private/'+uid]:{notice:oldReceipt.notice},['receipts/'+uid+'/two']:oldReceipt,fence:{generation:gen,uid,id:'two'}};
   // Resume with a new generation. The old plan cannot be replayed after its fence.
   phones[1].availability(true);await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'resume');
   await until(()=>s.snapshot.counter===2,'queued command resumes');
   let denied=false;try{await owner.update(root,delayedPatch);}catch(e){denied=/permission.denied|permission_denied/i.test(String(e));}check(denied,'stale publication not denied');
   check((await owner.readServer(root+'/public')).counter===2,'no duplicate');
   check((await owner.readServer(root+'/members/'+clients[3].uid))===true,'absent fixture remains member');
   check(controller.roster.length===3&&s.snapshot.accepted.length===2,'roster/registry');
   return {committedBeforePause:true,ramDuringLostAck:0,ramAfterReconcile:1,finalCounter:2,updates,absentMembershipPreserved:true,stalePublicationDenied:true};
  }finally{controller?.close();tabletPresence?.close();phones.forEach(p=>p.close());s?.close();await Promise.all(opened.map(t=>t.close()));}
 });console.log('F0-D ACK '+JSON.stringify(evidence));assert.deepEqual(evidence,{committedBeforePause:true,ramDuringLostAck:0,ramAfterReconcile:1,finalCounter:2,updates:2,absentMembershipPreserved:true,stalePublicationDenied:true});}
 finally{await ctx.close();}
});

test('F0DT L02 real SDK marker errors cause global pause, new barrier and clean subscriptions',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom,SessionCoordinator}=await import('/network/session.js'),{ConnectionPresence}=await import('/network/presence.js'),{PhoneReadiness}=await import('/network/readiness.js'),{RoomSequencer}=await import('/network/sequencer.js'),{requestJoin,decide}=await import('/network/rooms.js');
  const opened=[],phones=[],states=[],logs=[],subs=[];let s,controller,tabletPresence,markerFault,infoFault,hold=false,failRead=false,failAck=false;
  const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label+' '+JSON.stringify(logs.slice(-5)));await new Promise(ok=>setTimeout(ok,15));}};
  try{
   const owner=await open(),code=await createSessionRoom(owner,'e1'),root='rooms/'+code,clients=await Promise.all(Array.from({length:3},open));
   await Promise.all(clients.map(p=>requestJoin(p,code,'Alex')));const admissions=await Promise.all(clients.map(p=>decide(owner,code,p.uid,true)));
   s=new RoomSequencer(owner,code,'e1',(_s,phase)=>{if(phase==='uncertain')controller?.syncUncertain();});
   controller=new SessionCoordinator(owner,code,'e1',s,(phase,_remaining,detail)=>logs.push({phase,detail}));
   controller.startListening();tabletPresence=new ConnectionPresence(owner,root,id=>controller.localConnection(id),e=>controller.connectionError(e),5000,true);tabletPresence.start();s.start();
   for(let i=0;i<3;i++){const raw=clients[i],t={...raw,readServer:(p,signal)=>{if(i===0&&failRead&&p.endsWith('/public'))throw Error('controlled projection read fault');return raw.readServer(p,signal);},write:(p,v)=>{if(i===0&&failAck&&p.includes('/acks/'))throw Error('controlled ACK write fault');return raw.write(p,v);},subscribe:(p,next,error)=>{
    const row={p,active:true};subs.push(row);const off=raw.subscribe(p,next,error);
    if(i===0&&p.includes('/tabletPresence/links/'))markerFault=()=>error(Error('controlled tablet marker fault'));
    if(i===0&&p==='.info/connected')infoFault=()=>error(Error('controlled info fault'));
    return()=>{if(row.active){row.active=false;off();}};
   }};const ready=new PhoneReadiness(t,code,admissions[i].playerId,async()=>i!==0||!hold,()=>{},(status,can)=>states[i]={phase:status?.phase,can});phones.push(ready);ready.start();}
   await until(()=>!!tabletPresence.current,'owner marker');await controller.begin();await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'initial');
   const old=(await owner.readServer(root+'/presence/'+clients[0].uid)).current,g=phones[0].generation;
   const stale=markerFault;markerFault();check(!phones[0].canSend,'gate');
   await until(()=>controller.phase==='suspended','global pause');
   check((await owner.readServer(root+'/presence/'+clients[0].uid+'/links/'+old))==='gone','native retired marker');
   hold=true;phones[0].availability(true);await until(()=>controller.phase==='aligning','alignment');check(!phones[0].canSend,'hold');
   stale();check(controller.phase==='aligning','obsolete marker callback');markerFault();
   await until(()=>controller.phase==='suspended','second global pause');
   hold=false;phones[0].availability(true);await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'recovered');
   const now=await owner.readServer(root+'/presence/'+clients[0].uid);check(now.current!==old&&phones[0].generation!==g,'new barrier');
   check((await owner.readServer(root+'/members/'+clients[0].uid))===true,'membership conserved');
   check((await owner.readServer(root+'/admissions/'+clients[0].uid)).playerId===admissions[0].playerId,'identity');
   infoFault();await until(()=>controller.phase==='suspended','info global pause');phones[0].availability(true);await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'info recovered');
   for(const kind of ['read','ack']){
    const prior=(await owner.readServer(root+'/presence/'+clients[0].uid)).current;
    phones[0].availability(false);await until(()=>controller.phase==='suspended','pause before '+kind);
    if(kind==='read')failRead=true;else failAck=true;
    phones[0].availability(true);
    await until(()=>!phones[0].presence.current&&controller.phase==='suspended','fault '+kind);
    // Initial registration might still be pending; verify a fresh retired marker authoritatively.
    const deadline=Date.now()+15000;let retired;
    while(!retired){const value=await owner.readServer(root+'/presence/'+clients[0].uid);if(value.current!==prior&&value.links[value.current]==='gone')retired=value.current;else{if(Date.now()>deadline)throw Error('No retired marker '+kind);await new Promise(ok=>setTimeout(ok,20));}}
    failRead=false;failAck=false;phones[0].availability(true);
    await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'recovered '+kind);
   }
   await controller.terminate();check(controller.phase==='terminated','terminated');
   return {activeFault:true,aligningFault:true,globalPause:true,newGeneration:true,identity:true,infoFault:true,projectionFault:true,ackFault:true};
  }finally{controller?.close();tabletPresence?.close();phones.forEach(p=>p.close());s?.close();await Promise.all(opened.map(t=>t.close()));check(subs.every(x=>!x.active),'residual listeners');}
 });console.log('F0DT SDK FAULT '+JSON.stringify(evidence));assert.deepEqual(evidence,{activeFault:true,aligningFault:true,globalPause:true,newGeneration:true,identity:true,infoFault:true,projectionFault:true,ackFault:true});}
 finally{await ctx.close();}
});

test('F0DT L04 SDK and REST shared UID two D rooms, selective revocation, CAS and final cleanup',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom}=await import('/network/session.js'),{requestJoin,decide,revoke}=await import('/network/rooms.js');
  const opened=[],subscriptions=[];const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const deny=async fn=>{try{await fn();}catch(e){if(/permission.denied|permission_denied/i.test(String(e)))return;throw e;}throw Error('Unexpected permission');};
  const until=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label);await new Promise(ok=>setTimeout(ok,15));}};
  const listen=(t,path)=>{const events=[],errors=[];const off=t.subscribe(path,v=>events.push(v),e=>errors.push(String(e)));const item={events,errors,active:true,off:()=>{if(item.active){item.active=false;off();}}};subscriptions.push(item);return item;};
  try{
   const [owner,other,p,q,r]=await Promise.all(Array.from({length:5},open));
   const a=await createSessionRoom(owner,'e1'),b=await createSessionRoom(other,'e1'),ar='rooms/'+a,br='rooms/'+b;
   for(const [t,code,root] of [[owner,a,ar],[other,b,br]]){
    for(const u of [p,q,r]){await requestJoin(u,code,'Alex');await decide(t,code,u.uid,true);}
    await t.update(root+'/tabletPresence',{'links/t':'live',current:'t'});
    await p.update(root+'/presence/'+p.uid,{'links/c':'live',current:'c'});
    await t.write(root+'/expected',{s0:p.uid,s1:q.uid,s2:r.uid});
    const old=await t.readServer(root+'/session');
    await t.write(root+'/session',{...old,phase:'suspended',count:3,ownerConnection:'t',generation:'g1',revision:'r1',previous:old.revision});
   }
   const first=await owner.readServer(ar+'/session'),base={...first,phase:'aligning',previous:first.revision};
   const race=await Promise.allSettled([owner.write(ar+'/session',{...base,generation:'ga',revision:'ra'}),owner.write(ar+'/session',{...base,generation:'gb',revision:'rb'})]);
   check(race.filter(x=>x.status==='fulfilled').length===1,'CAS winner');const winner=await owner.readServer(ar+'/session');
   check(['ra','rb'].includes(winner.revision),'CAS remote winner');
   const as=listen(p,ar+'/session'),at=listen(p,ar+'/tabletPresence/links/t'),bs=listen(p,br+'/session'),bt=listen(p,br+'/tabletPresence/links/t');
   await until(()=>as.events.length&&at.events.includes('live')&&bs.events.length&&bt.events.includes('live'),'initial listeners');
   for(const method of ['read','readServer'])for(const path of [ar,ar+'/presence',ar+'/acks',ar+'/expected',ar+'/tabletPresence',ar+'/presence/'+q.uid])await deny(()=>p[method](path));
   await revoke(owner,a,p.uid);await until(()=>as.errors.length&&at.errors.length,'selective cancellation');
   const oldB=await other.readServer(br+'/session');await other.write(br+'/session',{...oldB,phase:'aligning',generation:'g2',revision:'r2',previous:oldB.revision});
   await other.write(br+'/tabletPresence/links/t','gone');await until(()=>bs.events.some(x=>x?.revision==='r2')&&bt.events.includes('gone'),'authorized updates');
   for(const method of ['read','readServer']){await deny(()=>p[method](ar+'/session'));await deny(()=>p[method](ar+'/tabletPresence/links/t'));check((await p[method](br+'/session')).revision==='r2','other room preserved');}
   check(!bs.errors.length&&!bt.errors.length,'unrelated cancellation');check((await other.readServer(br+'/members/'+p.uid))===true,'membership B');
   subscriptions.forEach(x=>x.off());
   return {sameUID:true,casWinners:1,revokedErrors:as.errors.length+at.errors.length,authorizedUpdated:true,residual:subscriptions.filter(x=>x.active).length};
  }finally{subscriptions.forEach(x=>x.off());await Promise.all(opened.map(t=>t.close()));}
 });console.log('F0DT ISOLATION '+JSON.stringify(evidence));assert.deepEqual(evidence,{sameUID:true,casWinners:1,revokedErrors:2,authorizedUpdated:true,residual:0});}
 finally{await ctx.close();}
});
test('F0DT L01 emulator terminal commit lost response, pending PING and irreversible retry',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom,SessionCoordinator}=await import('/network/session.js'),{ConnectionPresence}=await import('/network/presence.js'),{PhoneReadiness}=await import('/network/readiness.js'),{RoomSequencer}=await import('/network/sequencer.js'),{requestJoin,decide}=await import('/network/rooms.js');
  const opened=[],phones=[],logs=[];let s,controller,tabletPresence,held,committed=false,offline=false,terminalWrites=0,terminalRevision;
  const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label+' '+JSON.stringify(logs.slice(-5)));await new Promise(ok=>setTimeout(ok,15));}};
  try{
   const owner=await open(),code=await createSessionRoom(owner,'e1'),root='rooms/'+code,clients=await Promise.all(Array.from({length:3},open));
   await Promise.all(clients.map(p=>requestJoin(p,code,'Alex')));const admissions=await Promise.all(clients.map(p=>decide(owner,code,p.uid,true)));
   const wrapped={...owner,readServer:async(p,signal)=>{if(offline)throw Error('controlled unavailable read');return owner.readServer(p,signal);},write:async(p,v)=>{
    await owner.write(p,v);if(p.endsWith('/session')&&v.phase==='terminated'){terminalWrites++;terminalRevision=v.revision;offline=true;throw Error('controlled terminal ACK loss');}
   },update:async(p,patch)=>{await owner.update(p,patch);if(patch.fence&&!committed){committed=true;return new Promise((_ok,fail)=>held=()=>fail(Error('controlled PING ACK loss')));}}};
   s=new RoomSequencer(wrapped,code,'e1',(_s,phase)=>{if(phase==='uncertain')controller?.syncUncertain();},()=>true,3000);
   controller=new SessionCoordinator(wrapped,code,'e1',s,(phase,_remaining,detail)=>logs.push({phase,detail}),3000);
   controller.startListening();tabletPresence=new ConnectionPresence(owner,root,id=>controller.localConnection(id),e=>controller.connectionError(e),5000,true);tabletPresence.start();s.start();
   for(let i=0;i<3;i++){const ready=new PhoneReadiness(clients[i],code,admissions[i].playerId,async()=>true,()=>{},()=>{});phones.push(ready);ready.start();}
   await until(()=>!!tabletPresence.current,'owner marker');await controller.begin();await until(()=>controller.phase==='active'&&phones.every(p=>p.canSend),'initial');
   const uid=clients[0].uid,gen=phones[0].generation,c={id:'one',epoch:'e1',kind:'PING'};
   await clients[0].update(root,{['commands/'+uid+'/one']:c,['submissionFences/'+uid+'/one']:gen});
   await until(()=>committed,'commit');check(s.snapshot.counter===0,'RAM before ACK');
   await controller.terminate();check(controller.termination==='uncertain'&&controller.phase==='suspended','uncertain termination');
   const remote=await owner.readServer(root+'/session');check(remote.phase==='terminated'&&remote.revision===terminalRevision,'authoritative terminated');
   held();offline=false;controller.retry();await until(()=>controller.phase==='terminated','terminal adoption');
   check(s.snapshot.counter===1&&(await owner.readServer(root+'/public')).counter===1,'preserved effect');
   await controller.terminate();check(terminalWrites===1,'duplicate terminal write');
   let denied=false;try{await owner.write(root+'/session',{...remote,phase:'suspended',generation:'new',revision:'new',previous:remote.revision});}catch(e){denied=/permission.denied|permission_denied/i.test(String(e));}check(denied,'terminal irreversible');
   return {terminalWrites,confirmed:controller.termination==='confirmed',counter:s.snapshot.counter,irreversible:denied};
  }finally{controller?.close();tabletPresence?.close();phones.forEach(p=>p.close());s?.close();await Promise.all(opened.map(t=>t.close()));}
 });console.log('F0DT TERMINAL '+JSON.stringify(evidence));assert.deepEqual(evidence,{terminalWrites:1,confirmed:true,counter:1,irreversible:true});}
 finally{await ctx.close();}
});

const pendingSdkModule=`
import {openEmulator as original} from '/network/firebase-sdk.mjs?real=1';
export async function openEmulator(role,active){
 const raw=await original(role,active),h=globalThis.dPending={mode:'normal',writes:[],receipts:[],readReceipts:[],release:null,late:null,uid:raw.uid};
 return {...raw,readServer:async(p,s)=>{const v=await raw.readServer(p,s);if(p.includes('/receipts/'))h.readReceipts.push(v);return v;},
 subscribe:(p,next,error)=>raw.subscribe(p,v=>{if(p.includes('/receipts/')&&v){h.receipts.push(v);return;}next(v);},error),
 update:async(p,patch)=>{
  if(!Object.keys(patch).some(k=>k.startsWith('commands/')))return raw.update(p,patch);
  const c=Object.values(patch).find(v=>v?.kind==='PING'),mode=h.mode;h.writes.push(c);
  if(mode==='after'){await raw.update(p,patch);h.committed=true;return new Promise(ok=>h.release=()=>ok());}
  if(mode==='before')return new Promise((ok,fail)=>{h.release=async()=>{try{await raw.update(p,patch);h.late='accepted';ok();}catch(e){h.late=String(e);fail(e);}};});
  return raw.update(p,patch);
 }};
}
`;
test('F0DT L03 actual UI same-page pending PING, lost response, stale submission and reload RAM limit',{timeout:120000},async()=>{
 const contexts=await Promise.all(Array.from({length:4},()=>browser.newContext()));const [tablet,...phones]=await Promise.all(contexts.map(c=>c.newPage()));const p=phones[0],errors=[];
 try{
  for(const page of [tablet,...phones])page.on('pageerror',e=>errors.push(e.message));
  await p.route(url=>url.pathname.endsWith('/network/firebase-sdk.mjs')&&!url.search,route=>route.fulfill({contentType:'text/javascript',body:pendingSdkModule}));
  await tablet.goto(origin+'/tablet-presence.html');await tablet.locator('#create-room').click();await tablet.waitForFunction(()=>document.querySelector('#room-code').textContent.length===16);
  const code=await tablet.locator('#room-code').textContent();
  const join=async(i)=>{const x=phones[i];await x.locator('#join-code').fill(code);await x.locator('#player-name').fill('P'+i);await x.locator('#join-room').click();};
  for(let i=0;i<3;i++){await phones[i].goto(origin+'/phone-presence.html');await join(i);await phones[i].waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');await tablet.getByRole('button',{name:'Accetta',exact:true}).click();await phones[i].waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');}
  await tablet.waitForFunction(()=>!document.querySelector('#begin-session').disabled);await tablet.locator('#begin-session').click();
  const active=async()=>{await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent==='Attiva');await p.waitForFunction(()=>!document.querySelector('#send-ping').disabled);};
  const pause=async()=>{await p.evaluate(()=>document.dispatchEvent(new Event('freeze')));await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent.startsWith('Sospesa'));};
  const resume=async()=>{await p.evaluate(()=>document.dispatchEvent(new Event('resume')));await active();};
  await active();const id=await p.locator('#player-id').textContent(),uid=await p.evaluate(()=>dPending.uid);
  await p.evaluate(()=>dPending.mode='after');await p.locator('#send-ping').click();
  await p.waitForFunction(()=>dPending.committed&&dPending.release&&dPending.receipts.some(r=>r.id===dPending.writes[0]?.id));
  await tablet.waitForFunction(()=>JSON.parse(document.querySelector('#sync-state').textContent).counter===1);
  const first=await p.evaluate(()=>dPending.writes[0].id);assert.equal(await p.locator('#send-ping').isDisabled(),true);
  await pause();await p.evaluate(()=>dPending.release());await resume();
  assert.match(await p.locator('#receipt-status').textContent(),new RegExp(first));assert.match(await p.locator('#receipt-status').textContent(),/^Accettato/);
  assert.equal(await p.evaluate(()=>dPending.writes.length),1);assert.ok(await p.evaluate(()=>dPending.readReceipts.some(r=>r?.id===dPending.writes[0].id)));
  await p.evaluate(()=>{dPending.mode='before';dPending.release=null;});await p.locator('#send-ping').click();await p.waitForFunction(()=>dPending.writes.length===2&&!!dPending.release);
  const second=await p.evaluate(()=>dPending.writes[1].id);assert.notEqual(first,second);
  await pause();await p.evaluate(()=>document.dispatchEvent(new Event('resume')));
  await tablet.waitForFunction(()=>document.querySelector('#session-state').textContent==='Attiva');
  await p.waitForFunction(()=>document.querySelector('#receipt-status').textContent.includes('generazione chiusa'));
  await p.evaluate(()=>{void dPending.release();});await p.waitForFunction(()=>dPending.late!==null);
  assert.match(await p.evaluate(()=>dPending.late),/permission.denied|permission_denied/i);
  await p.waitForFunction(()=>!document.querySelector('#send-ping').disabled);
  assert.equal(JSON.parse(await tablet.locator('#sync-state').textContent()).counter,1);
  // Third intention reaches the server, but the phone never consumes its receipt.
  // Reload removes the local RAM intention, not the already consolidated effect.
  await p.evaluate(()=>{dPending.mode='after';dPending.committed=false;dPending.release=null;});await p.locator('#send-ping').click();
  await p.waitForFunction(()=>dPending.committed&&dPending.release&&dPending.receipts.some(r=>r.id===dPending.writes[2]?.id));
  await tablet.waitForFunction(()=>JSON.parse(document.querySelector('#sync-state').textContent).counter===2);
  await p.reload();await join(0);await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');await active();
  assert.equal(await p.locator('#player-id').textContent(),id);assert.equal(await p.evaluate(()=>dPending.uid),uid);
  assert.equal(await p.locator('#receipt-status').textContent(),'');assert.equal(await p.evaluate(()=>dPending.writes.length),0);
  assert.equal(JSON.parse(await tablet.locator('#sync-state').textContent()).counter,2);
  assert.deepEqual(errors,[]);console.log('F0DT INTENT '+JSON.stringify({samePageReceipt:true,originalId:true,staleSubmissionDenied:true,reloadSameUID:true,reloadReceiptCorrelationLost:true,finalCounter:2}));
 }finally{await Promise.all(contexts.map(c=>c.close()));}
});

test('F0DT L01 actual activation publication in flight while termination is requested',{timeout:90000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom,SessionCoordinator}=await import('/network/session.js'),{ConnectionPresence}=await import('/network/presence.js'),{PhoneReadiness}=await import('/network/readiness.js'),{RoomSequencer}=await import('/network/sequencer.js'),{requestJoin,decide}=await import('/network/rooms.js');
  const opened=[],phones=[],phases=[];let s,controller,tabletPresence,release,activationWrites=0,terminalWrites=0,resumes=0;
  const open=async()=>{const t=await openEmulator();opened.push(t);return t;};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label+' '+JSON.stringify(phases.slice(-5)));await new Promise(ok=>setTimeout(ok,15));}};
  try{
   const owner=await open(),code=await createSessionRoom(owner,'e1'),root='rooms/'+code,clients=await Promise.all(Array.from({length:3},open));
   await Promise.all(clients.map(p=>requestJoin(p,code,'Alex')));const admissions=await Promise.all(clients.map(p=>decide(owner,code,p.uid,true)));
   const wrapped={...owner,write:async(p,v)=>{
    if(p.endsWith('/session')&&v.phase==='active'){activationWrites++;await new Promise(ok=>release=ok);}
    if(p.endsWith('/session')&&v.phase==='terminated')terminalWrites++;
    await owner.write(p,v);
   }};
   s=new RoomSequencer(wrapped,code,'e1');const resume=s.resume.bind(s);s.resume=g=>{resumes++;resume(g);};
   controller=new SessionCoordinator(wrapped,code,'e1',s,(phase,_remaining,detail)=>phases.push({phase,detail}));
   controller.startListening();tabletPresence=new ConnectionPresence(owner,root,id=>controller.localConnection(id),e=>controller.connectionError(e),5000,true);tabletPresence.start();s.start();
   for(let i=0;i<3;i++){const ready=new PhoneReadiness(clients[i],code,admissions[i].playerId,async()=>true,()=>{},()=>{});phones.push(ready);ready.start();}
   await until(()=>!!tabletPresence.current,'owner marker');await controller.begin();await until(()=>!!release,'activation held');
   const done=controller.terminate();check(controller.phase==='suspended'&&s.isPaused,'immediate local gate');release();await done;
   await until(()=>controller.phase==='terminated','terminal');const actual=await owner.readServer(root+'/session');
   check(actual.phase==='terminated'&&resumes===0&&s.snapshot.counter===0,'no local activation or effect');check(!phases.some(x=>x.phase==='active'),'no active UI after intent');
   return {activationWrites,terminalWrites,resumes,finalPhase:actual.phase,counter:s.snapshot.counter};
  }finally{controller?.close();tabletPresence?.close();phones.forEach(p=>p.close());s?.close();await Promise.all(opened.map(t=>t.close()));}
 });console.log('F0DT ACTIVATION RACE '+JSON.stringify(evidence));assert.deepEqual(evidence,{activationWrites:1,terminalWrites:1,resumes:0,finalPhase:'terminated',counter:0});}
 finally{await ctx.close();}
});

 // F0-D-C2: controlled transport using the actual compiled phone and readiness UI.
 // No backend authorization is inferred from this fixture.
const terminalReceiptMock=`
export async function openEmulator(){
 const h=globalThis.terminalHarness={subs:[],reads:0,closes:0,commands:[],terminalRead:false,released:false,connections:[],stops:0};
 const epoch='e1',uid='mock-phone',playerId='12345678-1234-1234-1234-123456789abc';
 const status=(phase,generation)=>({phase,epoch,generation,revision:'r-'+generation,previous:'r0',counter:0,count:3,ownerConnection:'tablet1'});
 let session=status('aligning','g1');
 const admission={status:'accepted',playerId};
 function value(p){if(p.endsWith('/session'))return session;if(p.endsWith('/admissions/'+uid))return admission;if(p.endsWith('/members/'+uid))return true;if(p.endsWith('/public'))return {epoch,counter:0};if(p.includes('/private/'))return {notice:''};if(p.includes('/tabletPresence/links/'))return 'live';if(p==='.info/connected')return true;return null;}
 h.emit=(suffix,v)=>{for(const s of h.subs.filter(x=>x.active&&x.path.endsWith(suffix)))s.next(v);};
 h.error=suffix=>{for(const s of h.subs.filter(x=>x.active&&x.path.endsWith(suffix)))s.error(Error('controlled subscription error'));};
 h.terminate=()=>{session=status('terminated','g2');h.emit('/session',session);};
 return {uid,
 read:async p=>value(p),readServer:async p=>{
  if(p.includes('/receipts/')){h.reads++;h.terminalRead=true;return new Promise((ok,fail)=>{h.release=kind=>{h.released=true;if(kind==='error')fail(Error('controlled final read failed'));else if(kind==='absent')ok(null);else ok({id:h.commands[0].id,epoch,status:'accepted',reason:'ok',counter:1,notice:'PING accettato: '+h.commands[0].id});};});}
  return value(p);
 },
 write:async(p,v)=>{if(p.includes('/acks/')){session=status('active','g1');queueMicrotask(()=>h.emit('/session',session));}},
 update:async(p,patch)=>{const cmd=Object.values(patch).find(v=>v?.kind==='PING');if(cmd)h.commands.push(cmd);},
 armDisconnect:async()=>{},connection:v=>h.connections.push(v),
 subscribe:(path,next,error)=>{const s={path,next,error,active:true};h.subs.push(s);queueMicrotask(()=>{if(s.active)next(value(path));});return()=>{if(s.active){s.active=false;h.stops++;}};},
 close:async()=>{h.closes++;}
 };
}
`;
const terminalCases=[
 ['valid','none','valid',true],
 ['revoked','revoke','valid',false],
 ['subscription-error','error','valid',false],
 ['pagehide','hide','valid',false],
 ['data-invalidated','data','valid',false],
 ['revoked-absent','revoke','absent',false],
 ['revoked-read-error','revoke','error',false],
 ['authorized-absent','none','absent',true],
 ['authorized-read-error','none','error',true]
];
for(const [name,invalidation,result,authorized] of terminalCases)test('F0DCT E01 controlled final receipt '+name,{timeout:30000},async()=>{
 const ctx=await browser.newContext(),p=await ctx.newPage(),errors=[];
 try{
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/network/firebase-sdk.mjs',route=>route.fulfill({contentType:'text/javascript',body:terminalReceiptMock}));
  await p.goto(origin+'/phone-presence.html');await p.locator('#join-code').fill('0123456789ABCDEF');await p.locator('#player-name').fill('Alex');await p.locator('#join-room').click();
  await p.waitForFunction(()=>!document.querySelector('#send-ping').disabled);
  await p.locator('#send-ping').click();await p.waitForFunction(()=>terminalHarness.commands.length===1);
  await p.evaluate(()=>terminalHarness.terminate());await p.waitForFunction(()=>terminalHarness.terminalRead);
  const id=await p.evaluate(()=>terminalHarness.commands[0].id);
  if(invalidation==='revoke')await p.evaluate(()=>terminalHarness.emit('/members/mock-phone',null));
  if(invalidation==='error')await p.evaluate(()=>terminalHarness.error('/admissions/mock-phone'));
  if(invalidation==='data')await p.evaluate(()=>terminalHarness.error('/public'));
  if(invalidation==='hide')await freezeMock(p);
  if(!authorized){
   assert.equal(await p.locator('#receipt-status').textContent(),'');assert.equal(await p.locator('#projection-status').textContent(),'');assert.equal(await p.locator('#room-public').textContent(),'');assert.equal(await p.locator('#room-private').textContent(),'');assert.equal(await p.locator('#player-id').textContent(),'');
  }
  const before=await p.evaluate(()=>({subs:terminalHarness.subs.length,reads:terminalHarness.reads,commands:terminalHarness.commands.length}));
  await p.evaluate(kind=>terminalHarness.release(kind),result);
  await p.waitForFunction(()=>terminalHarness.closes===1);await p.waitForTimeout(30);
  const receipt=await p.locator('#receipt-status').textContent(),alignment=await p.locator('#projection-status').textContent();
  if(authorized&&result==='valid'){assert.match(receipt,/^Accettato/);assert.ok(receipt.includes(id));}
  else if(authorized)assert.equal(receipt,'Sessione terminata; intenzione senza ricevuta verificata');
  else {assert.equal(receipt,'');assert.equal(alignment,'');}
  assert.equal(await p.locator('#send-ping').isDisabled(),true);
  const after=await p.evaluate(()=>({subs:terminalHarness.subs.length,reads:terminalHarness.reads,commands:terminalHarness.commands.length,stops:terminalHarness.stops,residual:terminalHarness.subs.filter(s=>s.active).length,closes:terminalHarness.closes}));
  assert.equal(after.subs,before.subs);assert.equal(after.reads,before.reads);assert.equal(after.commands,before.commands);assert.equal(after.residual,0);assert.equal(after.stops,after.subs);assert.equal(after.closes,1);
  assert.deepEqual(errors,[]);
  console.log('F0DCT FIXED '+JSON.stringify({name,authorized,result,receipt:receipt?result==='valid'?'accepted':'unverified':'empty',alignment:!!alignment,...after}));
 }finally{await ctx.close();}
});

 // F0-D-C2: real SDK/REST authorization with a controlled delayed response.
 // Delay goOffline on the final phone only so that revocation can be observed
 // by its still-active membership listener before the held response is delivered.
const terminalReceiptSdk=`
import {openEmulator as original} from '/network/firebase-sdk.mjs?real=1';
export async function openEmulator(role,active){
 const raw=await original(role,active),h=globalThis.terminalSdk={uid:raw.uid,subs:0,stops:0,closes:0,reads:0,commands:[],terminal:false,offlineDeferred:0};
 h.deniedRead=async()=>{try{await raw.readServer(h.path);return false;}catch(e){return /permission.denied|permission_denied/i.test(String(e));}};
 return {...raw,
 subscribe:(p,next,error)=>{
  h.subs++;const off=raw.subscribe(p,v=>{if(p.endsWith('/session')&&v?.phase==='terminated')h.terminal=true;if(p.includes('/receipts/')&&v){h.receipt=v;return;}next(v);},error);
  let live=true;return()=>{if(live){live=false;h.stops++;off();}};
 },
 readServer:async(p,signal)=>{
  const v=await raw.readServer(p,signal);
  if(p.includes('/receipts/')&&h.terminal){h.reads++;h.path=p;h.held=v;return new Promise(ok=>h.release=()=>ok(v));}
  return v;
 },
 update:async(p,patch)=>{const cmd=Object.values(patch).find(v=>v?.kind==='PING');if(cmd)h.commands.push(cmd);return raw.update(p,patch);},
 connection:v=>{if(!v&&h.terminal){h.offlineDeferred++;return;}raw.connection(v);},
 close:async()=>{h.closes++;await raw.close();}
 };
}
`;
test('F0DCT E01 real SDK revocation during final receipt response already authorized and held',{timeout:90000},async()=>{
 const ownerCtx=await browser.newContext(),phoneCtx=await browser.newContext(),ownerPage=await ownerCtx.newPage(),p=await phoneCtx.newPage(),errors=[];
 try{
  p.on('pageerror',e=>errors.push(e.message));
  await ownerPage.goto(origin+'/index.html');
  const code=await ownerPage.evaluate(async()=>{
   const {openEmulator}=await import('/network/firebase-sdk.mjs'),{createSessionRoom,SessionCoordinator}=await import('/network/session.js'),{ConnectionPresence}=await import('/network/presence.js'),{PhoneReadiness}=await import('/network/readiness.js'),{RoomSequencer}=await import('/network/sequencer.js'),{requestJoin,decide,revoke}=await import('/network/rooms.js');
   const owner=await openEmulator(),code=await createSessionRoom(owner,'e1'),root='rooms/'+code,helpers=await Promise.all([openEmulator(),openEmulator()]),readies=[];
   let coordinator;
   const seq=new RoomSequencer(owner,code,'e1',(_s,phase)=>{if(phase==='uncertain')coordinator?.syncUncertain();});
   coordinator=new SessionCoordinator(owner,code,'e1',seq);
   coordinator.startListening();const presence=new ConnectionPresence(owner,root,id=>coordinator.localConnection(id),e=>coordinator.connectionError(e),5000,true);presence.start();seq.start();
   for(const helper of helpers){await requestJoin(helper,code,'Helper');const a=await decide(owner,code,helper.uid,true);const r=new PhoneReadiness(helper,code,a.playerId,async()=>true,()=>{},()=>{});readies.push(r);r.start();}
   globalThis.terminalOwner={owner,code,root,helpers,readies,seq,coordinator,presence,admit:uid=>decide(owner,code,uid,true),revoke:uid=>revoke(owner,code,uid),close:async()=>{coordinator.close();presence.close();readies.forEach(r=>r.close());seq.close();await Promise.all([owner,...helpers].map(t=>t.close()));}};
   return code;
  });
  await p.route(url=>url.pathname.endsWith('/network/firebase-sdk.mjs')&&!url.search,route=>route.fulfill({contentType:'text/javascript',body:terminalReceiptSdk}));
  await p.goto(origin+'/phone-presence.html');await p.locator('#join-code').fill(code);await p.locator('#player-name').fill('Alex');await p.locator('#join-room').click();
  await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='In attesa di autorizzazione');
  const uid=await p.evaluate(()=>terminalSdk.uid);await ownerPage.evaluate(uid=>terminalOwner.admit(uid),uid);
  await p.waitForFunction(()=>document.querySelector('#join-status').textContent==='Autorizzato');
  await ownerPage.waitForFunction(()=>!!terminalOwner.presence.current);await ownerPage.evaluate(()=>terminalOwner.coordinator.begin());
  await p.waitForFunction(()=>!document.querySelector('#send-ping').disabled);await p.locator('#send-ping').click();
  await p.waitForFunction(()=>terminalSdk.receipt?.status==='accepted');
  const id=await p.evaluate(()=>terminalSdk.commands[0].id);
  await ownerPage.waitForFunction(()=>terminalOwner.seq.snapshot.counter===1);
  await ownerPage.evaluate(()=>terminalOwner.coordinator.terminate());await p.waitForFunction(()=>!!terminalSdk.release);
  assert.equal(await p.evaluate(()=>terminalSdk.held.id),id);
  await ownerPage.evaluate(uid=>terminalOwner.revoke(uid),uid);
  await p.waitForFunction(()=>document.querySelector('#player-id').textContent===''&&document.querySelector('#room-public').textContent===''&&document.querySelector('#room-private').textContent===''&&document.querySelector('#receipt-status').textContent==='');
  assert.equal(await p.evaluate(()=>terminalSdk.deniedRead()),true);
  const before=await p.evaluate(()=>({subs:terminalSdk.subs,reads:terminalSdk.reads,commands:terminalSdk.commands.length}));
  await p.evaluate(()=>terminalSdk.release());await p.waitForFunction(()=>terminalSdk.closes===1);await p.waitForTimeout(30);
  const receipt=await p.locator('#receipt-status').textContent(),alignment=await p.locator('#projection-status').textContent();
  assert.equal(receipt,'');assert.equal(alignment,'');
  const after=await p.evaluate(()=>({subs:terminalSdk.subs,stops:terminalSdk.stops,reads:terminalSdk.reads,commands:terminalSdk.commands.length,closes:terminalSdk.closes,offlineDeferred:terminalSdk.offlineDeferred}));
  assert.equal(after.subs,before.subs);assert.equal(after.reads,before.reads);assert.equal(after.commands,before.commands);assert.equal(after.subs,after.stops);assert.equal(after.closes,1);assert.ok(after.offlineDeferred>=1);
  assert.equal(await p.locator('#send-ping').isDisabled(),true);
  const server=await ownerPage.evaluate(async({uid,id})=>({member:await terminalOwner.owner.readServer(terminalOwner.root+'/members/'+uid),receipt:await terminalOwner.owner.readServer(terminalOwner.root+'/receipts/'+uid+'/'+id),public:await terminalOwner.owner.readServer(terminalOwner.root+'/public')}),{uid,id});
  assert.equal(server.member,null);assert.equal(server.receipt.id,id);assert.equal(server.public.counter,1);assert.deepEqual(errors,[]);
  console.log('F0DCT SDK FIXED '+JSON.stringify({revoked:true,newReadDenied:true,heldAuthorized:true,receiptVisible:!!receipt,alignmentVisible:!!alignment,counter:server.public.counter,residual:after.subs-after.stops,...after}));
 }finally{await ownerPage.evaluate(()=>globalThis.terminalOwner?.close()).catch(()=>{});await Promise.all([ownerCtx.close(),phoneCtx.close()]);}
});

test('F0EA-A02 real Chromium two tabs: exclusive authority, held lock, release, cold restore and stale plans',{timeout:60000},async()=>{
 const ctx=await browser.newContext(),a=await ctx.newPage(),b=await ctx.newPage();
 try{
  await Promise.all([a.goto(origin+'/index.html'),b.goto(origin+'/index.html')]);
  for(const page of [a,b])await page.evaluate(async()=>{globalThis.ea=await import('/saves/local-authority.js');globalThis.ps=await import('/saves/persistent.js');});
  const campaign='race-'+crypto.randomUUID();
  const open=page=>page.evaluate(async campaign=>{try{const seed=await ps.genesis(campaign,'root');globalThis.authEA=await ea.LocalAuthority.open(campaign,seed);return true;}catch{return false;}},campaign);
  const results=await Promise.all([open(a),open(b)]);assert.equal(results.filter(Boolean).length,1);
  const winner=results[0]?a:b,loser=results[0]?b:a;
  const first=await winner.evaluate(async()=>{
   const t=authEA.ticket,c={id:'one',epoch:t.epoch,kind:'PING'},p=authEA.plan('a',c).plan;
   if(authEA.plan('a',c).plan!==p)throw Error('retry changed plan');
   let blocked=false;try{authEA.plan('a',{...c,id:'other'});}catch{blocked=true;}if(!blocked)throw Error('unresolved gate');
   await authEA.promote(p);if(authEA.plan('a',c).result!=='duplicate')throw Error('duplicate');
   const cp=await authEA.saveBoundary({kind:'end-turn',epoch:authEA.ticket.epoch,checkpointId:'cp1',expectedParent:authEA.consolidated.checkpointId,expectedGeneration:authEA.consolidated.generation,proceduresComplete:true,effectsResolved:true});const cp2=await authEA.saveBoundary({kind:'end-turn',epoch:authEA.ticket.epoch,checkpointId:'cp2',expectedParent:authEA.consolidated.checkpointId,expectedGeneration:authEA.consolidated.generation,proceduresComplete:true,effectsResolved:true});
   if(cp2.previousId!==cp.checkpointId||cp2.generation!==2||cp2.pingTotal!==1||authEA.snapshot.anchor!==0||authEA.snapshot.session.accepted.length!==1)throw Error('lineage or marker');
   globalThis.oldPlan=authEA.plan('a',{...c,id:'late'}).plan;
   return{ticket:t,cp2};
  });
  await loser.waitForTimeout(100);
  assert.equal(await loser.evaluate(async campaign=>{try{await ea.LocalAuthority.open(campaign);return false;}catch{return true;}},campaign),true);
  await winner.evaluate(()=>authEA.close());
  const restored=await loser.evaluate(async ({campaign,first})=>{
   globalThis.authEA=await ea.LocalAuthority.open(campaign);
   const t=authEA.ticket;if(t.fence!==first.ticket.fence+1||t.owner===first.ticket.owner||t.epoch===first.ticket.epoch)throw Error('stale ticket');
   if(authEA.snapshot.anchor!==1||authEA.snapshot.session.counter!==0||authEA.consolidated.checkpointId!=='cp2')throw Error('restore');
   if(authEA.plan('a',{id:'one',epoch:first.ticket.epoch,kind:'PING'}).result!=='rejected')throw Error('old epoch replay');
   const p=authEA.plan('a',{id:'one',epoch:t.epoch,kind:'PING'}).plan;await authEA.promote(p);
   if(authEA.plan('a',{id:'one',epoch:t.epoch,kind:'PING'}).result!=='duplicate')throw Error('new duplicate');
   const cp=await authEA.saveBoundary({kind:'end-turn',epoch:authEA.ticket.epoch,checkpointId:'cp3',expectedParent:authEA.consolidated.checkpointId,expectedGeneration:authEA.consolidated.generation,proceduresComplete:true,effectsResolved:true});return{fence:t.fence,total:cp.pingTotal,previous:cp.previousId};
  },{campaign,first});
  assert.deepEqual(restored,{fence:2,total:2,previous:'cp2'});
  assert.equal(await winner.evaluate(async()=>{try{await authEA.promote(oldPlan);return false;}catch{return !authEA.active;}}),true);
  await loser.evaluate(()=>authEA.close());
  console.log('F0EA authority '+JSON.stringify({winners:results.filter(Boolean).length,heldLock:true,oldCallbackRejected:true,...restored}));
 }finally{await ctx.close();}
});
test('F0EA-A03 same-transaction persistent fence and checkpoint CAS, late promotion and proof rejection',{timeout:60000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {LocalAuthority,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('authority',{keyPath:'campaignId'});r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  const access=(campaign,change)=>new Promise((ok,fail)=>{const tx=db.transaction('authority','readwrite'),s=tx.objectStore('authority'),r=s.get(campaign);let value;r.onsuccess=()=>{value=r.result;if(change)s.put(change(value));};tx.oncomplete=()=>ok(value);tx.onabort=()=>fail(tx.error);});
  const evidence=[];
  try{
   for(const mode of ['promotion','proof','checkpoint-cas']){
    const campaign=mode+'-'+crypto.randomUUID(),a=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
    const p=a.plan('a',{id:'one',epoch:a.ticket.epoch,kind:'PING'}).plan;
    if(mode!=='promotion')await a.promote(p);
    const original=await access(campaign);
    // A deliberately bypassing writer models a stale/invalid archive. It is not a second legitimate lock holder.
    let rejected=false;
    if(mode==='promotion'){
      // Queue a write transaction first; the checked transaction must read the newer fence.
      const mutation=access(campaign,m=>({...m,fence:m.fence+1}));
      const promotion=a.promote(p);await mutation;try{await promotion;}catch{rejected=true;}
    }else{
      // Suspend the actual WebCrypto digest after the operation captured its RAM/checkpoint base.
      const originalDigest=crypto.subtle.digest.bind(crypto.subtle);
      let entered,release;const started=new Promise(ok=>entered=ok),gate=new Promise(ok=>release=ok);
      crypto.subtle.digest=async(...args)=>{entered();await gate;return originalDigest(...args);};
      const saving=a.saveBoundary({kind:'end-turn',epoch:a.ticket.epoch,checkpointId:'forbidden',expectedParent:a.consolidated.checkpointId,expectedGeneration:a.consolidated.generation,proceduresComplete:true,effectsResolved:true});
      try{
        await started;
        await access(campaign,m=>mode==='checkpoint-cas'?{...m,proof:m.proof+' '}:{...m,fence:m.fence+1});
      }finally{crypto.subtle.digest=originalDigest;release();}
      try{await saving;}catch{rejected=true;}
    }
    await a.close();const after=await access(campaign);
    if(!rejected||a.active||after.proof!==(mode==='checkpoint-cas'?original.proof+' ':original.proof))throw Error('fence or CAS bypass '+mode);
    evidence.push({mode,rejected,unchanged:true});
   }
   return evidence;
  }finally{db.close();}
 });assert.equal(evidence.length,3);console.log('F0EA transaction '+JSON.stringify(evidence));}
 finally{await ctx.close();}
});
test('F0EA-A02 archive invalidation, API absent, corruption, blocked upgrade and callback after close',{timeout:60000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {LocalAuthority,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const reject=async fn=>{try{await fn();return false;}catch{return true;}};
  const original=Object.getOwnPropertyDescriptor(Navigator.prototype,'locks');
  if(!original?.configurable)throw Error('Cannot test absent API');
  Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get:()=>undefined});
  const absent=await reject(()=>LocalAuthority.open('absent'));
  Object.defineProperty(Navigator.prototype,'locks',original);
  const a=await LocalAuthority.open('upgrade',await genesis('upgrade','root'));
  const p=a.plan('a',{id:'one',epoch:a.ticket.epoch,kind:'PING'}).plan;
  const external=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  let notifyBlocked;const blockedEvent=new Promise(ok=>notifyBlocked=ok);
  const upgrade=new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,2);r.onsuccess=()=>{r.result.close();ok(true);};r.onerror=()=>fail(r.error);r.onblocked=()=>notifyBlocked(true);});
  const blocked=await blockedEvent;
  const late=await reject(()=>a.promote(p));await a.close();external.close();
  const upgraded=await upgrade;
  const incompatible=await reject(()=>LocalAuthority.open('upgrade'));
  if(!absent||!blocked||!upgraded||!late||a.active||!incompatible)throw Error('fail closed invariant');
  return{absent,blocked,upgraded,late,incompatible};
 });console.log('F0EA invalidation '+JSON.stringify(evidence));assert.deepEqual(evidence,{absent:true,blocked:true,upgraded:true,late:true,incompatible:true});}
 finally{await ctx.close();}
});
test('F0EA-A02 corrupt or deleted metadata, fence overflow, uncertain commit and no implicit creation',{timeout:60000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {LocalAuthority,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const rejects=async f=>{try{await f();return false;}catch{return true;}};
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('authority',{keyPath:'campaignId'});r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  const mutate=(campaign,fn)=>new Promise((ok,fail)=>{const tx=db.transaction('authority','readwrite'),s=tx.objectStore('authority'),r=s.get(campaign);r.onsuccess=()=>{const n=fn(r.result);if(n===null)s.delete(campaign);else s.put(n);};tx.oncomplete=ok;tx.onabort=()=>fail(tx.error);});
  const outcomes=[];
  try{
   for(const mode of ['corrupt','missing','overflow','uncertain']){
    const seed=await genesis(mode,'root'),a=await LocalAuthority.open(mode,seed);
    if(mode==='uncertain'){
      const p=a.plan('a',{id:'one',epoch:a.ticket.epoch,kind:'PING'}).plan;await a.promote(p);
      // Abort/close while the digest and commit pipeline is in progress; late result cannot promote.
      const save=a.saveBoundary({kind:'end-turn',epoch:a.ticket.epoch,checkpointId:'late',expectedParent:a.consolidated.checkpointId,expectedGeneration:a.consolidated.generation,proceduresComplete:true,effectsResolved:true});const closed=a.close();
      if(!await rejects(()=>save))throw Error('late save acknowledged');await closed;
      const b=await LocalAuthority.open(mode);if(b.consolidated.pingTotal!==0||b.consolidated.checkpointId!=='root')throw Error('unexpected checkpoint');await b.close();
    }else{
      await a.close();await mutate(mode,m=>mode==='missing'?null:mode==='overflow'?{...m,fence:Number.MAX_SAFE_INTEGER}:{...m,proof:'{"schema":999}'});
      if(!await rejects(()=>LocalAuthority.open(mode)))throw Error('unexpected adoption '+mode);
    }
    outcomes.push(mode);
   }
   if(!await rejects(()=>LocalAuthority.open('never-created')))throw Error('implicit creation');
   return outcomes;
  }finally{db.close();}
 });assert.deepEqual(evidence,['corrupt','missing','overflow','uncertain']);console.log('F0EA archive '+JSON.stringify(evidence));}
 finally{await ctx.close();}
});

test('F0EA-A03 actual IDB commit with lost local confirmation: no stale promotion, explicit authoritative reopen',{timeout:60000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');const evidence=await page.evaluate(async()=>{
  const {LocalAuthority}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const campaign='lost-confirmation',a=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
  const c={id:'one',epoch:a.ticket.epoch,kind:'PING'},p=a.plan('a',c).plan;await a.promote(p);
  const original=IDBDatabase.prototype.transaction;let commitObserved=false,closed;
  IDBDatabase.prototype.transaction=function(...args){
   const tx=original.apply(this,args);
   if(args[0]==='authority'&&args[1]==='readwrite'){
    tx.addEventListener('complete',()=>{commitObserved=true;closed=a.close();},{once:true});
   }
   return tx;
  };
  let rejected=false;
  try{await a.saveBoundary({kind:'end-turn',epoch:a.ticket.epoch,checkpointId:'committed',expectedParent:a.consolidated.checkpointId,expectedGeneration:a.consolidated.generation,proceduresComplete:true,effectsResolved:true});}catch{rejected=true;}finally{IDBDatabase.prototype.transaction=original;}
  await closed;
  if((await navigator.locks.query()).held.some(x=>x.name==='utr:local-authority:'+campaign))throw Error('close completed before native lock release');
  if(!commitObserved||!rejected||a.active)throw Error('late confirmation accepted');
  const b=await LocalAuthority.open(campaign);
  if(b.consolidated.checkpointId!=='committed'||b.consolidated.pingTotal!==1||b.snapshot.anchor!==1||b.snapshot.session.counter!==0)throw Error('committed checkpoint lost');
  if(b.plan('a',c).result!=='rejected')throw Error('old epoch replay');
  const result={commitObserved,rejected,checkpoint:b.consolidated.checkpointId,total:b.consolidated.pingTotal,fence:b.ticket.fence};
  await b.close();return result;
 });assert.deepEqual(evidence,{commitObserved:true,rejected:true,checkpoint:'committed',total:1,fence:2});console.log('F0EA lost-confirmation '+JSON.stringify(evidence));}
 finally{await ctx.close();}
});
test('F0EA-A02 real tab termination releases native lock without timeout takeover',{timeout:60000},async()=>{
 const ctx=await browser.newContext(),a=await ctx.newPage(),b=await ctx.newPage();
 try{
  await Promise.all([a.goto(origin+'/index.html'),b.goto(origin+'/index.html')]);
  const campaign='close-'+crypto.randomUUID();
  const prior=await a.evaluate(async campaign=>{
   const {LocalAuthority}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
   globalThis.authEA=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
   const c={id:'one',epoch:authEA.ticket.epoch,kind:'PING'};await authEA.promote(authEA.plan('a',c).plan);await authEA.saveBoundary({kind:'end-turn',epoch:authEA.ticket.epoch,checkpointId:'cp1',expectedParent:authEA.consolidated.checkpointId,expectedGeneration:authEA.consolidated.generation,proceduresComplete:true,effectsResolved:true});
   return authEA.ticket;
  },campaign);
  // Terminate the real page WITHOUT calling the application's close().
  await a.close();
  await b.waitForFunction(async campaign=>!(await navigator.locks.query()).held.some(x=>x.name==='utr:local-authority:'+campaign),campaign);
  const restored=await b.evaluate(async ({campaign,prior})=>{
   const {LocalAuthority}=await import('/saves/local-authority.js');const a=await LocalAuthority.open(campaign);
   const result={fence:a.ticket.fence,total:a.consolidated.pingTotal,newEpoch:a.ticket.epoch!==prior.epoch,previous:a.consolidated.checkpointId};await a.close();return result;
  },{campaign,prior});assert.deepEqual(restored,{fence:2,total:1,newEpoch:true,previous:'cp1'});
  console.log('F0EA tab-termination '+JSON.stringify(restored));
 }finally{await ctx.close();}
});

// E-B/C: tests exercise the actual application modules in Chromium, not a substitute model.
async function runBC(fn){
 const ctx=await browser.newContext(),page=await ctx.newPage();
 try{await page.goto(origin+'/index.html');return await page.evaluate(fn);}
 finally{await ctx.close();}
}
test('F0EBC B/C real archive rotation, allowed boundaries, pending gate and idempotent retries',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {LocalAuthority,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const reject=async f=>{try{await f();return false;}catch{return true;}};
  const check=(v,label)=>{if(!v)throw Error(label);};
  const campaign='bc-rotation',a=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
  const req=(x,id,kind='end-turn')=>({kind,epoch:x.ticket.epoch,checkpointId:id,expectedParent:x.consolidated.checkpointId,expectedGeneration:x.consolidated.generation,proceduresComplete:true,effectsResolved:true});
  const r1=req(a,'cp1'),c={id:'one',epoch:a.ticket.epoch,kind:'PING'};
  check(a.archiveStatus==='single','initial status');
  for(const invalid of [{...r1,kind:'manual'},{...r1,kind:'pagehide'},{...r1,proceduresComplete:false},{...r1,effectsResolved:false},{...r1,expectedGeneration:99}])check(await reject(()=>a.saveBoundary(invalid)),'invalid boundary');
  const p=a.plan('uid',c).plan;
  check(a.saveBlocked&&await reject(()=>a.saveBoundary(r1)),'pending effects gate');
  await a.promote(p);check(!a.saveBlocked,'ready gate');
  const cp1=await a.saveBoundary(r1);check(cp1.pingTotal===1&&cp1.generation===1,'first save');
  const repeated=await a.saveBoundary(r1);check(repeated===cp1,'same object retry');
  check(await reject(()=>a.saveBoundary({...r1,kind:'administrative'})),'changed retry');
  const p2=a.plan('uid',{...c,id:'two'}).plan;await a.promote(p2);
  const r2=req(a,'cp2','administrative'),cp2=await a.saveBoundary(r2);
  check(cp2.pingTotal===2&&cp2.previousId==='cp1'&&cp2.generation===2&&a.archiveStatus==='healthy','second save');
  check(a.snapshot.anchor===0&&a.snapshot.session.accepted.length===2&&a.plan('uid',c).result==='duplicate','markers kept');
  check(await reject(()=>a.saveBoundary(r1)),'old boundary retry');
  check(await reject(()=>a.saveBoundary(req(a,'cp1'))),'previous id reuse');
  await a.close();
  const db=await new Promise((ok,fail)=>{const q=indexedDB.open(LOCAL_DB,1);q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);});
  const row=await new Promise((ok,fail)=>{const tx=db.transaction('authority'),q=tx.objectStore('authority').get(campaign);q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);});db.close();
  check(JSON.parse(row.proof).checkpointId==='cp2'&&JSON.parse(row.archive.previous).checkpointId==='cp1','physical copies');
  const b=await LocalAuthority.open(campaign);check(b.archiveStatus==='healthy'&&b.snapshot.anchor===2&&b.snapshot.session.counter===0,'local reopen');
  const repeat=await b.saveBoundary(r2);check(repeat.checkpointId==='cp2'&&repeat.generation===2,'persisted idempotence');
  check(b.plan('uid',c).result==='rejected','old epoch');
  await b.close();
  return{current:'cp2',previous:'cp1',total:2,markerCount:2,retryGeneration:repeat.generation,invalidBoundaries:5};
 });
 assert.deepEqual(result,{current:'cp2',previous:'cp1',total:2,markerCount:2,retryGeneration:2,invalidBoundaries:5});console.log('F0EBC rotation '+JSON.stringify(result));
});
test('F0EBC quota and real transaction abort preserve both copies and immutable retry',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {LocalAuthority,RetrySave,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const check=(v,label)=>{if(!v)throw Error(label);},reject=async f=>{try{await f();return false;}catch{return true;}};
  const campaign='bc-quota',a=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
  const req=id=>({kind:'end-turn',epoch:a.ticket.epoch,checkpointId:id,expectedParent:a.consolidated.checkpointId,expectedGeneration:a.consolidated.generation,proceduresComplete:true,effectsResolved:true});
  const apply=async id=>{const p=a.plan('uid',{id,epoch:a.ticket.epoch,kind:'PING'}).plan;await a.promote(p);};
  await apply('one');await a.saveBoundary(req('cp1'));await apply('two');
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  const read=()=>new Promise((ok,fail)=>{const tx=db.transaction('authority'),r=tx.objectStore('authority').get(campaign);r.onsuccess=()=>ok(JSON.stringify(r.result));r.onerror=()=>fail(r.error);});
  const before=await read(),r=req('cp2'),original=IDBObjectStore.prototype.put;
  let quota=false,abort=false;
  IDBObjectStore.prototype.put=function(...args){throw new DOMException('Injected quota failure','QuotaExceededError');};
  try{await a.saveBoundary(r);}catch(e){quota=e instanceof RetrySave&&e.cause?.name==='QuotaExceededError';}finally{IDBObjectStore.prototype.put=original;}
  const pending=a.pendingCheckpoint;
  check(quota&&pending?.checkpointId==='cp2'&&a.active&&a.saveBlocked&&await read()===before,'quota preservation');
  check(Object.isFrozen(pending)&&a.consolidated.checkpointId==='cp1','immutable pending');
  check(await reject(()=>a.plan('uid',{id:'three',epoch:a.ticket.epoch,kind:'PING'})),'new action blocked');
  check(await reject(()=>a.saveBoundary({...r,checkpointId:'different'})),'different save blocked');
  IDBObjectStore.prototype.put=function(...args){const q=original.apply(this,args);q.addEventListener('success',()=>this.transaction.abort(),{once:true});return q;};
  try{await a.saveBoundary(r);}catch(e){abort=e instanceof RetrySave;}finally{IDBObjectStore.prototype.put=original;}
  check(abort&&a.pendingCheckpoint===pending&&await read()===before,'atomic abort preserves both');
  const cp=await a.saveBoundary(r);
  check(cp===pending&&cp.pingTotal===2&&!a.saveBlocked&&a.snapshot.session.accepted.length===2,'exact immutable retry');
  const after=JSON.parse(await read());check(JSON.parse(after.proof).checkpointId==='cp2'&&JSON.parse(after.archive.previous).checkpointId==='cp1','rotated copies');
  db.close();await a.close();
  return{quota,abort,unchangedOnFailure:true,exactCandidate:true,total:cp.pingTotal};
 });
 assert.deepEqual(result,{quota:true,abort:true,unchangedOnFailure:true,exactCandidate:true,total:2});console.log('F0EBC abort '+JSON.stringify(result));
});
test('F0EBC explicit fallback to previous copy and rebuild redundancy without overwriting healthy copy',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {LocalAuthority,FallbackRequired,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const check=(v,label)=>{if(!v)throw Error(label);},reject=async f=>{try{await f();return false;}catch{return true;}};
  const campaign='bc-fallback',a=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
  const save=async(x,id)=>{const p=x.plan('u',{id,epoch:x.ticket.epoch,kind:'PING'}).plan;await x.promote(p);return x.saveBoundary({kind:'end-turn',epoch:x.ticket.epoch,checkpointId:id,expectedParent:x.consolidated.checkpointId,expectedGeneration:x.consolidated.generation,proceduresComplete:true,effectsResolved:true});};
  await save(a,'cp1');const obsolete={kind:'end-turn',epoch:a.ticket.epoch,checkpointId:'cp2',expectedParent:'cp1',expectedGeneration:1,proceduresComplete:true,effectsResolved:true};await save(a,'cp2');await a.close();
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  const access=fn=>new Promise((ok,fail)=>{const tx=db.transaction('authority','readwrite'),s=tx.objectStore('authority'),q=s.get(campaign);let value;q.onsuccess=()=>{value=q.result;if(fn)s.put(fn(value));};tx.oncomplete=()=>ok(value);tx.onabort=()=>fail(tx.error);});
  const original=await access();await access(m=>({...m,proof:null}));const damaged=JSON.stringify(await access());
  let choice;try{await LocalAuthority.open(campaign);}catch(e){if(e instanceof FallbackRequired)choice=e.choice;else throw e;}
  check(choice?.checkpointId==='cp1'&&JSON.stringify(await access())===damaged,'no implicit fallback');
  check(await reject(()=>LocalAuthority.open(campaign,undefined,{...choice,digest:'0'.repeat(64)}))&&JSON.stringify(await access())===damaged,'wrong consent');
  const b=await LocalAuthority.open(campaign,undefined,choice);
  check(b.archiveStatus==='fallback'&&b.consolidated.pingTotal===1&&b.consolidated.checkpointId==='cp1','explicit valid copy');
  check(await reject(()=>b.saveBoundary(obsolete)),'old epoch save after rollback');
  const adopted=await access();check(adopted.proof===original.archive.previous&&adopted.archive.previous===null,'healthy copy preserved');
  const cp=await save(b,'replacement');const repaired=await access();check(cp.pingTotal===2&&repaired.archive.previous===original.archive.previous,'rebuild');
  await b.close();db.close();
  return{offered:choice.checkpointId,explicit:true,preserved:true,current:cp.checkpointId,total:cp.pingTotal};
 });
 assert.deepEqual(result,{offered:'cp1',explicit:true,preserved:true,current:'replacement',total:2});console.log('F0EBC fallback '+JSON.stringify(result));
});
test('F0EBC degraded backup, E-A migration, two invalid copies, future schemas and conflicting lineage',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {LocalAuthority,LOCAL_DB}=await import('/saves/local-authority.js'),{genesis,successor}=await import('/saves/persistent.js');
  const check=(v,label)=>{if(!v)throw Error(label);},reject=async f=>{try{await f();return false;}catch{return true;}};
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('authority',{keyPath:'campaignId'});r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  const access=(campaign,fn)=>new Promise((ok,fail)=>{const tx=db.transaction('authority','readwrite'),s=tx.objectStore('authority'),q=s.get(campaign);let value;q.onsuccess=()=>{value=q.result;if(fn)s.put(fn(value));};tx.oncomplete=()=>ok(value);tx.onabort=()=>fail(tx.error);});
  const save=(x,id)=>x.saveBoundary({kind:'administrative',epoch:x.ticket.epoch,checkpointId:id,expectedParent:x.consolidated.checkpointId,expectedGeneration:x.consolidated.generation,proceduresComplete:true,effectsResolved:true});
  const outcomes=[];
  try{
   for(const mode of ['degraded','legacy','both-invalid','future-current','future-previous','lineage','foreign']){
    const a=await LocalAuthority.open(mode,await genesis(mode,'root'));await save(a,'cp1');await a.close();
    const foreign=await genesis('different','foreign'),other=await genesis(mode,'different-root');
    await access(mode,m=>{
     if(mode==='legacy'){const {archive,...old}=m;return old;}
     if(mode==='degraded')return {...m,archive:{...m.archive,previous:'{'}};
     if(mode==='both-invalid')return {...m,proof:'{',archive:{...m.archive,previous:'{'}};
     if(mode==='future-current')return {...m,proof:'{"schema":4}'};
     if(mode==='future-previous')return {...m,archive:{...m.archive,previous:'{"schema":4}'}};
     return {...m,archive:{...m.archive,previous:JSON.stringify(mode==='foreign'?foreign:other)}};
    });
    const before=await access(mode);
    if(mode==='legacy'||mode==='degraded'){
      const b=await LocalAuthority.open(mode);check(b.archiveStatus==='degraded'&&b.consolidated.checkpointId==='cp1','degraded adoption');
      await save(b,'cp2');const after=await access(mode);check(after.archive.previous===before.proof&&b.archiveStatus==='healthy','valid current retained');await b.close();
    }else{
      check(await reject(()=>LocalAuthority.open(mode)),'unsafe opening '+mode);
      check(JSON.stringify(await access(mode))===JSON.stringify(before),'no write '+mode);
    }
    outcomes.push(mode);
   }
  }finally{db.close();}
  return outcomes;
 });
 assert.deepEqual(result,['degraded','legacy','both-invalid','future-current','future-previous','lineage','foreign']);console.log('F0EBC compatibility '+JSON.stringify(result));
});
test('F0EBC actual committed write with lost confirmation reconciles same candidate, no second commit',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {LocalAuthority}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const check=(v,label)=>{if(!v)throw Error(label);};
  const a=await LocalAuthority.open('bc-lost',await genesis('bc-lost','root'));
  const p=a.plan('uid',{id:'one',epoch:a.ticket.epoch,kind:'PING'}).plan;await a.promote(p);
  const r={kind:'end-turn',epoch:a.ticket.epoch,checkpointId:'cp1',expectedParent:'root',expectedGeneration:0,proceduresComplete:true,effectsResolved:true};
  const native=IDBDatabase.prototype.transaction,put=IDBObjectStore.prototype.put;let injected=false,writes=0;
  IDBObjectStore.prototype.put=function(...args){writes++;return put.apply(this,args);};
  IDBDatabase.prototype.transaction=function(...args){
   const tx=native.apply(this,args);
   if(!injected&&args[0]==='authority'&&args[1]==='readwrite'){
    tx.addEventListener('complete',()=>{
      injected=true;
      // The browser transaction genuinely completed; simulate lost/negative delivery
      // of that confirmation to the application, not a rollback of the commit.
      const onabort=tx.onabort;tx.oncomplete=null;
      onabort?.call(tx,new Event('abort'));
    },{once:true});
   }
   return tx;
  };
  let cp;
  try{
   cp=await a.saveBoundary(r);check(injected&&a.active&&cp.pingTotal===1&&cp.generation===1,'reconciliation');
   check(await a.saveBoundary(r)===cp&&writes===1,'one physical put');
  }finally{IDBDatabase.prototype.transaction=native;IDBObjectStore.prototype.put=put;}
  await a.close();
  return{injected,writes,total:cp.pingTotal,generation:cp.generation};
 });
 assert.deepEqual(result,{injected:true,writes:1,total:1,generation:1});console.log('F0EBC lost-confirmation '+JSON.stringify(result));
});
test('F0EBC unavailable post-commit readback blocks authority and retains committed copies',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {LocalAuthority}=await import('/saves/local-authority.js'),{genesis}=await import('/saves/persistent.js');
  const campaign='bc-readback',a=await LocalAuthority.open(campaign,await genesis(campaign,'root'));
  const p=a.plan('uid',{id:'one',epoch:a.ticket.epoch,kind:'PING'}).plan;await a.promote(p);
  const native=IDBDatabase.prototype.transaction;let txs=0,failed=false;
  IDBDatabase.prototype.transaction=function(...args){if(args[0]==='authority'&&args[1]==='readwrite'&&++txs===2)throw new DOMException('Injected readback outage','InvalidStateError');return native.apply(this,args);};
  try{await a.saveBoundary({kind:'end-turn',epoch:a.ticket.epoch,checkpointId:'cp1',expectedParent:'root',expectedGeneration:0,proceduresComplete:true,effectsResolved:true});}catch{failed=true;}finally{IDBDatabase.prototype.transaction=native;}
  await a.close();
  if(!failed||a.active||!a.saveBlocked)throw Error('unverified promotion');
  const b=await LocalAuthority.open(campaign);
  if(b.consolidated.checkpointId!=='cp1'||b.consolidated.pingTotal!==1||b.archiveStatus!=='healthy')throw Error('committed copies lost');
  const outcome={failed,transactions:txs,checkpoint:b.consolidated.checkpointId,total:b.consolidated.pingTotal,status:b.archiveStatus};await b.close();return outcome;
 });
 assert.deepEqual(result,{failed:true,transactions:2,checkpoint:'cp1',total:1,status:'healthy'});console.log('F0EBC readback '+JSON.stringify(result));
});

test('F0EDE backup JSON consolidated only, preview, import and healthy replacement fallback',{timeout:60000},async()=>{
 const result=await runBC(async()=>{
  const {prepareRoster,verifyRecovery}=await import('/saves/recovery.js'),{LocalAuthority,FallbackRequired,LOCAL_DB}=await import('/saves/local-authority.js'),{exportBackup,previewBackup,importBackup}=await import('/saves/backup.js');
  const check=(v,l)=>{if(!v)throw Error(l);},reject=async fn=>{try{await fn();return false;}catch{return true;}};
  const {checkpoint,codes}=await prepareRoster('de-backup',['A','B','C']);
  const a=await LocalAuthority.open(checkpoint.campaignId,checkpoint);
  const request=id=>({kind:'end-turn',epoch:a.ticket.epoch,checkpointId:id,expectedParent:a.consolidated.checkpointId,expectedGeneration:a.consolidated.generation,proceduresComplete:true,effectsResolved:true});
  const ping=async id=>{const p=a.plan('uid',{id,epoch:a.ticket.epoch,kind:'PING'}).plan;await a.promote(p);};
  await ping('one');await a.saveBoundary(request('cp1'));
  const backup=await exportBackup(a),preview=await previewBackup(backup.json);
  await ping('two');check((await exportBackup(a)).json===backup.json,'no intermediate export');
  check(preview.pingTotal===1&&preview.players===3&&!JSON.stringify(preview).includes('verifier')&&!backup.json.includes(codes[0].code)&&!backup.json.includes('uid')&&!backup.json.includes(a.ticket.epoch),'privacy');
  check(await verifyRecovery(checkpoint,codes[0].playerId,codes[0].code)&&!await verifyRecovery(checkpoint,codes[1].playerId,codes[0].code),'code context');
  await a.saveBoundary(request('cp2'));await a.close();
  check(await reject(()=>importBackup(backup.json,{...preview,digest:'0'.repeat(64)},true)),'preview tamper');
  check(await reject(()=>importBackup(backup.json,preview,false)),'overwrite confirmation');
  check(await reject(()=>previewBackup(backup.json.replace('"pingTotal":1','"pingTotal":9'))),'digest');
  const b=await importBackup(backup.json,preview,true);
  check(b.consolidated.pingTotal===1&&b.snapshot.session.counter===0&&b.consolidated.players[0].playerId===codes[0].playerId,'restore');
  await b.close();
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open(LOCAL_DB,1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  await new Promise((ok,fail)=>{const tx=db.transaction('authority','readwrite'),s=tx.objectStore('authority'),q=s.get('de-backup');q.onsuccess=()=>{if(JSON.parse(q.result.archive.previous).checkpointId!=='cp2'||!q.result.archive.detached){tx.abort();return;}s.put({...q.result,proof:'{'});};tx.oncomplete=ok;tx.onabort=()=>fail(tx.error);});db.close();
  let choice;try{await LocalAuthority.open('de-backup');}catch(e){if(e instanceof FallbackRequired)choice=e.choice;else throw e;}
  check(choice?.checkpointId==='cp2','preserved newer healthy copy');
  const restored=await LocalAuthority.open('de-backup',undefined,choice);check(restored.consolidated.pingTotal===2,'fallback preserved effects');await restored.close();
  // External backup in a separate campaign archive (simulate absent storage without importing UID).
  const newSeed=(await prepareRoster('de-external',['A','B','C'])).checkpoint;
  const json=JSON.stringify(newSeed),p=await previewBackup(json),fresh=await importBackup(json,p);
  check(fresh.consolidated.digest===newSeed.digest,'external import');await fresh.close();
  return{exported:1,retained:2,stablePlayers:3,external:true};
 });
 assert.deepEqual(result,{exported:1,retained:2,stablePlayers:3,external:true});console.log('F0EDE backup '+JSON.stringify(result));
});
test('F0EDE real SDK session, pause, seat replacement, checkpoint and cold restore with remote fence',{timeout:120000},async()=>{
 const result=await runBC(async()=>{
  const {openEmulator}=await import('/network/firebase-sdk.mjs'),{ManagedSession}=await import('/network/managed-session.js'),{PhoneReadiness}=await import('/network/readiness.js'),{requestJoin}=await import('/network/rooms.js'),{prepareRoster}=await import('/saves/recovery.js'),{LocalAuthority}=await import('/saves/local-authority.js');
  const transports=[],ready=[],phases=[];let m,a;
  const check=(v,l)=>{if(!v)throw Error(l);},reject=async f=>{try{await f();return false;}catch{return true;}};
  const until=async(fn,l)=>{const end=Date.now()+22000;while(!await fn()){if(Date.now()>end)throw Error('Timeout '+l+' '+JSON.stringify(phases.slice(-4)));await new Promise(ok=>setTimeout(ok,25));}};
  const open=async()=>{const t=await openEmulator();transports.push(t);return t;};
  const attach=async(t,seat,code)=>{t.connection(true);await requestJoin(t,m.code,'Player');await m.recover(t.uid,seat,code);const p=new PhoneReadiness(t,m.code,seat,async()=>true,()=>{},()=>{});ready.push(p);p.start();return p;};
  const send=async(t,p,id,epoch=m.authority.ticket.epoch)=>{
   check(p.canSend,'phone not ready');
   await t.update('rooms/'+m.code,{['commands/'+t.uid+'/'+id]:{id,epoch,kind:'PING'},['submissionFences/'+t.uid+'/'+id]:p.generation});
  };
  try{
   const owner=await open(),clients=await Promise.all([open(),open(),open()]),replacement=await open(),intruder=await open();
   const seed=await prepareRoster('de-'+crypto.randomUUID(),['A','B','C']);
   a=await LocalAuthority.open(seed.checkpoint.campaignId,seed.checkpoint);
   m=await ManagedSession.open(owner,a,(phase,_t,detail)=>phases.push({phase,detail}),8000);
   const oldRoom=m.code,oldEpoch=a.ticket.epoch;
   const phones=[];
   for(let i=0;i<3;i++){const c=seed.codes[i];phones.push(await attach(clients[i],c.playerId,c.code));}
   await requestJoin(intruder,m.code,'Intruder');
   check(await reject(()=>m.recover(intruder.uid,seed.codes[0].playerId,seed.codes[1].code)),'wrong code');
   check(await owner.readServer('rooms/'+m.code+'/members/'+intruder.uid)===null,'no wrong binding');
   await until(()=>!!m.presence.current,'tablet presence');await m.begin();await until(()=>m.session.phase==='active'&&phones.every(p=>p.canSend),'first active');
   await send(clients[0],phones[0],'first');await until(()=>m.cumulative===1&&m.sequencer.snapshot.counter===1,'first effect');
   phones[1].availability(false);await until(()=>m.session.phase==='suspended','pause');check(m.cumulative===1&&a.ticket.epoch===oldEpoch,'RAM preserved');
   phones[1].availability(true);await until(()=>m.session.phase==='active'&&phones.every(p=>p.canSend),'same epoch resume');
   const cp=await m.checkpoint('end-turn','saved',true);check(cp.pingTotal===1,'saved');
   await until(()=>m.session.phase==='active'&&phones.every(p=>p.canSend),'after save');
   const seat=seed.codes[0];const newPhone=await attach(replacement,seat.playerId,seat.code);
   await until(()=>m.session.phase==='active'&&newPhone.canSend&&phones[1].canSend&&phones[2].canSend,'replacement resume');
   check(await owner.readServer('rooms/'+oldRoom+'/members/'+clients[0].uid)===null&&await owner.readServer('rooms/'+oldRoom+'/players/'+seat.playerId)===replacement.uid,'atomic binding');
   check(await reject(()=>clients[0].readServer('rooms/'+oldRoom+'/private/'+clients[0].uid)),'old member private denied');
   await send(replacement,newPhone,'first');await until(async()=>{const r=await owner.readServer('rooms/'+oldRoom+'/receipts/'+replacement.uid+'/first');return r?.status==='rejected';},'stable dedup');
   check(m.cumulative===1,'no duplicate across binding');
   await send(replacement,newPhone,'second');await until(()=>m.cumulative===2&&m.sequencer.snapshot.counter===2,'unsaved effect');
   await m.close();ready.forEach(p=>p.close());
   a=await LocalAuthority.open(seed.checkpoint.campaignId);check(a.snapshot.anchor===1&&a.snapshot.session.counter===0,'cold saved effects');
   m=await ManagedSession.open(owner,a,(phase,_t,detail)=>phases.push({phase,detail}),8000);
   check(m.code!==oldRoom&&a.ticket.epoch!==oldEpoch&&m.cumulative===1,'new epoch and room');
   check(await reject(()=>clients[1].readServer('rooms/'+oldRoom+'/public'))&&await reject(()=>owner.readServer('rooms/'+oldRoom+'/public')),'obsolete room read fenced');
   check(await reject(()=>owner.write('rooms/'+oldRoom+'/public',{epoch:oldEpoch,counter:3})),'obsolete owner write fenced');
   check(await reject(()=>intruder.readServer('campaignSessions/'+seed.checkpoint.campaignId)),'registry private');
   const fresh=[];
   for(let i=0;i<3;i++){const c=seed.codes[i];fresh.push(await attach(i===0?replacement:clients[i],c.playerId,c.code));}
   await until(()=>!!m.presence.current,'new tablet presence');await m.begin();await until(()=>m.session.phase==='active'&&fresh.every(p=>p.canSend),'new active');
   check(await reject(()=>send(replacement,fresh[0],'old-epoch',oldEpoch)),'old epoch write denied');
   await send(replacement,fresh[0],'first');await until(()=>m.cumulative===2&&m.sequencer.snapshot.counter===1,'new epoch single effect');
   check(await reject(()=>send(replacement,fresh[0],'first')),'same epoch replay denied');
   const final=await m.checkpoint('end-turn','saved2',true);
   check(final.pingTotal===2&&final.players.every((p,i)=>p.playerId===seed.codes[i].playerId),'final effects and identity');
   await m.close();
   a=await LocalAuthority.open(seed.checkpoint.campaignId);
   check(await reject(()=>ManagedSession.open(intruder,a))&&!a.active,'different remote owner blocked');
   return{saved:1,unsavedRolledBack:true,stableReplacement:true,oldRoomDenied:true,oldEpochDenied:true,total:2,technical:1,remoteTakeoverDenied:true};
  }finally{await m?.close();await a?.close();ready.forEach(p=>p.close());await Promise.all(transports.map(t=>t.close()));}
 });
 assert.deepEqual(result,{saved:1,unsavedRolledBack:true,stableReplacement:true,oldRoomDenied:true,oldEpochDenied:true,total:2,technical:1,remoteTakeoverDenied:true});console.log('F0EDE SDK '+JSON.stringify(result));
});
test('F0EDE tablet route renders and exposes only private delivery one code at a time',{timeout:30000},async()=>{
 const ctx=await browser.newContext(),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(origin+'/tablet-campaign.html');await page.locator('#names').fill('A\nB\nC');await page.locator('#new-campaign').click();
  await page.locator('#code-dialog').waitFor({state:'visible'});const first=await page.locator('#personal-code').textContent();assert.match(first,/^[a-f0-9]{32}$/);
  await page.locator('#code-delivered').click();const second=await page.locator('#personal-code').textContent();assert.notEqual(first,second);
  assert.equal((await page.locator('body').textContent()).includes(first),false);
  await page.locator('#code-delivered').click();await page.locator('#code-delivered').click();
  await page.waitForFunction(()=>!document.querySelector('#export-backup').disabled);
  assert.equal(await page.locator('#personal-code').textContent(),'');assert.equal(await page.locator('#stable-player option').count(),3);
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();}
});
