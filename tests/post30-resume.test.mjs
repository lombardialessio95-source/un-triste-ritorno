import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

for(const scenario of ['sbarco','memoria','numero','simboli','logica']){
 test('POST-30 · Pausa e ripresa durante '+scenario,{timeout:60000},async t=>{
  const root=resolve('dist');
  const server=createServer(async(req,res)=>{
   try{
    const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
    if(!path.startsWith(root+sep))throw Error();
    const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp'};
    const bytes=await readFile(path);res.setHeader('content-type',mime[extname(path)]||'application/octet-stream');res.end(bytes);
   }catch{res.writeHead(404).end()}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close()});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  page.setDefaultTimeout(7500);
  await page.addInitScript(seed=>{
   const real=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=xs=>xs instanceof Uint32Array&&xs.length===1?(xs[0]=seed,xs):real(xs);
  },scenario==='sbarco'?9:3);
  const hit=name=>page.getByRole('button',{name,exact:true}).click();
  await page.goto('http://127.0.0.1:'+server.address().port+'/local-game/single.html');
  await page.getByLabel('Personaggio').selectOption('security');
  await hit('Crea partita singola');
  await page.getByText('Partita salvata.',{exact:true}).waitFor();
  await hit('Inizia il primo turno');
  await hit((scenario==='sbarco'?'111':'112')+' · candidata');await hit('Conferma salto');
  const pause=async()=>{await hit('Pausa');await hit('Riprendi')};
  if(scenario==='sbarco'){
   const med=page.locator('.expedition-launch input');
   await med.fill('2');await pause();assert.equal(await med.inputValue(),'2');
   await hit('Invia e sbarca');await page.getByRole('region',{name:'Planimetria conosciuta'}).waitFor();
   return;
  }
  await hit('OK');
  await page.getByLabel('Tipo di minigioco').selectOption(({memoria:'memory',numero:'number',simboli:'symbols',logica:'logic'})[scenario]);
  await page.getByRole('button',{name:/Decifra l’indizio/}).first().click();
  if(scenario==='numero'){
   const input=page.locator('[data-puzzle-text]');
   await input.fill('17');await pause();assert.equal(await input.inputValue(),'17');
  }else{
   if(scenario!=='logica')await hit('Nascondi la sequenza');
   await page.locator('.phone-puzzle-picker button').first().click();
   const tiles=page.locator('.phone-puzzle-answer li');
   const choice=await tiles.allTextContents();assert.equal(choice.length,1);
   await pause();assert.deepEqual(await tiles.allTextContents(),choice);
  }
 });
}
