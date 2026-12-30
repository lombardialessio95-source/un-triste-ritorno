import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {readFile} from 'node:fs/promises';
import {extname,resolve} from 'node:path';

for(const engine of process.env.WEBKIT?[chromium,webkit]:[chromium]){
 test('Ingresso hotspot dal menu e dalle pagine telefono · '+engine.name(),async()=>{
  const browser=await engine.launch(engine===chromium&&process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  try{
   const page=await browser.newPage({viewport:{width:375,height:760},hasTouch:true,serviceWorkers:'block'});
   page.setDefaultTimeout(5000);
   const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mjs':'text/javascript'};
   await page.route('https://game.test/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const body=await readFile(resolve('dist','.'+path)).catch(()=>null);
    if(!body)return route.abort();
    await route.fulfill({body,contentType:mime[extname(path)]||'application/octet-stream'});
   });
   const destination='http://192.168.43.1:8080/lan/game-phone.html';
   await page.route('http://192.168.43.1:8080/**',async route=>{
    if(process.env.TEST_APK){
     const result=await route.fetch({url:route.request().url().replace('192.168.43.1','127.0.0.1')});
     return route.fulfill({response:result});
    }
    await route.fulfill({contentType:'text/html',body:'<p>Tablet</p>'});
   });
   for(const path of ['/game-phone.html','/lan/index.html','/lan/game-phone.html']){
    await page.goto('https://game.test'+path);
    if(path==='/lan/index.html')await page.getByText('Non riesco a leggere il QR').click();
    const field=page.getByLabel('Indirizzo del tablet');
    const go=page.getByRole('button',{name:'Vai al codice stanza'});
    for(const bad of ['LUNA','https://example.com','192.168.300.2','10.0.0.1@foo']){
     await field.fill(bad);await go.tap();
     assert.equal(page.url(),'https://game.test'+path);
    }
    await field.fill(path==='/lan/index.html'?'192.168.43.1':'http://192.168.43.1:8080');
    await go.tap();await page.waitForURL(destination);
    if(process.env.TEST_APK){
     const code=page.getByPlaceholder('Es. LUNA');
     await code.tap();await page.keyboard.type('ALFA');
     assert.equal(await code.inputValue(),'ALFA');
     assert.equal(await page.evaluate(()=>isSecureContext),false);
    }
   }
  }finally{await browser.close()}
 });
}
