import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,webkit} from 'playwright';
const root=resolve('dist');
const mime={'.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
const hotspot=process.env.HOTSPOT;
for(const scenario of [{seed:10,coord:'111',received:true},...(hotspot?[{seed:9,coord:'111',landing:true}]:[])])
test(scenario.landing?'POST-31: sbarco, raccolta e attacco dal telefono':'POST-28 Wi-Fi · intercettazione '+(scenario.received?'positiva e decifrazione personale':'negativa senza falsa pausa'),{timeout:150000},async()=>{
 const server=createServer(async(req,res)=>{
  try{const p=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(p)]??'application/octet-stream');
   res.end(await readFile(p));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin=hotspot?'http://127.0.0.1:8080':'http://127.0.0.1:'+server.address().port;
 const options=process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:[]}:{};
 const errors=[],external=[];
 let tabletBrowser,phoneBrowser,tablet;
 const wait=async(fn,label)=>{const end=Date.now()+15000;while(!await fn().catch(()=>false)){
  if(Date.now()>end)throw Error(label+' '+JSON.stringify(errors)+' '+(await tablet?.locator('body').innerText()).slice(0,1200));
  await new Promise(r=>setTimeout(r,80));
 }};
 const hit=async(page,name)=>page.getByRole('button',{name,exact:true}).click({timeout:12000}).catch(async e=>{throw Error(name+': '+(await page.locator('body').innerText()).slice(0,2000),{cause:e});});
 try{
  [tabletBrowser,phoneBrowser]=await Promise.all([chromium.launch(options),process.env.IPHONE?webkit.launch():chromium.launch(options)]);
  async function context(browser,viewport){
   const c=await browser.newContext({serviceWorkers:'block',viewport});
   const local=url=>new URL(url).hostname==='127.0.0.1'&&[String(new URL(origin).port),'9000','9099'].includes(new URL(url).port);
   await c.route('**/*',r=>local(r.request().url())?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await c.routeWebSocket(/.*/,w=>local(w.url())?w.connectToServer():(external.push(new URL(w.url()).origin),w.close()));
   await c.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:undefined});Object.defineProperty(navigator,'clipboard',{value:undefined});});
   return c;
  }
  const tc=await context(tabletBrowser,{width:1250,height:850}),pc=await context(phoneBrowser,{width:390,height:844});
  await tc.addInitScript(seed=>{const original=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=x=>x instanceof Uint32Array&&x.length===1?(x[0]=seed,x):original(x);},scenario.seed);
  tablet=await tc.newPage();tablet.on('dialog',d=>d.accept());const phone=await pc.newPage();
  for(const p of [tablet,phone]){p.setDefaultTimeout(7500);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});}

  await tablet.goto(origin+'/lan/game-tablet.html'+(hotspot?'#token='+hotspot+'&address=http://127.0.0.1:8080':''));await tablet.locator('#choose-new').click();
  await tablet.locator('#campaign-name').fill('Spedizione ordinaria');
  await tablet.locator('#new-campaign').click();await tablet.locator('#new-campaign').click();
  if(hotspot)await tablet.fill('#room-code','Luna');
  const names=['Ada','Bruno','Carla'];
  for(const [i,n] of names.entries()) await tablet.locator('#player-name-'+(i+1)).fill(n);
  await tablet.locator('#new-campaign').click();await tablet.locator('#new-campaign').click();
  let link;
  if(hotspot){
   const image=tablet.locator('#scan-room svg');
   await image.waitFor();
   await tablet.addScriptTag({path:'node_modules/jsqr/dist/jsQR.js'});
   link=await image.evaluate(async svg=>{
    const img=new Image();
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();const canvas=document.createElement('canvas');
    canvas.width=canvas.height=600;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,600,600);
    return jsQR(ctx.getImageData(0,0,600,600).data,600,600)?.data;
   });
   assert.equal(link,origin+'/lan/game-phone.html#room=LUNA');
  }
  const phones=[phone,...await Promise.all([1,2].map(async()=>await (await context(phoneBrowser,{width:390,height:844})).newPage()))];
  for(const [i,p] of phones.entries()){
   if(hotspot){
    await p.addInitScript(()=>Object.defineProperty(crypto,'randomUUID',{value:undefined,writable:true,configurable:true}));
    if(scenario.landing||i){await p.goto(link)}else{
    await p.goto(origin+'/');
    const code=p.getByPlaceholder('Es. LUNA');
    if(!i){
     await code.fill('SOLE');await hit(p,'Cerca stanza');
     await p.getByText(/Codice errato/).waitFor();
     await p.waitForTimeout(1100);
    }
    await code.fill('luna');await hit(p,'Cerca stanza');
    }
   }else{
   await p.goto(origin+'/lan/game-phone.html');
   await hit(tablet,'Collega un telefono');
   async function exchange(from,to,prefix){
    await from.waitForFunction(p=>document.querySelector('.pair textarea')?.value.startsWith(p),prefix,{timeout:10000});
    const code=await from.locator('.pair textarea').first().inputValue();
    const decoded=await from.evaluate(async()=>{const svg=document.querySelector('.pair svg'),img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));await img.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=720;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,720,720);return jsQR(ctx.getImageData(0,0,720,720).data,720,720)?.data});assert.equal(decoded,code);
    await to.locator('.pair details').evaluate(el=>el.open=true);
    await to.locator('.pair textarea').last().fill(code);
    await hit(to,'Usa codice');
   }
   await exchange(tablet,p,'UT1:');await exchange(p,tablet,'UT2:');
   }
   await p.locator('#phone-seat').selectOption({label:names[i]});await p.locator('#join').click();await hit(tablet,'Conferma '+names[i]);
  }
  await tablet.locator('#begin-managed').click({timeout:15000});await hit(tablet,'Inizia il primo turno');

  const coord=scenario.coord;
  await hit(tablet,'Settore '+coord[0]);await hit(tablet,coord+' · candidata');
  await hit(tablet,'Conferma salto');
  if(scenario.landing){
   const team=tablet.getByRole('group',{name:'Squadra di sbarco'});
   await team.getByRole('button',{name:'Comandante / Medico',exact:true}).click();
   await hit(tablet,'Invia e sbarca');
   if(process.env.MAP_CHECK){
    await tablet.locator('.map-expanded #game-dungeon').waitFor();
    for(const [width,height] of [[800,1280],[1280,800]]){
     await tablet.setViewportSize({width,height});await tablet.waitForTimeout(300);
     if(process.env.MAP_SHOTS)await tablet.screenshot({path:'/tmp/multi'+width+'.png'});
     const rect=await tablet.locator('#game-dungeon').boundingBox();
     assert.ok(rect.width>=width-2&&rect.height>=height-2,JSON.stringify(rect));
    }
    await hit(tablet,'Plancia');await hit(tablet,'Espandi mappa');
   }
   for(const n of [2,3])await hit(phone,'Entra nella stanza '+n);
   const pick=phone.getByRole('button',{name:/^Raccogli /}).first();
   await pick.waitFor();
   assert.equal(await phones[1].getByRole('button',{name:/^Raccogli /}).count(),0);
   await pick.click();await pick.waitFor({state:'hidden'});
   await hit(phone,'Entra nella stanza 4');
   const attack=phone.getByRole('button',{name:/^Attacca il nemico 1/}).first();
   await attack.waitFor();
   const stamp=await phone.locator('#surface').getAttribute('data-stamp');
   await attack.click();
   await wait(async()=>await phone.locator('#surface').getAttribute('data-stamp')!==stamp,'attacco');
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);return;
  }
  await hit(tablet,'Non scendere sul pianeta');
  await hit(tablet,'Termina attività di bordo');
  for(const client of phones){
   await client.locator('#surface[data-ready="true"]').waitFor();
   await client.evaluate(()=>{
    const pane=document.getElementById('surface');
    globalThis.post19States=[];
    new MutationObserver(list=>{
     for(const m of list)globalThis.post19States.push([m.oldValue,pane.dataset.sync]);
    }).observe(pane,{attributes:true,attributeFilter:['data-sync'],attributeOldValue:true});
   });
  }
  await hit(tablet,'Intercetta trasmissione');
  const banner=tablet.locator('#post19-signals-status');
  const expected=scenario.received?'trasmissione in attesa di decifrazione':'Nessun segnale intercettato';
  await wait(async()=> (await banner.textContent()).includes(expected),'signal state');
  assert.equal(await tablet.getByRole('button',{name:'Intercetta trasmissione',exact:true}).count(),0);
  assert.deepEqual(await Promise.all(phones.map(p=>p.evaluate(()=>post19States.flat().includes('paused')))),[false,false,false]);
  if(scenario.received){
   const specialist=phones[2];
   await specialist.getByRole('button',{name:/Decifra l’indizio/}).click();
   await specialist.getByRole('heading',{name:'Memorizza la sequenza'}).waitFor();
   const sequence=await specialist.locator('.phone-puzzle .phone-puzzle-tiles li').allTextContents();
   assert.equal(sequence.length,3);
   for(const p of phones.slice(0,2))assert.equal(await p.locator('.phone-puzzle').count(),0);
   assert.equal(await tablet.locator('.phone-puzzle').count(),0);
   if(process.env.POST19_PUZZLE_SHOT)await specialist.screenshot({path:process.env.POST19_PUZZLE_SHOT,fullPage:true});
   await hit(specialist,'Nascondi la sequenza');
   for(const digit of sequence)await hit(specialist,'Aggiungi '+digit);
   await hit(specialist,'Conferma risposta');
   await specialist.locator('.phone-puzzle-result').filter({hasText:'Decifrazione riuscita'}).waitFor();
   await wait(async()=> (await banner.textContent()).includes('Indizio decifrato'),'decoded signal on tablet');
   if(process.env.POST19_SIGNAL_SHOT)await tablet.screenshot({path:process.env.POST19_SIGNAL_SHOT});
  }
  await hit(tablet,'Vai al rientro');
  await tablet.getByRole('button',{name:'Conferma fine turno',exact:true}).waitFor();
  assert.match(await tablet.locator('[aria-label="Scelte e procedure in attesa"]').innerText(),/fine del turno sulla plancia/);
  assert.equal(await phone.getByRole('button',{name:'Conferma fine turno',exact:true}).count(),0);
  await hit(tablet,'Conferma fine turno');
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled(),'signal turn committed');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }catch(e){for(const b of [tabletBrowser,phoneBrowser])for(const c of b?.contexts()??[])for(const p of c.pages())console.log((await p.locator("body").innerText()).slice(0,800));throw e}finally{
  await Promise.all([tabletBrowser?.close(),phoneBrowser?.close()]);
  await new Promise(ok=>server.close(ok));
 }
});
