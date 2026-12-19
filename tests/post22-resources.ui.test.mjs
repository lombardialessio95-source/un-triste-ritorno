import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import {resolve,extname,sep,join} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
test('POST-22: multiplayer and demo share the creation review and validate the resource picker',{timeout:45000},async()=>{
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
  const page=await browser.newPage({viewport:{width:850,height:1050},serviceWorkers:'block'});
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.routeWebSocket(/.*/,w=>w.close());
  const click=id=>page.locator('#'+id).click();
  for(const demo of [false,true]){
   await page.goto(origin+'/game-tablet.html'+(demo?'?demo=1':''));
   await click('choose-new');await page.locator('#campaign-name').fill('Colaudo nave');
   await click('new-campaign');if(!demo)await click('new-campaign');
   for(let id=1;id<=(demo?1:3);id++)await page.locator('#player-name-'+id).fill('Nome '+id);
   await click('new-campaign');
   const mode=page.locator('#initial-resources-mode'), status=page.locator('#initial-resources-summary');
   assert.equal(await mode.inputValue(),'standard');
   assert.match(await status.innerText(),/Scafo 100 · Carburante 10 · Materiali 10 · Scorte mediche 10/);
   for(const [preset,quantity] of [['assisted',15],['abundant',20]]){
    await mode.selectOption(preset);assert.match(await status.innerText(),new RegExp('Carburante '+quantity+' · Materiali '+quantity+' · Scorte mediche '+quantity));
   }
   await mode.selectOption('custom');
   const fuel=page.locator('#initial-fuel'), materials=page.locator('#initial-materials'), medical=page.locator('#initial-medical');
   await fuel.fill('0');assert.match(await status.innerText(),/Inserisci numeri interi/);
   assert.equal(await fuel.evaluate(el=>el.checkValidity()),false);
   await click('new-campaign');assert.equal(await mode.isVisible(),true);
   await fuel.fill('1');await materials.fill('100');await medical.fill('0');
   assert.match(await status.innerText(),/Carburante 1 · Materiali 100 · Scorte mediche 0/);
   await page.getByRole('button',{name:'Aumenta Carburante'}).click();assert.equal(await fuel.inputValue(),'2');
   await page.getByRole('button',{name:'Diminuisci Carburante'}).click();assert.equal(await fuel.inputValue(),'1');
   const shots=process.env.POST22_SCREENSHOTS;
   if(shots){await fs.mkdir(shots,{recursive:true});await page.locator('#wizard').screenshot({path:join(shots,demo?'risorse-demo.png':'risorse-multiplayer.png')});}
   await page.getByRole('button',{name:'Ripristina i valori standard'}).click();assert.equal(await fuel.inputValue(),'10');
  }
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
