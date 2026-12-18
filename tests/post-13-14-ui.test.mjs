import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml'};
const shots=process.env.POST13_SCREENSHOTS;
const start=async path=>{
 const root=resolve(path);
 const server=createServer(async(req,res)=>{
  try{const p=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(p)]??'application/octet-stream');res.end(await readFile(p));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));return {origin:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(ok=>server.close(ok))};
};
const seed=page=>page.evaluate(async()=>{
 const {prepareGame}=await import('/game/f5/session-port.js');
 const {LocalAuthority}=await import('/saves/local-authority.js');
 const {genesisDomain}=await import('/saves/persistent.js');
 const results=[];
 for(const [name,space] of [['Bersaglio','ordinary'],['Riserva','ordinary'],['Demo separata','demo']]){
  const {checkpoint:c}=await prepareGame(['Ada','Bruno','Carla']);
  const d=await genesisDomain(c.campaignId,c.players,c.domain.version,{...c.domain.snapshot,campaignLabel:{name,createdAt:Date.now()}},c.checkpointId);
  const a=await LocalAuthority.open(d.campaignId,d,undefined,undefined,space);await a.close();results.push(d.campaignId);
 }
 return results;
});
test('POST-13/14: menu, plancia e telefono responsive; cancellazione locale e protezioni',{timeout:90000},async()=>{
 const app=await start('dist'),baseline=shots&&process.env.POST13_BASELINE?await start(process.env.POST13_BASELINE):null;
 const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 try{
  if(shots)await mkdir(shots,{recursive:true});
  const context=await browser.newContext({viewport:{width:1024,height:768},acceptDownloads:true,serviceWorkers:'block'});const page=await context.newPage();page.setDefaultTimeout(7500);
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const snap=async label=>{if(shots)await page.screenshot({path:resolve(shots,label+'.png'),animations:'disabled'});};
  async function catalog(origin){await page.goto(origin+'/game-tablet.html');const ids=await seed(page);await page.locator('#choose-resume').click();await page.getByText(/Bersaglio/, {exact:false}).first().waitFor();return ids;}
  async function fixtures(origin,tag){
   await page.setViewportSize({width:1024,height:768});await page.goto(origin+'/index.html');await snap('menu-'+tag);
   await catalog(origin);await snap('catalogo-'+tag);
   await page.goto(origin+'/local-game/index.html');await page.getByRole('button',{name:'Avvia partita locale',exact:true}).click();await snap('plancia-'+tag);
   await page.getByRole('button',{name:'Inizia il primo turno',exact:true}).click();
   if(tag==='prima'){await page.getByRole('button',{name:'Vai all’ammutinamento',exact:true}).click();await page.getByRole('button',{name:'Apri la consultazione',exact:true}).click();}
   await page.setViewportSize({width:390,height:844});await page.getByLabel('Gioca come').selectOption('p1');
   await page.getByRole('button',{name:'Non chiedere ammutinamento',exact:true}).waitFor();await snap('scheda-voto-'+tag);
  }
  if(baseline){await fixtures(baseline.origin,'prima');await fixtures(app.origin,'dopo');}
  for(const [width,height] of [[1024,768],[768,1024],[360,800],[390,844]]){
   await page.setViewportSize({width,height});
   for(const pathname of ['/index.html','/game-tablet.html','/game-phone.html']){
    await page.goto(app.origin+pathname);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),pathname+' a '+width);
   }
  }
  await page.goto(app.origin+'/index.html');
  assert.equal(await page.locator('h1 img').evaluate(i=>i.complete&&i.naturalWidth>0),true);
  await page.getByText('Altre modalità',{exact:true}).click();
  assert.ok(await page.getByRole('link',{name:'Partita singola',exact:true}).isVisible());
  assert.ok(await page.getByRole('link',{name:'Modalità prova',exact:true}).isVisible());
  const ids=shots&&baseline?(await page.goto(app.origin+'/game-tablet.html'),
   await page.evaluate(async()=>{const {savedCampaigns}=await import('/saves/local-authority.js');return (await savedCampaigns('utr-f5-1')).filter(x=>x.name==='Bersaglio'||x.name==='Riserva').sort((a,b)=>a.name.localeCompare(b.name)).map(x=>x.id).concat((await savedCampaigns('utr-f5-1','demo')).map(x=>x.id));})):null;
  await page.goto(app.origin+'/game-tablet.html');const records=ids??await seed(page);
  const read=()=>page.evaluate(async ids=>{const {hasSavedCampaign}=await import('/saves/local-authority.js');return Promise.all(ids.map((id,i)=>hasSavedCampaign(id,i===2?'demo':'ordinary')));},records);
  const options=()=>page.getByText('Opzioni per Bersaglio',{exact:true});
  const trigger=()=>page.getByRole('button',{name:'Elimina da questo tablet',exact:true});
  async function confirmDialog(){await options().click();await trigger().click();}
  await page.locator('#choose-resume').click();await confirmDialog();
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Annulla');
  await page.getByRole('button',{name:'Annulla',exact:true}).click();assert.deepEqual(await read(),[true,true,true]);
  const other=await page.context().newPage();await other.goto(app.origin+'/game-tablet.html');
  await other.evaluate(async id=>{const {LocalAuthority}=await import('/saves/local-authority.js');window.testAuthority=await LocalAuthority.open(id);},records[0]);
  const eliminate=()=>page.getByRole('button',{name:'Elimina salvataggio locale',exact:true}).click();
  await trigger().click();await eliminate();await page.getByText(/Non ho eliminato il salvataggio/).waitFor();
  assert.deepEqual(await read(),[true,true,true]);
  await other.evaluate(()=>window.testAuthority.close());await other.close();
  await page.reload();await page.locator('#choose-resume').click();await confirmDialog();
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Scarica una copia prima'}).click();assert.match((await download).suggestedFilename(),/\.json$/);
  await eliminate();await page.getByText('Salvataggio eliminato da questo tablet.',{exact:true}).waitFor();await page.reload();
  assert.deepEqual(await read(),[false,true,true]);assert.deepEqual(errors,[]);
 }finally{await browser.close();await app.close();await baseline?.close();}
});
