import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const output=process.env.UTR_REC_EVIDENCE;
const server=createServer(async (req,res)=>{
  const paths={'/':'index.html','/ui.mjs':'ui.mjs','/recovery.mjs':'recovery.mjs'};
  const filename=paths[req.url];
  if(!filename){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':filename.endsWith('.mjs')?'text/javascript':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(await readFile(new URL('./'+filename,import.meta.url)));
});
test('Chromium reale: UI, Web Crypto, trasferimento, ricevuta tardiva, 320px/no overflow', {timeout:25_000},async(t)=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:320,height:780}});
    const pwErrors=[], external=[];
    page.on('pageerror',error=>pwErrors.push(error.message));
    page.on('request',req=>{if(!req.url().startsWith('http://127.0.0.1:'))external.push(req.method());});
    const visible=(id,contains)=>page.waitForFunction(([s,t])=>document.querySelector('#'+s).textContent.includes(t),[id,contains]);
    const go=id=>page.click('#'+id);
    await page.goto('http://127.0.0.1:'+server.address().port);
    await visible('board','3 posti');
    t.diagnostic('Chromium '+browser.version()+'; runtime isSecureContext '+await page.evaluate(()=>isSecureContext));
    await go('ping');await visible('board','1 azioni');
    await go('old');await visible('phone','Accesso autorizzato');
    await go('read-receipt');await visible('receipt','Lettura in corso');
    await go('deliver-receipt');await visible('receipt','confermata');
    await go('read-receipt');await visible('receipt','Lettura in corso');

    await go('pause');await go('ping');await visible('board','sospesa');
    await go('prepare');
    await page.fill('#code','0'.repeat(32));await go('apply');await visible('status','non autorizzato');
    assert.equal(await page.inputValue('#code'),'');
    await go('fixture');await visible('status','Posto trasferito');
    await go('old');await visible('phone','Accesso negato');
    await go('new');await visible('phone','Accesso autorizzato');
    await go('deliver-receipt');assert.equal(await page.textContent('#receipt'),'');
    await go('align');await visible('board','attiva');
    await go('live');await visible('board','1 azioni');await visible('board','sospesa');
    await go('align');await visible('board','attiva');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(pwErrors,[]);assert.deepEqual(external,[]);
    const publicText=await page.textContent('[aria-label="Plancia pubblica"]');
    assert.doesNotMatch(publicText,/[0-9a-f]{32}|obiettivo-demo|nota-demo|carta-demo|indizio-demo/);
    if(output){await mkdir(output,{recursive:true});await page.screenshot({path:output+'/REC-01-mobile.png',fullPage:true});}
    await go('cold');await visible('board','0 azioni');await go('old');await visible('phone','Accesso negato');
    await go('align');await visible('status','Mancano conferme');
    for(let i=1;i<=3;i++){
      await page.selectOption('#seat','p'+i);await go('prepare');await go('fixture');await visible('status','Posto trasferito');
    }
    await go('align');await visible('board','attiva');
    await page.setViewportSize({width:980,height:700});
    await page.selectOption('#size','12');await go('restart');await visible('board','12 posti');
    await go('pause');await go('prepare');await go('fixture');await visible('status','Posto trasferito');
    await go('align');await visible('board','attiva');
    if(output)await page.screenshot({path:output+'/REC-02-desktop.png',fullPage:true});
    assert.deepEqual(pwErrors,[]);assert.deepEqual(external,[]);
  } finally {await browser?.close();server.close();}
});
