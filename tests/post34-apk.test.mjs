import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8080',home=origin+'/lan/index.html#token='+process.env.HOTSPOT;
const options=process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{};
test('APK offline · singolo, prova, guida, compagni automatici e telefono',{skip:!process.env.HOTSPOT,timeout:120000},async()=>{
 const b=await chromium.launch(options),mobile=process.env.IPHONE?await webkit.launch():b;
 const errors=[];
 async function page(engine,width,height){
  const p=await engine.newPage({viewport:{width,height},serviceWorkers:'block'});
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  p.on('dialog',d=>d.accept());p.setDefaultTimeout(11000);
  await p.context().route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():(errors.push(r.request().url()),r.abort()));
  return p;
 }
 const t=await page(b,1250,800),p=await page(mobile,390,844);
 const hit=(page,name)=>page.getByRole('button',{name,exact:true}).click();
 try{
  await t.goto(home);await t.locator('#with-phone').click();assert.equal(t.url(),home);
  await t.getByText('Solo tablet',{exact:true}).click();
  await t.getByLabel('Personaggio').selectOption('security');await hit(t,'Crea partita singola');
  await t.getByText('Partita salvata.',{exact:true}).waitFor();await t.reload();
  await hit(t,'Riprendi partita singola');await hit(t,'Inizia il primo turno');
  await t.goto(home);await t.getByText('Modalità prova',{exact:true}).click();await t.locator('#app button').first().waitFor();
  await t.goto(home);await t.getByText('Regolamento',{exact:true}).click();await t.locator('h1').first().waitFor();
  await t.goto(home+'&address=http://127.0.0.1:8080');await t.locator('#with-phone').click();
  await t.locator('#choose-new').click();await t.fill('#campaign-name','Test offline');
  await t.locator('#new-campaign').click();await t.fill('#player-name-1','Alessio');
  const code=await t.inputValue('#room-code');
  await t.locator('#new-campaign').click();await t.locator('#new-campaign').click();
  await t.locator('#scan-room svg').waitFor();
  await t.addScriptTag({path:'node_modules/jsqr/dist/jsQR.js'});
  const url=await t.locator('#scan-room svg').evaluate(async svg=>{
   const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
   await img.decode();const c=document.createElement('canvas');c.width=c.height=600;
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0,600,600);
   return jsQR(ctx.getImageData(0,0,600,600).data,600,600)?.data;
  });
  assert.equal(url,origin+'/lan/game-phone.html?demo=1#room='+code);
  await p.goto(url);await p.locator('#phone-seat').waitFor();assert.equal(await p.locator('#phone-seat option').count(),2);
  await p.locator('#join').click();await hit(t,'Conferma Alessio');
  await t.getByText('Due compagni collegati.',{exact:true}).waitFor();
  await t.locator('#begin-managed').click();await hit(t,'Inizia il primo turno');
  await p.locator('#surface[data-ready="true"]').waitFor();
  await hit(t,'Settore 1');assert.deepEqual(errors,[]);
 }catch(e){console.error(errors,await t.locator('body').innerText(),await p.locator('body').innerText());throw e}
 finally{await b.close();if(mobile!==b)await mobile.close()}
});
