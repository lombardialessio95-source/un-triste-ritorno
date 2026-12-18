import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(process.env.POST13_DIST??'dist');
const mime={'.html':'text/html','.js':'text/javascript','.webp':'image/webp'};
const fixture=`<!doctype html><meta charset="utf-8"><div id="phone"></div>
<script type="module">
import {mountPhone} from '/ui/f5/phone.js';
const view=mountPhone(document.querySelector('#phone'));
window.show=(portrait=1,state='active')=>{
const person={id:'s0',name:'Comandante',role:'Comandante',portrait,stats:[{label:'PV',value:'20'}],equipment:['Tuta']};
view.update({view:'terminal',title:'Telefono',session:{state},characters:[person],selected:person,actions:[{id:'choice',label:'Scelta valida'}],messages:[{title:'Riservato',text:'Personale'}]},{onAction:()=>window.actionTaken=true});
};
show();
</script>`;
test('POST-13: 14 local portraits, role preference, fallback and phone decisions', {timeout:30000}, async()=>{
 let rejectAsset=false;
 const server=createServer(async(req,res)=>{
  try{
   if(req.url==='/'){res.setHeader('content-type','text/html');return res.end(fixture);}
   const file=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!file.startsWith(root+sep)||(rejectAsset&&file.endsWith('crew-1-donna.webp')))throw Error();
   res.setHeader('content-type',mime[extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 let browser;
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const p=await browser.newPage({viewport:{width:360,height:800}});
  const base='http://127.0.0.1:'+server.address().port;
  await p.goto(base);
  const sel=p.getByLabel('Ritratto su questo dispositivo'), portrait=p.locator('.f5-portrait img');
  assert.equal(await sel.inputValue(),'uomo');await p.waitForFunction(()=>document.querySelector('.f5-portrait img')?.naturalWidth===224);
  assert.equal(await p.getByRole('button',{name:'Comandante',exact:true}).count(),1);
  await sel.selectOption('donna');await p.waitForFunction(()=>document.querySelector('.f5-portrait img')?.src.endsWith('crew-1-donna.webp'));
  await p.reload();assert.equal(await sel.inputValue(),'donna');await p.waitForFunction(()=>document.querySelector('.f5-portrait img')?.naturalWidth===224);
  await p.getByRole('button',{name:'Scelta valida'}).click();assert.equal(await p.evaluate(()=>window.actionTaken),true);
  assert.equal(await p.getByText('Tuta',{exact:true}).isVisible(),false);
  await p.getByText('Equipaggiamento',{exact:true}).click();
  assert.equal(await p.getByText('Tuta',{exact:true}).isVisible(),true);
  await p.evaluate(()=>show(2,'aligning'));assert.equal(await sel.inputValue(),'uomo');
  assert.equal(await p.getByRole('button',{name:'Scelta valida'}).isDisabled(),true);
  for(let i=1;i<=7;i++)for(const g of ['uomo','donna']){
   const file=await p.request.get(base+'/local-game/assets/crew-'+i+'-'+g+'.webp');assert.ok(file.ok());
   const b=await file.body();assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.byteLength<28000);
  }
  rejectAsset=true;await p.reload();await p.locator('.f5-portrait').getByText('◈').waitFor();
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
