import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createGalaxy } from '../dist/game/f2/index.js';
import { localLayout,localSettings } from '../dist/game/f5/local-config.js';
import { Narrator } from '../static/local-game/audio/narrator.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium }=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const folder=fileURLToPath(new URL('../dist/',import.meta.url));
const types={html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',svg:'image/svg+xml'};
test('POST-06: menu practice mode, one device, real planetary turn and event without Firebase',async t=>{
 const server=createServer(async(req,res)=>{
   try{
     const path=resolve(folder,'.'+new URL(req.url,'http://127.0.0.1').pathname);
     if(!path.startsWith(folder))return res.writeHead(404).end();
     const bytes=await readFile(path);
     res.writeHead(200,{'Content-Type':types[path.split('.').at(-1)]??'application/octet-stream'}).end(bytes);
   }catch{return res.writeHead(404).end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(r=>server.close(r)));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const problems=[];
 page.on('pageerror',e=>problems.push(e.message));
 await page.routeWebSocket(/.*/,ws=>{problems.push('websocket');ws.close();});
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  return u.origin===origin&&!u.pathname.includes('/network/')?route.continue():(problems.push('unexpected net'),route.abort());
 });
 await page.goto(origin+'/index.html');
 const stores=()=>page.evaluate(async()=>JSON.stringify({idb:(await indexedDB.databases()).map(x=>x.name).sort(),local:Object.fromEntries(Object.entries(localStorage)),session:Object.fromEntries(Object.entries(sessionStorage))}));
 const before=await stores();
 await page.getByText('Altre modalità',{exact:true}).click();
 await page.getByRole('link',{name:'Modalità prova',exact:true}).click();
 assert.match(page.url(),/\/local-game\/index\.html$/);
 const hit=label=>page.getByRole('button',{name:label,exact:true}).click({timeout:3500});
 const routes=createGalaxy(localSettings.random,1234567,localLayout).galaxy.locations;
 const planet=Object.keys(routes).find(k=>k.startsWith('1')&&routes[k]==='planet');
 const event=Object.keys(routes).find(k=>k.startsWith('1')&&routes[k]==='event');
 assert.ok(planet&&event);
 async function surface(id){await page.getByLabel('Gioca come').selectOption(id);}
 await hit('Avvia partita locale');
 assert.equal(await page.getByRole('img',{name:'Introduzione della campagna'}).count(),1);
 await page.getByText('Voce e lettura',{exact:true}).click();
 assert.equal(await page.getByRole('slider',{name:'Volume'}).count(),1);
 assert.equal(await page.getByRole('slider',{name:'Velocità'}).count(),1);
 await hit('Inizia il primo turno');


 await surface('p1');assert.equal(await page.getByRole('button',{name:'Non chiedere ammutinamento',exact:true}).count(),0);
 await surface('tablet');
 await page.getByRole('button',{name:planet+' · candidata',exact:true}).click();
 await surface('p0');await hit('Proponi '+planet);
 await surface('tablet');
 assert.equal(await page.getByRole('group',{name:'Settori galattici'}).count(),0);

 await surface('p0');await page.getByRole('button',{name:'Ingegnere',exact:true}).first().click();await hit('Invia e sbarca');
 const engineerPlayer='p2';await surface(engineerPlayer);
 assert.ok(await page.getByRole('button',{name:'Ingegnere',exact:true}).count());
 await page.getByRole('button',{name:'Ingegnere',exact:true}).click();
 assert.match(await page.locator('.f5-portrait img').getAttribute('src'),/\/assets\/crew-3-uomo\.webp$/);
 assert.equal(await page.getByRole('button',{name:'Rientra sulla nave'}).count(),1);
 await hit('Pausa');
 assert.equal(await page.getByRole('button',{name:'Rientra sulla nave'}).isDisabled(),true);
 await hit('Riprendi');await hit('Rientra sulla nave');
 await surface('tablet');await hit('Termina attività di bordo');await hit('Intercetta trasmissione');
 await hit('Vai al rientro');
 await surface('p0');await hit('Conferma fine turno');
 await surface('tablet');


 await page.getByRole('button',{name:'Apri il turno seguente',exact:true}).waitFor();
 await hit('Apri il turno seguente');
 await surface('p1');await hit('Non chiedere ammutinamento');
 await surface('p2');await hit('Non chiedere ammutinamento');
 await surface('tablet');
 await page.getByRole('button',{name:event+' · candidata',exact:true}).click();await surface('p0');await hit('Proponi '+event);
 await surface('tablet');
 await page.getByRole('img',{name:'Illustrazione pubblica dell’evento'}).waitFor();
 assert.match(await page.getByRole('img',{name:'Illustrazione pubblica dell’evento'}).getAttribute('src'),/event-[pdns]\d\d\.svg$/);
 assert.equal(await page.getByRole('button',{name:'Estrai evento'}).count(),0);
 assert.doesNotMatch(await page.locator('#app').innerText(),/Obiettivo riservato|Carta riservata/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 const guide=await page.request.get(origin+'/local-game/guida/index.html');assert.equal(guide.status(),200);
 const cover=await page.request.get(origin+'/local-game/assets/cover.svg');assert.equal(cover.status(),200);
 const speech=await page.request.get(origin+'/local-game/audio/narrator.mjs');assert.equal(speech.status(),200);
 assert.equal(await stores(),before);
 assert.deepEqual(problems,[]);
});


test('narration accepts only confirmed public summaries once, with visible fallback and no private readout',()=>{
 const shown=[];
 const r=new Narrator({device:'tablet',epoch:'local-1',render:t=>shown.push(t)});
 const base={scope:'public',confirmed:true,epoch:'local-1',occurrence:'turn-2',key:'P01',text:'Carburante: +2'};
 assert.equal(r.ingestSummary({...base,scope:'private'}),false);
 assert.equal(r.ingestSummary({...base,confirmed:false}),false);
 assert.equal(r.ingestSummary({...base,epoch:'other'}),false);
 assert.equal(r.ingestSummary({...base,token:'hidden'}),false);
 assert.equal(r.ingestSummary(base),true);
 assert.equal(r.ingestSummary(base),false);
 assert.deepEqual(shown,['Carburante: +2']);
 r.changeEpoch('local-2');
 assert.equal(r.ingestSummary(base),false);
 assert.equal(r.ingestSummary({...base,epoch:'local-2'}),true);
 r.dispose();
});
