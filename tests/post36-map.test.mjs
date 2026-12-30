import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:8080';
test('Solo tablet · sbarco, rotazione, combattimento, rientro',{skip:!process.env.HOTSPOT,timeout:85000},async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 const page=await b.newPage({viewport:{width:800,height:1280},hasTouch:true});
 page.setDefaultTimeout(7000);
 page.on('dialog',d=>d.accept());
 page.on('pageerror',console.error);
 try{
 await page.addInitScript(()=>{
   const real=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=xs=>xs instanceof Uint32Array&&xs.length===1?(xs[0]=9,xs):real(xs);
 });
 await page.goto(origin+'/lan/local-game/single.html');
 const hit=label=>page.getByRole('button',{name:label,exact:true}).click();
 await page.getByLabel('Personaggio').selectOption('security');
 await hit('Crea partita singola');await hit('Inizia il primo turno');
 await hit('111 · candidata');await hit('Conferma salto');await hit('Invia e sbarca');
 await page.locator('.map-expanded .f5-iso-scene').waitFor();
 for(const [width,height] of [[800,1280],[1280,800],[1024,600]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(250);
  if(process.env.MAP_SHOTS)await page.screenshot({path:'/tmp/solo'+width+'.png'});
  const hud=await page.locator('.f5-iso-hud').boundingBox();
  const dock=await page.locator('.f5-phone-actions').boundingBox();
  assert.ok(hud.y+hud.height<=dock.y+1,JSON.stringify([hud,dock]));
  const rect=await page.locator('.f5-iso-scene').boundingBox();
  assert.ok(rect.width>=width*.95&&rect.height>height*.7,JSON.stringify(rect));
 }
 await hit('Plancia');await hit('Espandi mappa');
 await hit('Entra nella stanza 2');await hit('Entra nella stanza 3');await hit('Raccogli carburante');await hit('Entra nella stanza 4');
 await hit('Attacca il nemico 1 · 30 PV');await hit('Attacca il nemico 1 · 5 PV');
 await hit('Entra nella stanza 3');await hit('Entra nella stanza 2');await hit('Torna all’ingresso');await hit('Rientra sulla nave');
 await page.locator('#map-view').waitFor({state:'hidden'});await hit('Termina attività di bordo');
 }finally{await b.close()}
});
