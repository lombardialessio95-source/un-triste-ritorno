import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCampaign,createSoloCampaign } from '../dist/game/f1/campaign.js';
import { commandAuthority,recordDeaths } from '../dist/game/f1/crew.js';
import { applyHostEffect } from '../dist/game/f1/turn.js';
import { localSettings,setup,suggest } from '../dist/game/f5/local-config.js';
import { startLocal,restoreLocal,restoreSolo } from '../dist/game/f5/local-session.js';
import { openSpaceEvent,emptySpaceEvents,isSpaceEventAdmissible } from '../dist/game/f4/events.js';
import { markAct } from '../dist/game/f5/local-signals.js';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const folder=fileURLToPath(new URL('../dist/',import.meta.url));
const types={html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',svg:'image/svg+xml'};
const solo={id:'solo',players:[{id:'p0',name:'Tu'}],baseHp:localSettings.baseHp,
 assignments:[{id:'s0',holder:'p0',label:'Sicurezza',role:'security'}]};
test('POST-11 model: one real player; preserve role, first replacement, ordinary final loss; reject multiplayer/solo cross-restore',()=>{
 assert.throws(()=>createCampaign(solo),/campaign-size/);
 assert.equal(createCampaign(setup(3,['Uno','Due','Tre'],suggest(3),[])).localSolo,undefined);
 const s=createSoloCampaign(solo);
 assert.equal(s.slots.length,1);assert.equal(s.players.length,1);
 assert.equal(commandAuthority(s).kind,'ordinary');assert.equal(s.slots[0].role,'security');
 const trial=startLocal(solo,'logic',{solo:true,seed:9}),cp=trial.checkpoint();
 assert.equal(restoreSolo(cp.snapshot,'new-epoch').roster().length,1);
 assert.throws(()=>restoreLocal(cp.snapshot,'new-epoch'),/Different campaign mode/);
 const group=startLocal(setup(3,['Uno','Due','Tre'],suggest(3),[])).checkpoint();
 assert.throws(()=>restoreSolo(group.snapshot,'new-epoch'),/Different campaign mode/);
 const dead=recordDeaths({...s,phase:'encounter'},[{slot:'s0',public:true}]).state;
 assert.equal(dead.outcome,null);
 assert.equal(applyHostEffect({...dead,phase:'commanderConfirm'},{kind:'continueUnstaffed'},solo.baseHp).reason,undefined);
 const recovered=applyHostEffect({...dead,phase:'opening',turn:2},{kind:'replaceOpening',choices:[]},solo.baseHp).state;
 assert.equal(recovered.slots[0].role,'security');assert.equal(recovered.slots[0].incarnation,2);
 assert.equal(recordDeaths(recovered,[{slot:'s0',public:true}]).state.outcome,'defeat');
 const w={...cp.snapshot,campaign:{...s,phase:'encounter'},events:emptySpaceEvents()};
 assert.equal(isSpaceEventAdmissible(w,'S01',markAct(w)),false);
 assert.equal(openSpaceEvent(w,markAct(w)).ok,true); // Ordinary event reducer remains available.
});

test('POST-11 model: an ordinary event supplies a clue; all four real puzzles can decode it',()=>{
 for(const kind of ['memory','symbols','number','logic']){
   const game=startLocal(solo,'memory',{solo:true,seed:3});
   game.setSoloPuzzle(kind);
   assert.equal(game.boardAction('begin'),undefined);
   assert.equal(game.continueAutomatic(),undefined);
   assert.equal(game.propose('p0','112'),undefined);
   assert.equal(game.boardAction('event'),undefined);
   assert.equal(game.narration()?.key,'P08');
   assert.equal(game.boardAction('step'),undefined);
   const clue=game.publicView('1').ciphers[0];
   assert.ok(clue);
   assert.equal(game.phoneAction('p0','s0','decrypt:'+clue),undefined);
   const p=game.personalView('p0').challenges[0].puzzle;
   assert.equal(p.kind,kind);
   let solution;
   if(kind==='memory'||kind==='symbols'){
     solution=p.sequence;
     assert.equal(game.hide(clue),undefined);
     assert.equal(game.personalView('p0').challenges[0].puzzle.sequence,undefined);
   }else if(kind==='number')solution=p.prefix.at(-1)+p.prefix[1]-p.prefix[0];
   else {
     const next=new Map(p.before), targets=new Set(next.values());
     solution=[];
     for(let token=p.tokens.find(x=>!targets.has(x));token;token=next.get(token))solution.push(token);
   }
   assert.equal(game.answer('p0',clue,solution),undefined);
   assert.equal(game.publicView('1').clues[0].id,clue);
 }
});

test('POST-11 Chromium: complete three turns with combat and events; resume checkpoints offline',async t=>{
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
 const browserContext=await browser.newContext({viewport:{width:390,height:844}});
 const page=await browserContext.newPage();
 const problems=[],traffic=[];
 page.on('pageerror',e=>problems.push(e.message));
 browserContext.on('request',r=>traffic.push(r.url()));
 await page.addInitScript(()=>{
   const real=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=xs=>xs instanceof Uint32Array&&xs.length===1?(xs[0]=9,xs):real(xs);
 });
 await page.goto(origin+'/index.html');
 await page.getByText('Altre modalità',{exact:true}).click();
 await page.getByRole('link',{name:'Partita singola',exact:true}).click();
 await page.locator('#offline-state').getByText(/Disponibile senza connessione/).waitFor();
 const hit=label=>page.getByRole('button',{name:label,exact:true}).click({timeout:4000});
 await page.getByLabel('Personaggio').selectOption('security');
 await hit('Crea partita singola');
 await page.getByText('Partita salvata.',{exact:true}).waitFor();
 const competing=await browserContext.newPage();
 await competing.goto(origin+'/local-game/single.html');
 await competing.getByRole('button',{name:'Riprendi partita singola',exact:true}).click();
 await page.evaluate(async()=>{
   const before=await indexedDB.databases();
   if(before.length!==1||before[0].name!=='utr-post11-partita-singola')throw Error('Storage crossed modes');
 });
 assert.equal(await page.getByLabel('Gioca come').count(),0);
 await hit('Inizia il primo turno');await hit('Avanza passaggi automatici');
 await hit('111 · candidata');await hit('Proponi 111');
 await hit('Prepara spedizione');
 await hit('Invia squadra scelta');
 await hit('Entra in d1_r1');await hit('Entra in d1_r2');await hit('Raccogli fuel');await hit('Entra in d1_r3');
 await hit('Attacca d1_r3_foe0 · 30 PV');await hit('Risolvi i round pronti');
 await hit('Attacca d1_r3_foe0 · 5 PV');await hit('Risolvi i round pronti');
 await hit('Entra in d1_r2');await hit('Entra in d1_r1');await hit('Entra in d1_r0');await hit('Rientra sulla nave');
 await hit('Concludi incontro');await hit('Termina attività di bordo');await hit('Intercetta trasmissione');
 await hit('Vai al rientro');await hit('Prosegui: Rientro');
 await hit('Conferma fine turno');await hit('Avanza passaggi automatici');
 await page.getByText('Turno salvato.',{exact:true}).waitFor();
 // Force only the application-level expected revision check using the existing
 // storage module through a second client; never alter the successful game.
 const stale=await competing.evaluate(async()=>{
   const {readSoloSave,writeSoloSave}=await import('/game/f5/solo-save.js');
   const saved=await readSoloSave();
   try{await writeSoloSave(saved.snapshot,'older-revision');return false;}
   catch(e){return String(e).includes('Un’altra scheda')&&(await readSoloSave()).revision===saved.revision;}
 });
 assert.equal(stale,true);
 await competing.close();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 assert.equal(await page.evaluate(async()=>(await indexedDB.databases()).map(x=>x.name).join()),'utr-post11-partita-singola');
 await browserContext.setOffline(true);
 await page.reload();
 await hit('Riprendi partita singola');
 await hit('Apri il turno seguente');
 assert.ok(await page.getByRole('heading',{name:'Turno 2',exact:true}).count());
 const savedTurn=()=>page.evaluate(async()=>{
   const {readSoloSave}=await import('/game/f5/solo-save.js');
   const saved=await readSoloSave();
   return [saved.snapshot.campaign.turn,saved.revision];
 });
 const checkpoint1=await savedTurn();assert.equal(checkpoint1[0],1);
 async function eventTurn(coordinate, title) {
   await hit('Avanza passaggi automatici');
   await hit(coordinate+' · candidata');await hit('Proponi '+coordinate);
   await hit('Estrai evento');
   await page.getByRole('img',{name:'Illustrazione pubblica dell’evento'}).waitFor();
   await page.getByText(title,{exact:true}).first().waitFor();
 }
 async function finishTurn(){
   await hit('Concludi evento verificato');
   await hit('Termina attività di bordo');
   await hit('Intercetta trasmissione');await hit('Vai al rientro');await hit('Prosegui: Rientro');
   await hit('Conferma fine turno');await hit('Avanza passaggi automatici');
   await page.getByText('Turno salvato.',{exact:true}).waitFor();
 }
 await eventTurn('119','Il debito alieno');
 // Closing mid-turn discards only unconsolidated work, not the last full turn.
 await page.reload();await hit('Riprendi partita singola');
 assert.equal(await page.getByRole('button',{name:'Apri il turno seguente',exact:true}).count(),1);
 assert.deepEqual(await savedTurn(),checkpoint1);
 await hit('Apri il turno seguente');await eventTurn('119','Il debito alieno');await hit('Evento: decline');await finishTurn();
 const checkpoint2=await savedTurn();assert.equal(checkpoint2[0],2);assert.notEqual(checkpoint2[1],checkpoint1[1]);
 await hit('Apri il turno seguente');await eventTurn('125','Tempesta ionica');await finishTurn();
 const checkpoint3=await savedTurn();assert.equal(checkpoint3[0],3);assert.notEqual(checkpoint3[1],checkpoint2[1]);
 await page.reload();await hit('Riprendi partita singola');
 assert.deepEqual(await savedTurn(),checkpoint3);
 await hit('Apri il turno seguente');
 await page.getByRole('heading',{name:'Turno 4',exact:true}).waitFor();
 assert.deepEqual(problems,[]);
 assert.deepEqual(traffic.filter(url=>!url.startsWith(origin)||url.includes('/network/')||url.includes('firebase')),[]);
});
