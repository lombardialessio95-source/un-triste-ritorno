import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {createCampaign,downloadCampaign} from './post-a-helpers.mjs';

test('POST-05: short codes, twelve real SDK connections and legacy backup recovery',{timeout:240000},async(t)=>{
 const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
 const server=createServer(async(req,res)=>{
  try{
   const file=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!file.startsWith(root+sep))return res.writeHead(404).end();
   const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 const errors=[];
 const wait=async(fn,label)=>{const deadline=Date.now()+30000;while(!await fn()){if(Date.now()>deadline)throw Error('Timeout: '+label+' '+JSON.stringify(errors));await new Promise(ok=>setTimeout(ok,100));}};
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const context=async(viewport)=>{
   const c=await browser.newContext({viewport,acceptDownloads:true,serviceWorkers:'block'});
   const local=url=>{const u=new URL(url);return u.hostname==='127.0.0.1'&&[String(server.address().port),'9000','9099'].includes(u.port);};
   await c.route('**/*',r=>local(r.request().url())?r.continue():r.abort());
   await c.routeWebSocket(/.*/,w=>{if(local(w.url()))w.connectToServer();else w.close();});
   return c;
  };
  const page=async(c,path)=>{const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(new URL(path,origin).href);return p;};
  const tabletContext=await context({width:900,height:600});
  await tabletContext.addInitScript(()=>{
   Object.defineProperty(navigator,'share',{value:undefined,configurable:true});
   Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});
  });
  const tablet=await page(tabletContext,'/game-tablet.html'),names=Array.from({length:12},(_,i)=>'Giocatore '+(i+1));
  assert.equal(await tablet.locator('#session-panel').isVisible(),false);
  await tablet.setViewportSize({width:320,height:640});
  assert.equal(await tablet.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const minHeight=await tablet.getByRole('button',{name:'Nuova campagna'}).evaluate(e=>e.getBoundingClientRect().height);
  assert.ok(minHeight>=48);
  await tablet.getByRole('button',{name:'Schermo intero',exact:true}).click();
  await wait(async()=>await tablet.evaluate(()=>!!document.fullscreenElement)||await tablet.locator('#tablet-fullscreen-message').isVisible(),'fullscreen or browser warning');
  const fullscreen=await tablet.evaluate(()=>!!document.fullscreenElement);
  t.diagnostic(fullscreen?'Fullscreen Chromium native enter/exit':'Chromium fullscreen unavailable; visible fallback');
  if(fullscreen){
   await tablet.getByRole('button',{name:'Esci dallo schermo intero',exact:true}).click();
   await wait(()=>tablet.evaluate(()=>!document.fullscreenElement),'exit fullscreen');
  }
  const codes=await createCampaign(tablet,'Dodici verso casa',names,{validate:true});
  await wait(async()=>/^[A-F0-9]{16}$/.test(await tablet.locator('#managed-room').textContent()),'room created automatically');
  assert.equal(await tablet.locator('#code-dialog').count(),0);
  assert.notEqual(await tablet.locator('#recovery-code').getAttribute('type'),'password');
  assert.equal(await tablet.locator('#lobby-names li').count(),12);
  assert.match(await tablet.locator('#lobby-names').textContent(),/Manca/);
  assert.equal(await tablet.locator('#begin-managed').isEnabled(),false);
  await tablet.getByRole('button',{name:'Condividi invito'}).click();
  await tablet.locator('#invite-link').waitFor({state:'visible'});
  const href=await tablet.locator('#invite-link').inputValue(),url=new URL(href),room=await tablet.locator('#managed-room').textContent();
  assert.equal(url.pathname,'/game-phone.html');assert.equal(url.search,'');assert.equal(url.hash,'#stanza='+room);
  for(const code of codes)assert.equal(href.includes(code),false);
  const phones=await Promise.all(names.map(async name=>{
   const p=await page(await context({width:390,height:844}),href);
   assert.equal(await p.locator('#room').inputValue(),room);assert.equal(await p.locator('#surface').isVisible(),false);
   await p.locator('#name').fill(name);await p.locator('#join').click();return p;
  }));
  assert.equal(await tablet.locator('#begin-managed').isEnabled(),false);
  await tablet.locator('#confirm-phone summary').click();
  for(const [i,name] of names.entries()){
   await wait(()=>tablet.locator('#pending-player option').evaluateAll((o,n)=>o.some(x=>x.textContent===n),name),'join request');
   await tablet.locator('#pending-player').selectOption({label:name});
   assert.equal(await tablet.locator('#stable-player option:checked').textContent(),name);
   if(i===0){
    await tablet.locator('#recovery-code').fill(codes[1]);await tablet.locator('#recover-seat').click();
    await wait(async()=>(await tablet.locator('#campaign-status').textContent()).includes('Non riesco a confermare'),'wrong personal code denied');
    assert.equal(await phones[0].locator('#surface').isVisible(),false);
   }
   await tablet.locator('#recovery-code').fill(codes[i]);await tablet.locator('#recover-seat').click();
   await wait(async()=>await phones[i].locator('#surface').isVisible(),'phone approved');
  }
  await tablet.locator('#begin-managed').click({timeout:30000});
  await wait(async()=>(await Promise.all(phones.map(p=>p.locator('#surface').getAttribute('data-ready')))).every(x=>x==='true'),'twelve terminal barrier');
  const current=JSON.parse(await readFile(await downloadCampaign(tablet),'utf8'));
  assert.equal(current.players.length,12);assert.equal(current.domain.snapshot.campaignLabel.name,'Dodici verso casa');
  assert.equal(codes.some(code=>JSON.stringify(current).includes(code)),false);
  // Generate an older schema-4 backup without the optional display metadata.
  const legacy=await tablet.evaluate(async()=>{
   const {prepareGame}=await import('/game/f5/session-port.js');
   return prepareGame(['Uno','Due','Tre']);
  });
  const old=legacy.checkpoint;
  assert.match(legacy.codes[0].code,/^[a-f0-9]{32}$/);
  await tablet.reload();await tablet.locator('#choose-import').click();
  tablet.on('dialog',d=>d.accept());
  await tablet.locator('#backup-file').setInputFiles({name:'compatibile.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(old))});
  await tablet.locator('#import-backup').click();
  await wait(async()=>/^[A-F0-9]{16}$/.test(await tablet.locator('#managed-room').textContent()),'old backup restored');
  assert.deepEqual(JSON.parse(await readFile(await downloadCampaign(tablet),'utf8')),old);
  await tablet.locator('#back-campaigns').click();
  await tablet.getByRole('radio',{name:/Campagna senza nome/}).waitFor();
  await tablet.getByRole('radio',{name:/Dodici verso casa/}).waitFor();
  await tablet.getByRole('radio',{name:/Campagna senza nome/}).check();
  await tablet.locator('#open-campaign').click();
  await wait(async()=>/^[A-F0-9]{16}$/.test(await tablet.locator('#managed-room').textContent()),'old archive reopened');
  assert.deepEqual(JSON.parse(await readFile(await downloadCampaign(tablet),'utf8')),old);
  const oldRoom=await tablet.locator('#managed-room').textContent();
  const oldPhone=await page(await context({width:390,height:844}),'/game-phone.html#stanza='+oldRoom);
  await oldPhone.locator('#name').fill('Uno');await oldPhone.locator('#join').click();
  await tablet.locator('#confirm-phone summary').click();
  await tablet.locator('#pending-player').selectOption({label:'Uno'});
  await tablet.locator('#recovery-code').fill(legacy.codes[0].code);
  await tablet.locator('#recover-seat').click();
  await wait(()=>oldPhone.locator('#surface').isVisible(),'preserved legacy code links a phone');
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
