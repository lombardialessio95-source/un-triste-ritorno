import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';

test('POST-13: dungeon mostra solo topologia pubblica, stanze e squadre',async()=>{
 const root=resolve(process.env.DUNGEON_DIST??'dist');
 const server=createServer(async(req,res)=>{
  try{
   if(req.url==='/fixture'){
    return res.writeHead(200,{'content-type':'text/html'}).end('<link rel="stylesheet" href="/style.css"><main id="subject"></main>');
   }
   const p=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!p.startsWith(root+sep))throw Error();
   const body=await readFile(p);
   res.writeHead(200,{'content-type':extname(p)==='.css'?'text/css':'text/javascript'}).end(body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 let browser;
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
  await page.evaluate(async()=>{
    const {mountTablet}=await import('/ui/f5/tablet.js');
    const host=mountTablet(document.querySelector('#subject'));
    globalThis.fixture={view:'dungeon',title:'Mappa esplorata',rooms:[
      {id:'private_001',visibility:'known',column:1,row:1,title:'private_001',occupants:['Comandante'],hint:'Risorse rilevate'},
      {id:'private_002',visibility:'unexplored',column:2,row:1,hint:'REGALARE segreto',occupants:['SEGRETO']},
      {id:'private_003',visibility:'known',column:1,row:2,title:'private_003',occupants:['Addetta alle comunicazioni'],enemies:['Nemico 1']}],
      paths:[{a:'private_001',b:'private_002'},{a:'private_003',b:'NOT_SHOWN'}]};
    host.update(fixture,{});
    globalThis.redraw=()=>host.update(fixture,{});
  });
  if(process.env.DUNGEON_SCREENSHOT)await page.screenshot({path:process.env.DUNGEON_SCREENSHOT});
  if(process.env.DUNGEON_BASELINE)return;
  assert.equal(await page.locator('svg line').count(),1,'Non traccia adiacenze o destinazioni nascoste');
  assert.equal(await page.locator('polygon[stroke-dasharray]').count(),1);
  for(const n of [1,2,7])assert.ok((await page.locator('svg text').allTextContents()).includes('Stanza '+n));
  assert.doesNotMatch(await page.locator('body').textContent(),/private_|NOT_SHOWN|SEGRETO|REGALARE/);
  assert.match(await page.locator('details').first().textContent(),/Comandante.*Addetta alle comunicazioni/s);
  await page.evaluate(()=>{fixture.rooms[0].hint=undefined;fixture.rooms[2].occupants.push('Comandante');fixture.rooms[0].occupants=[];redraw();});
  assert.doesNotMatch(await page.locator('details').first().textContent(),/Risorse rilevate/);
  assert.match(await page.locator('details').first().textContent(),/Addetta alle comunicazioni, Comandante/);
  await page.setViewportSize({width:360,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'niente overflow della pagina');
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
