import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';

test('POST-27: mappa leggibile in verticale e in orizzontale, strumenti richiudibili', {timeout:30000}, async()=>{
 const stage='<header class="top"><h1>Plancia</h1></header><section id="post16-main-area"><header id="post17-scene-header"><h2>Esplorazione</h2></header><p id="post16-next">Scegli un personaggio o una stanza raggiungibile.</p><section id="game-dungeon"></section></section><footer id="post16-footer"><a href="#menu">Menu del gioco</a></footer>';
 const originHtml='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/game-tablet.css"><body class="post16-playing" data-scene="exploration"><main class="plancia">'+stage+'</main>';
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/')return res.setHeader('content-type','text/html').end(originHtml);
  if(!/^\/[\w./-]+\.(?:js|css)$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{res.setHeader('content-type',path.endsWith('.css')?'text/css':'text/javascript').end(await fs.readFile('dist'+path))}catch{res.writeHead(404).end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const page=await browser.newPage({viewport:{width:1024,height:600}});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{
   const {mountTablet}=await import('/ui/f5/tablet.js');
   const room=(id,column,occupants)=>({visibility:'known',id,column,row:1,title:id,occupants});
   mountTablet(document.querySelector('#game-dungeon')).update({
    view:'dungeon',title:'Mappa conosciuta',theme:'wreck',
    rooms:[room('a',1,['Comandante']),room('b',2,['Ufficiale']),{visibility:'unexplored',id:'c',row:2,column:1}],
    paths:[{a:'a',b:'b'}]}, {});
   await document.fonts.ready;
  });
  const scene=page.getByRole('region',{name:'Planimetria conosciuta'});
  const svg=scene.locator('svg');
  const tools=scene.getByText('Comandi mappa',{exact:true});
  for(const [name,width,height] of [['orizzontale',1024,600],['verticale',600,900]]){
   await page.setViewportSize({width,height});
   await scene.waitFor();
   await page.waitForFunction(()=>document.querySelector('.f5-iso-scene').getBoundingClientRect().height>0);
   const area=await svg.boundingBox();
   assert.ok(area.width>=width*.90,JSON.stringify(area));
   assert.ok(area.height>=height*.54,JSON.stringify(area));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await tools.click();
   const before=await svg.getAttribute('viewBox');
   await scene.getByRole('button',{name:'Ingrandisci',exact:true}).click();
   assert.notEqual(await svg.getAttribute('viewBox'),before);
   await scene.getByRole('button',{name:'Vista completa',exact:true}).click();
   await tools.click();
   assert.equal(await scene.getByRole('button',{name:'Ingrandisci',exact:true}).isVisible(),false);
   if(process.env.POST27_BOARD_SHOTS)await page.screenshot({path:join(process.env.POST27_BOARD_SHOTS,'plancia-'+name+'.png')});
  }
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
