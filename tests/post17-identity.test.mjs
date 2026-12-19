import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
test('POST-17: schermo intero, icone, logo e stato reale al sottopercorso',{timeout:30000},async()=>{
const mime={html:'text/html',css:'text/css',js:'application/javascript',mjs:'application/javascript',webmanifest:'application/manifest+json',svg:'image/svg+xml',webp:'image/webp',png:'image/png'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'), path=url.pathname;
 if(!path.startsWith('/un-triste-ritorno/'))return res.writeHead(404).end();
 try{const rel=path.slice("/un-triste-ritorno/".length)||'index.html';const content=await fs.readFile('dist/'+rel);res.writeHead(200,{'content-type':mime[rel.split('.').pop()]??'application/octet-stream'});res.end(content)}catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port+'/un-triste-ritorno/';
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 await page.goto(origin+'index.html');
 const btn=page.getByRole('button',{name:'Schermo intero',exact:true});await btn.click();
 await page.waitForFunction(()=>!!document.fullscreenElement);
 assert.equal(await btn.count(),0);await page.getByRole('button',{name:'Esci dallo schermo intero'}).click();
 await page.waitForFunction(()=>!document.fullscreenElement);
 const narrow=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await narrow.goto(origin);
 const mobileButton=narrow.getByRole('button',{name:'Schermo intero',exact:true});
 const fits=await mobileButton.evaluate(el=>{const b=el.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth&&b.height>=44&&b.bottom<=document.querySelector('.menu').getBoundingClientRect().top;});
 assert.equal(fits,true,'Il comando è raggiungibile senza scorrere sulla home stretta');
 await mobileButton.tap();
 await narrow.waitForFunction(()=>!!document.fullscreenElement);
 const exit=narrow.getByRole('button',{name:'Esci dallo schermo intero',exact:true});
 assert.equal(await exit.getAttribute('aria-pressed'),'true');
 await exit.tap();
 await narrow.waitForFunction(()=>!document.fullscreenElement);
 await narrow.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false}));
 await narrow.reload();
 await mobileButton.tap();
 assert.match(await narrow.locator('#utr-fullscreen-status').innerText(),/non è disponibile/);
 assert.equal(await narrow.getByRole('link',{name:'Gioca con gli amici sul tablet'}).isVisible(),true);
 await narrow.close();
 const manifest=await (await page.request.get(origin+'manifest.webmanifest')).json();
 for(const icon of manifest.icons)assert.equal((await page.request.get(origin+icon.src)).status(),200);
 await page.goto(origin+'game-tablet.html?demo=1');
 await page.waitForFunction(()=>document.querySelector('.utr-wordmark')?.naturalWidth>0);
 assert.match(await page.locator('.utr-wordmark').getAttribute('alt'),/Demo/);
 // Cosmetic observer reacts to actual status texts without generating synthetic progress.
 const p=page.locator('#catalog-status');
 await p.evaluate(el=>el.textContent='Cerco le campagne…');
 await page.waitForFunction(()=>document.querySelector('#catalog-status').classList.contains('utr-loading'));
 await p.evaluate(el=>el.textContent='Non ci sono ancora demo salvate su questo tablet.');
 await page.waitForFunction(()=>!document.querySelector('#catalog-status').classList.contains('utr-loading'));
 const client=await browser.newPage({viewport:{width:375,height:812}});
 await client.goto(origin+'game-phone.html');
 await client.waitForFunction(()=>document.querySelector('.utr-wordmark')?.naturalWidth>0);
 assert.equal(await client.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS fullscreen enter/exit; subpath assets and links; tablet logo + real-text loading transition; phone portrait width');
}finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
