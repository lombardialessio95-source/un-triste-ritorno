import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {chromium,devices,webkit} from 'playwright';

async function checkPhoneFullscreen(engine,modes,contextOptions={},launchOptions={}){
 const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
 const server=createServer(async(req,res)=>{
  try{
   const f=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!f.startsWith(root+sep))return res.writeHead(404).end();
   const data=await readFile(f);res.writeHead(200,{'Content-Type':types[extname(f)]??'application/octet-stream'}).end(data);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await engine.launch(launchOptions);
  for(const mode of modes){
   const c=await browser.newContext({viewport:{width:390,height:844},...contextOptions,serviceWorkers:'block'});
   const blocked=[];
   console.log(`Fullscreen scenario: ${mode}`);
   await c.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin&&!u.pathname.endsWith('/firebase-sdk.mjs'))return r.continue();
    blocked.push(u.pathname);return r.abort();
   });
   await c.addInitScript(mode=>{
    if(mode.startsWith('iphone'))Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/605.1.15'});
    if(mode==='iphone-standalone')Object.defineProperty(navigator,'standalone',{value:true});
    if(['unsupported','iphone','iphone-standalone'].includes(mode))Object.defineProperty(document,'fullscreenEnabled',{value:false});
    if(mode==='iphone-denied')Object.defineProperty(Element.prototype,'requestFullscreen',{value:()=>Promise.reject(new Error('unsupported'))});
   },mode);
   const p=await c.newPage(),errors=[];p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push(e.message));
   await p.goto(origin+'/game-phone.html');
   assert.equal(await p.getByRole('textbox',{name:'Link d’invito'}).isVisible(),true);
   if(mode==='iphone-standalone'){
    const active=p.getByRole('button',{name:'Modalità app attiva',exact:true});
    await active.waitFor();
    assert.equal(await active.isEnabled(),false);
    assert.equal(await active.getAttribute('aria-pressed'),'true');
    const field=p.getByRole('textbox',{name:'Link d’invito'});
    await field.fill('https://example.invalid/game-phone.html#invito='+'a'.repeat(32));
    await p.getByRole('button',{name:'Apri l’invito',exact:true}).click();
    assert.match(await p.locator('#status').textContent(),/Incolla il link completo/);
    assert.equal(p.url(),origin+'/game-phone.html');
   }else{
    await p.getByRole('button',{name:'Schermo intero',exact:true}).click();
   }
   if(mode==='native'){
    const leave=p.getByRole('button',{name:'Esci dallo schermo intero',exact:true});
    await leave.waitFor({state:'visible'});
    assert.equal(await p.evaluate(()=>document.fullscreenElement===document.documentElement),true);
    await leave.click();
    await p.getByRole('button',{name:'Schermo intero',exact:true}).waitFor();
    assert.equal(await p.evaluate(()=>document.fullscreenElement),null);
   }else if(mode!=='iphone-standalone'){
    await p.locator('#phone-fullscreen-message').waitFor({state:'visible'});
    assert.match(await p.locator('#phone-fullscreen-message').textContent(),/Puoi giocare lo stesso/);
    if(mode.startsWith('iphone'))assert.match(await p.locator('#phone-fullscreen-message').textContent(),/Aggiungi alla schermata Home.*link d’invito/);
    if(engine===webkit&&mode==='iphone'&&process.env.POST26_IOS_SHOT)await p.screenshot({path:process.env.POST26_IOS_SHOT});
   }
   assert.match(await p.locator('#invite-hint').textContent(),/Apri il link/);
   assert.equal(await p.locator('#join').isVisible(),false);
   assert.equal(await p.locator('#join').isEnabled(),true);
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
   await c.close();
  }
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
}

test('phone fullscreen is reversible and leaves the invitation and form untouched',{timeout:30000},async()=>{
 await checkPhoneFullscreen(chromium,['native','unsupported','iphone','iphone-standalone','iphone-denied'],{},process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
});
test('WebKit iPhone profile preserves the phone entry point with and without standalone mode',
 {timeout:30000,skip:process.env.POST26_WEBKIT!=='1'},async()=>{
 // Desktop WebKit emulation does not model the iPhone system UI: set the
 // relevant feature flags explicitly and exercise our application's behavior.
 await checkPhoneFullscreen(webkit,['iphone','iphone-standalone'],devices['iPhone 13']);
});
