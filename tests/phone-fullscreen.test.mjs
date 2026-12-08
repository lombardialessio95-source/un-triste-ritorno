import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {chromium} from 'playwright';

test('phone fullscreen is reversible and leaves the invitation and form untouched',{timeout:30000},async()=>{
 const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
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
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  for(const supported of [true,false]){
   const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
   const blocked=[];
   await c.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin&&!u.pathname.endsWith('/firebase-sdk.mjs'))return r.continue();
    blocked.push(u.pathname);return r.abort();
   });
   if(!supported)await c.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false}));
   const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.goto(origin+'/game-phone.html#stanza=ABCDEF0123456789');
   await p.locator('#name').fill('Giocatore di prova');
   await p.getByRole('button',{name:'Schermo intero',exact:true}).click();
   if(supported){
    const leave=p.getByRole('button',{name:'Esci dallo schermo intero',exact:true});
    await leave.waitFor({state:'visible'});
    assert.equal(await p.evaluate(()=>document.fullscreenElement===document.documentElement),true);
    await leave.click();
    await p.getByRole('button',{name:'Schermo intero',exact:true}).waitFor();
    assert.equal(await p.evaluate(()=>document.fullscreenElement),null);
   }else{
    await p.locator('#phone-fullscreen-message').waitFor({state:'visible'});
    assert.match(await p.locator('#phone-fullscreen-message').textContent(),/Puoi giocare lo stesso/);
   }
   assert.equal(await p.locator('#room').inputValue(),'ABCDEF0123456789');
   assert.equal(await p.locator('#name').inputValue(),'Giocatore di prova');
   assert.equal(await p.locator('#join').isEnabled(),true);
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
   await c.close();
  }
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
