import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {store} from '../scripts/lan/lan-store.js';
test('Solo il dispositivo autorizzato legge la scheda privata',async()=>{
 const create=store(),tablet=create(),a=create('test'),b=create('test');
 await tablet.write('campaignInvites/test/entry',{room:'a'});
 await tablet.write('rooms/a',{members:{[a.uid]:true,[b.uid]:true},gamePrivate:{[a.uid]:'riservato'}});
 const path='rooms/a/gamePrivate/'+a.uid;
 assert.equal(await a.read(path),'riservato');
 await assert.rejects(b.read(path));
 await assert.rejects(b.write('rooms/a/gamePublic',{}));
 await assert.rejects(b.update('rooms/a',{}));
 await tablet.write('rooms/a/members/'+a.uid,null);
 await assert.rejects(a.read(path));
});
for(const engine of process.env.WEBKIT?[chromium,webkit]:[chromium]){
 test('Avvio offline dopo il primo accesso · '+engine.name(),{timeout:60000},async()=>{
  const base=resolve('dist/lan'),server=createServer(async(req,res)=>{
   try{
    const path=resolve('dist','.'+new URL(req.url,'http://localhost').pathname);
    if(!path.startsWith(base+sep))throw Error();
    const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp'};
    const bytes=await readFile(path);res.setHeader('content-type',mime[extname(path)]||'application/octet-stream');res.end(bytes);
   }catch{res.writeHead(404).end()}
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  let browser;
  try{
   const url='http://127.0.0.1:'+server.address().port+'/lan/';
   browser=await engine.launch(engine===chromium&&process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
   const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
   page.setDefaultTimeout(18000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url+'index.html');await page.getByText(/Questo dispositivo è pronto/).waitFor();
   await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
   // Remove the origin itself. WebKit’s simulated offline switch can abort navigation before the worker sees it.
   server.closeAllConnections();await new Promise(ok=>server.close(ok));
   if(engine===chromium)await context.setOffline(true);
   await page.goto(url+'index.html');
   await page.getByText(/Questo dispositivo è pronto/).waitFor();
   const installed=await page.evaluate(async()=> {
    const link=document.querySelector('link[rel=manifest]').href;
    return new URL((await (await fetch(link)).json()).start_url,link).href;
   });
   assert.equal(installed,url+'index.html');
   await page.goto(url+'game-phone.html');await page.getByText('Leggi il QR del tablet').waitFor();
   await page.goto(url+'game-tablet.html');await page.locator('#choose-new').click();
   await page.locator('#campaign-name').waitFor();
   assert.deepEqual(errors,[]);
  }finally{await browser?.close();server.closeAllConnections();server.close()}
 });
}
