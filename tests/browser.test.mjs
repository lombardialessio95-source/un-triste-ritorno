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
      await page.getByRole('link',{name:'Tablet'}).click();
      await page.waitForFunction(()=>document.querySelector('#state').textContent.includes('counter'));
      const before=JSON.parse(await page.locator('#state').textContent());assert.equal(before.counter,0);
      await page.locator('#ping').click();
      const state=JSON.parse(await page.locator('#state').textContent());assert.equal(state.counter,1);assert.equal(state.epoch,before.epoch);
      await page.locator('#snapshot').click();
      const save=JSON.parse(await page.locator('#json').textContent());assert.equal(save.counter,1);assert.equal(save.epoch,state.epoch);assert.equal(save.schema,1);assert.equal(save.accepted.length,1);
      const checkLayout=async()=>{const v=await page.evaluate(()=>({bg:getComputedStyle(document.documentElement).backgroundColor,width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.equal(v.bg,'rgb(0, 0, 0)');assert.ok(v.width<=v.viewport);};
      await checkLayout();
      await page.getByRole('link',{name:'Menu'}).click();await page.getByRole('link',{name:'Telefono'}).click();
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

test('F0BT-E02 diagnostic original UI resumes after delayed transport and pagehide',{timeout:30000},async()=>{
 for(const role of ['tablet','phone']){
  const ctx=await browser.newContext(),page=await ctx.newPage();
  try{
   await page.route('**/network/firebase-sdk.mjs',route=>route.fulfill({contentType:'text/javascript',body:`
     export async function openEmulator(){
       const h=globalThis.diag;h.calls.push('open');
       await new Promise(resolve=>h.release=resolve);
       return {uid:'diag-uid',write:async()=>{h.calls.push('write')},read:async()=>null,update:async()=>{},subscribe:()=>{h.calls.push('subscribe');return ()=>h.calls.push('unsubscribe')},close:async()=>{h.calls.push('close')}};
     }`}));
   await page.goto(origin+'/'+role+'.html');
   await page.evaluate(()=>{globalThis.diag={calls:[]}});
   if(role==='phone'){await page.locator('#join-code').fill('0123456789ABCDEF');await page.locator('#player-name').fill('Alex');}
   await page.locator(role==='tablet'?'#create-room':'#join-room').click();
   await page.waitForFunction(()=>typeof globalThis.diag.release==='function');
   await page.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));globalThis.diag.release()});
   await page.waitForFunction(()=>globalThis.diag.calls.includes('subscribe'));
   const calls=await page.evaluate(()=>globalThis.diag.calls);
   assert.ok(calls.includes('write'));assert.ok(!calls.includes('close'));
   console.log('F0BT-E02 ORIGINAL '+JSON.stringify({role,calls}));
  }finally{await ctx.close();}
 }
});
