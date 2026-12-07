import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
const base=fileURLToPath(new URL('.',import.meta.url)), req=createRequire(import.meta.url);
const {chromium}=req(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.ASSET_EVIDENCE;
if(out) await mkdir(out,{recursive:true});
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const requests=[], server=createServer(async (req,res)=>{
 try{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  const file=resolve(base,'.'+path);
  if(!file.startsWith(resolve(base)+sep))throw Error();
  if(req.headers['x-test-missing']==='yes'&&path.endsWith('/event-p01.svg'))throw Error();
  const b=await readFile(file);
  res.writeHead(200,{'Content-Type':types[extname(file)]??'text/plain','Cache-Control':'no-store'});
  requests.push({path,bytes:b.length});
  res.end(b);
 } catch {res.writeHead(404);res.end('Asset non disponibile.');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/asset-gallery.html';
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:320,height:680}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url);
 const select=page.locator('select');
 await page.locator('#preview img').evaluate(img=>img.decode());
 assert.equal(await select.inputValue(),'cover');
 const art=()=>requests.filter(r=>r.path.includes('/assets/concepts/'));
 assert.equal(art().length,1,'Solo copertina nella prima schermata');
 const ids=await select.locator('option').evaluateAll(o=>o.map(x=>x.value));
 assert.equal(ids.length,78);
 const start=performance.now();
 const samples=[];
 for(const id of ids){
  const t=performance.now();
  if(id!=='cover')await select.selectOption(id);
  const image=page.locator('#preview img');
  const metrics=await image.evaluate(async img=>{
   await img.decode();
   const r=img.getBoundingClientRect();
   return {file:img.getAttribute('src'),w:img.naturalWidth,h:img.naturalHeight,right:r.right,viewport:innerWidth,scroll:document.documentElement.scrollWidth,nodes:document.querySelectorAll('#preview img').length};
  });
  assert.equal(metrics.file,'assets/concepts/'+id+'.svg');
  const dim=id.startsWith('portrait')?[640,800]:/^(gear|unit)-/.test(id)?[96,96]:[960,540];
  assert.deepEqual([metrics.w,metrics.h],dim);
  assert.equal(metrics.nodes,1);
  assert.ok(metrics.right<=320&&metrics.scroll<=320,id+' overflow');
  samples.push(performance.now()-t);
 }
 const ms=performance.now()-start, imageBytes=art().reduce((s,x)=>s+x.bytes,0);
 assert.equal(art().length,78);
 assert.equal(new Set(art().map(x=>x.path)).size,78);
 assert.deepEqual(errors,[]);
 console.log('PASS 78/78 SVG decodificati a viewport 320, dimensioni naturali, zero overflow, esattamente un SVG all’avvio.');
 await page.getByRole('button',{name:'Indietro'}).click();assert.equal(await select.inputValue(),'gear-5');
 await page.getByRole('button',{name:'Avanti'}).click();assert.equal(await select.inputValue(),'gear-6');
 assert.equal(await page.getByRole('button',{name:'Avanti'}).isDisabled(),true);
 console.log('PASS navigazione tramite pulsanti e limiti della lista.');
 if(out){
  await page.setViewportSize({width:1024,height:690});
  for(const id of ['cover','portrait-1','portrait-4','portrait-6','dungeon-2','dungeon-4','event-s03','event-s04','event-d06']){
   await select.selectOption(id);
   await page.locator('#preview img').evaluate(img=>img.decode());
   await page.screenshot({path:resolve(out,id+'.png'),fullPage:true});
  }
 }
 const missing=await browser.newPage({viewport:{width:430,height:680},extraHTTPHeaders:{'x-test-missing':'yes'}});
 await missing.goto(url);
 await missing.locator('select').selectOption('event-p01');
 await missing.getByText('Immagine non disponibile.',{exact:true}).waitFor();
 assert.match(await missing.locator('figcaption').textContent(),/Un carico alla deriva/);
 await missing.locator('select').selectOption('event-p02');
 await missing.locator('#preview img').evaluate(img=>img.decode());
 console.log('PASS fallback reale HTTP 404, titolo mantenuto, selezione successiva ripristina la preview.');
 samples.sort((a,b)=>a-b);
 console.log(JSON.stringify({version:browser.version(),svg:78,bodyBytes:imageBytes,decodeRoundtripMs:+ms.toFixed(2),medianMs:+samples[39].toFixed(2),p95Ms:+samples[74].toFixed(2),screenshots:out?9:0},null,2));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
