import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';

test('POST-27: radio narrativa e banner pubblici a dimensioni reali', {timeout:30000}, async()=>{
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/')return res.setHeader('content-type','text/html').end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:.5rem;background:#000;color:white;font:18px system-ui"><main></main>');
  if(!/^\/[\w./-]+\.js$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{const bytes=await fs.readFile('dist'+path);res.setHeader('content-type','text/javascript').end(bytes)}catch{res.writeHead(404).end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{
   const {mountPlanetCommunications}=await import('/ui/f5/planet-communications.js');
   const {createEventAlert}=await import('/ui/f5/event-alert.js');
   const radio=mountPlanetCommunications(),panel=document.createElement('section'),draw=createEventAlert();
   panel.innerHTML='<h2>Evento della campagna</h2><p>Descrizione pubblica.</p><button id="post20-event-continue">OK</button>';
   document.querySelector('main').append(radio.element,panel);
   window.setRadio=radio.update;
   window.setEvent=(id,seq)=>draw(panel,id,seq,{changes:[{key:'hull',before:100,after:80}],affected:2,duration:3});
  });
  const state=page.getByRole('region',{name:'Comunicazioni planetarie'});
  await page.evaluate(()=>window.setRadio('interrupted'));
  assert.match(await state.getByRole('alert').textContent(),/Nessun richiamo/);
  assert.match(await state.getAttribute('data-planet-communications'),/interrupted/);
  if(process.env.POST27_BOARD_SHOTS)await state.screenshot({path:join(process.env.POST27_BOARD_SHOTS,'radio-interrotta.png')});
  await page.evaluate(()=>window.setRadio('active'));
  assert.equal(await state.getByRole('alert').isVisible(),false);
  assert.match(await state.getByRole('status').textContent(),/attive/);
  for(const [id,kind] of [['N01','negative'],['P01','positive'],['S06','special']]){
   await page.evaluate(([i,k])=>window.setEvent(i,k),[id,kind]);
   const panel=page.locator('[data-event-alert="'+kind+'"]');
   await panel.getByText('Scafo: 100 → 80').waitFor();
   assert.match(await panel.textContent(),/Personaggi coinvolti: 2.*Durata massima: 3 turni/);
   assert.equal(await panel.evaluate(el=>getComputedStyle(el).animationName),'none');
   assert.ok(await panel.getByRole('button',{name:'OK',exact:true}).isEnabled());
   if(kind==='negative')await panel.getByRole('button',{name:'Disattiva suoni evento'}).click();
   await panel.getByRole('button',{name:'Attiva suoni evento'}).waitFor();
   if(process.env.POST27_BOARD_SHOTS)await panel.screenshot({path:join(process.env.POST27_BOARD_SHOTS,'banner-'+kind+'.png')});
  }
  await page.setViewportSize({width:844,height:390});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
