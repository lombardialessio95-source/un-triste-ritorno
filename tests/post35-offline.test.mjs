import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {extname,resolve} from 'node:path';
const root=process.env.APK_ASSETS;
test('Avvio diretto delle schermate tablet dai file APK senza server',{skip:!root,timeout:60000},async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 const p=await b.newPage({viewport:{width:1080,height:700},serviceWorkers:'block'});
 const errors=[],origin='http://127.0.0.1:8080';
 p.setDefaultTimeout(7500);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',d=>d.accept());
 const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png'};
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin===origin&&/^\/lan\/[A-Za-z0-9_./-]+$/.test(u.pathname)&&!u.pathname.includes('..')){
   const body=await readFile(resolve(root,'.'+u.pathname)).catch(()=>null);
   if(body)return r.fulfill({body,contentType:types[extname(u.pathname)]||'application/octet-stream'});
  }
  errors.push(u.pathname);await r.abort();
 });
 try{
  const open=name=>p.goto(origin+'/lan/'+name);
  await open('local-game/single.html');
  await p.getByLabel('Personaggio').selectOption('security');
  await p.getByText('Crea partita singola',{exact:true}).click();
  await p.getByText('Partita salvata.',{exact:true}).waitFor();await p.reload();
  await p.getByText('Riprendi partita singola',{exact:true}).click();
  await p.getByText('Inizia il primo turno',{exact:true}).click();
  await open('local-game/index.html');await p.locator('#app button').first().waitFor();
  await open('local-game/guida/index.html');await p.locator('h1').first().waitFor();
  for(const path of ['game-tablet.html','game-tablet.html?demo=1']){
   await open(path);await p.locator('#choose-new').click();await p.fill('#campaign-name','Test');
  }
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
