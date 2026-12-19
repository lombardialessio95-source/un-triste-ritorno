import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';

test('POST-26: leggibilità delle professioni e riservatezza della mappa', {timeout:30000}, async()=>{
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/')return res.setHeader('content-type','text/html').end('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;background:#000"><main id="subject"></main>');
  if(!/^\/[\w./-]+\.js$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{res.setHeader('content-type','text/javascript').end(await fs.readFile('dist'+path))}catch{res.writeHead(404).end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  await page.goto('http://127.0.0.1:'+server.address().port);
  const roles=['commander','firstOfficer','engineer','communications','security','medic','ensign'];
  await page.evaluate(async roles=>{
   const {mountTablet}=await import('/ui/f5/tablet.js');
   const room=(id,column,values)=>({visibility:'known',id,column,row:1,title:id,occupants:values.map((_,i)=>id+' '+i),occupantRoles:values});
   const rooms=[room('Plancia',1,roles.slice(0,4)),room('Officina',2,roles.slice(4)),{visibility:'unexplored',id:'riservata',row:2,column:1,occupantRoles:['commander'],occupants:['NOME RISERVATO']}];
   mountTablet(document.querySelector('#subject')).update({view:'dungeon',title:'Mappa esplorata',theme:'wreck',rooms,paths:[{a:'Plancia',b:'Officina'}]},{});
  },roles);
  const tokens=page.locator('[data-unit="crew"]');
  assert.equal(await tokens.count(),7);
  const units=await tokens.evaluateAll(es=>es.map(e=>({role:e.getAttribute('data-profession'), body:e.querySelector('path').getAttribute('d'), badge:e.querySelector('[data-profession-detail]').getAttribute('d')})));
  assert.deepEqual(units.map(x=>x.role).sort(),[...roles].sort());
  assert.equal(new Set(units.map(x=>x.body)).size,7);
  assert.equal(new Set(units.map(x=>x.badge)).size,7);
  assert.equal(await page.locator('[data-room-visibility="unexplored"] [data-unit]').count(),0);
  assert.doesNotMatch(await page.locator('#subject').textContent(),/NOME RISERVATO/);
  if(process.env.POST26_MINIATURE_SHOT)await page.screenshot({path:process.env.POST26_MINIATURE_SHOT});
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
