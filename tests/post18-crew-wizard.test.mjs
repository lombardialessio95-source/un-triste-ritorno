import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
test('POST-18: tablet defaults, optional profession and name swaps, demo preset',{timeout:35000},async()=>{
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'),path=resolve(root,'.'+url.pathname);
   if(!path.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(path)]??'application/octet-stream');
   res.end(await fs.readFile(path));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:768,height:1024},serviceWorkers:'block'});
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.routeWebSocket(/.*/,w=>w.close());
  const click=id=>page.locator('#'+id).click();
  async function review(n,demo=false){
   await page.goto(origin+'/game-tablet.html'+(demo?'?demo=1':''));
   await click('choose-new');await page.locator('#campaign-name').fill('Colaudo nave');
   await click('new-campaign');
   if(!demo){
    await page.locator('#player-count').selectOption(String(n));await click('new-campaign');
   }
   for(let id=1;id<=(demo?1:n);id++)await page.locator('#player-name-'+id).fill('Nome '+id);
   await click('new-campaign');
   return page.locator('#review-crew');
  }
  for(const n of [3,4,5]){
   const area=await review(n),summary=area.locator('li');
   assert.equal(await summary.count(),n);
   assert.match(await summary.first().textContent(),n===5?/Nome 1 · Comandante$/:/Nome 1 · Comandante \/ Medico$/);
   await area.locator('summary').click();
   if(n>3){
    const pairs=area.getByLabel('Professioni da unire');
    assert.equal(await pairs.locator('option').count(),3);
    await pairs.selectOption('2');
    assert.match(await area.innerText(),/Primo ufficiale \/ Sicurezza/);
   }
   const assignments=area.locator('fieldset select');
   await assignments.first().selectOption('p1');
   assert.match(await summary.first().textContent(),/^Nome 2 · Comandante/);
   assert.match(await summary.nth(1).textContent(),/^Nome 1 · /);
   assert.equal(new Set(await assignments.evaluateAll(xs=>xs.map(el=>el.value))).size,n);
  }
  const demo=await review(3,true);
  assert.equal(await demo.locator('summary').count(),0);
  assert.match(await demo.innerText(),/Nome 1 · Comandante \/ Medico/);
  assert.match(await demo.innerText(),/Compagno [12] · Ingegnere \/ Comunicazioni/);
  assert.match(await demo.innerText(),/Compagno [12] · Primo ufficiale \/ Sicurezza/);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
