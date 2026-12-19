import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {consultationChoice,playAvailable} from './post21-ui-actions.mjs';
import {exerciseColdResume,exerciseInterruption} from './post21-ui-interruptions.mjs';
const key=process.env.POST21_CASE??'A';
const scenario={A:{crew:4},B:{crew:6},C:{crew:4,risky:true}}[key];
assert.ok(scenario,'POST21_CASE deve essere A, B o C');
const root=resolve(process.env.POST21_GAME_DIST??'dist');
const timeout=Number(process.env.POST21_TIMEOUT_MS??2400000);
const names=['Ada','Bruno','Carla','Dario','Elena','Fabio'].slice(0,scenario.crew);
const mime={'.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
const button=(page,name)=>page.getByRole('button',{name,exact:typeof name==='string'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const text=async l=>await l.isVisible()?((await l.innerText()).trim()):'';
test('POST-21 '+key+' · campagna reale senza seme fissato',{timeout:timeout+5000},async()=>{
 const begin=Date.now(), once=new Set(), external=[], errors=[], records=[];
 const campaignName='Campagna POST-21 '+key;
 let browser,tablet,phones=[],activeTurn=0,lastConsolidated=0,terminal=false,lastProgress=begin,lastSignature='',sector=1,selectedTurn=0;
 const trace=(item)=>{ const line={case:key,elapsedMs:Date.now()-begin,turn:activeTurn,...item};records.push(line);console.log('POST21 '+JSON.stringify(line)); };
 const server=createServer(async(req,res)=>{
  try{
   const file=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!file.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(file)]??'application/octet-stream');
   res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const port=server.address().port,origin='http://127.0.0.1:'+port;
 const local=url=>{const x=new URL(url);return x.hostname==='127.0.0.1'&&[port,9000,9099].includes(Number(x.port));};
 const click=(p,label)=>button(p,label).click({timeout:15000});
 const timeoutAt=begin+timeout;
 const tryClick=async(locator,category)=>{
  const available=async()=>!!locator&&await locator.isVisible().catch(()=>false)&&await locator.isEnabled({timeout:200}).catch(()=>false);
  if(!await available())return false;
  try { await locator.click({timeout:2000}); }
  catch(e) {if(!await available())return false;throw e;}
  if(typeof category==='string')trace({type:'action',category});
  return true;
 };
 const status=async()=>({
  turn:Number((await text(tablet.locator('#post17-turn'))).match(/[0-9]+/)?.[0]??0),
  scene:await tablet.locator('body').getAttribute('data-scene')??'',
  event:await text(tablet.locator('#post20-event-title')),
  prompt:await text(tablet.locator('#post16-next')),
  participation:await text(tablet.locator('#managed-phase'))
 });
 const tableLabels=['Inizia il primo turno','Apri il turno seguente','Applica le sostituzioni dovute','Consolida la successione militare','Prosegui dopo l’apertura','Vai all’ammutinamento','Prosegui senza votazione','Apri la consultazione','Chiudi le candidature dopo il confronto','Consolida esito','Prepara spedizione','Estrai evento','Prosegui','Concludi incontro','Vai alle attività di bordo','Intercetta trasmissione','Vai al rientro','Conferma fine turno','Verifica assenza di conferme','Verifica condizioni finali','Consolida il turno'];
 const stocks=async()=>Object.fromEntries(await tablet.locator('.f5-resources:visible').first().locator('div.f5-panel').evaluateAll(nodes=>nodes.map(el=>[el.querySelector('dt').textContent.trim(),Number(el.querySelector('dd').textContent.trim())])));
 const publicButtons=async()=> (await tablet.locator('#post16-main-area button:visible').allTextContents()).slice(0,30);
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  async function page(viewport) {
   const context=await browser.newContext({viewport,serviceWorkers:'block'});
   await context.route('**/*',r=>local(r.request().url())?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await context.routeWebSocket(/.*/,w=>local(w.url())?w.connectToServer():(external.push(new URL(w.url()).origin),w.close()));
   await context.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:undefined});Object.defineProperty(navigator,'clipboard',{value:undefined});});
   const p=await context.newPage();
   p.setDefaultTimeout(15000);
   p.on('dialog',d=>{
    const launch=p===tablet&&d.message()==='Inviare la squadra selezionata sul pianeta?';
    if(launch)trace({type:'dialog',category:'conferma invio spedizione'});
    const close=p===tablet&&d.message()==='Chiudere la partita su tutti i telefoni? Quando tornerai ripartirai dall’ultimo salvataggio.';
    if(close)trace({type:'dialog',category:'conferma chiusura per prova di ripresa'});
    return launch||close||/ritir|rientr|confermi|conferma|proseguire/i.test(d.message())?d.accept():d.dismiss();
   });
   p.on('pageerror',e=>errors.push(e.name));
   return p;
  }
  tablet=await page({width:1250,height:850});
  await tablet.goto(origin+'/game-tablet.html');await tablet.locator('#choose-new').click();
  await tablet.locator('#campaign-name').fill(campaignName);
  await tablet.locator('#new-campaign').click();await tablet.locator('#player-count').selectOption(String(scenario.crew));
  await tablet.locator('#new-campaign').click();
  for(const [i,name] of names.entries())await tablet.locator('#player-name-'+(i+1)).fill(name);
  await tablet.locator('#new-campaign').click();await tablet.locator('#new-campaign').click();
  await tablet.locator('#share-invite').click();await tablet.locator('#invite-link').waitFor();
  const link=await tablet.locator('#invite-link').inputValue();
  assert.equal(new URL(link).origin,origin);
  for(const [i,name] of names.entries()){
   const p=await page({width:[390,412,375,430,393,428][i],height:[844,915,812,932,852,926][i]});
   phones.push(p);
   await p.goto(link);await p.locator('#phone-seat').selectOption({label:name});
   await p.locator('#join').click();await click(tablet,'Conferma '+name);
  }
  await tablet.locator('#begin-managed').click();
  trace({type:'crew',count:scenario.crew,method:'Chromium loopback, UI only, seed unchanged'});
  const replacementAnswers=new WeakMap();
  const trackedEvents=new Set(), triedSectors=new Map(), mutinyObserved=new Set(), memory={risky:scenario.risky===true};
  gameLoop: while(Date.now()<timeoutAt){
   const observation=await status();
   if(observation.turn>0&&observation.turn!==activeTurn){
    activeTurn=observation.turn;trace({type:'turn',scene:observation.scene,status:'opened',stock:await stocks()});
   }
   if(observation.event){
    const stamp=activeTurn+':'+observation.event;
    if(!trackedEvents.has(stamp)){trackedEvents.add(stamp);trace({type:'event',title:observation.event});}
   }
   const end=tablet.getByRole('heading',{name:/Esito: (Vittoria|Sconfitta)/}).first();
   if(await end.isVisible()){
    terminal=true;
    trace({type:'terminal',result:(await end.innerText()).replace(/^Esito: /,''),consolidated:lastConsolidated,stock:await stocks(),ending:await text(tablet.getByRole('heading',{name:'Conclusione',exact:true}).locator('..')),method:'public tablet heading'});
    break;
   }
   const next=button(tablet,'Apri il turno seguente');
   if(await next.isVisible()&&await next.isEnabled()&&activeTurn>0&&activeTurn>lastConsolidated){
    lastConsolidated=activeTurn;
    const history=tablet.locator('#post19-signals-history');
    if(await history.isVisible()&&await history.getAttribute('open')===null)
     await history.locator('summary').click({timeout:4000});
    trace({type:'checkpoint',stock:await stocks(),clues:await history.locator('li:visible').allTextContents(),method:'visible next-turn button after confirmation'});
    const evidence=[];
    await exerciseInterruption({tablet,phones,click,turn:activeTurn,trace:evidence,once,link,names,scenario});
    await exerciseColdResume({tablet,phones,turn:activeTurn,trace:evidence,once,link,names,campaignName,enabled:key==='B'});
    for(const entry of evidence)trace({type:'interruption',evidence:entry});
    if(evidence.length)lastProgress=Date.now();
   }
   const relevant=JSON.stringify(observation);
   if(relevant!==lastSignature){lastSignature=relevant;lastProgress=Date.now();}
   if(Date.now()-lastProgress>35000){
    trace({type:'blocked',consolidated:lastConsolidated,feedback:await text(tablet.locator('#campaign-status')),phoneReceiptStates:await Promise.all(phones.map(async p=>{const t=await text(p.locator('#status'));return /non accettata|non inviata|non è partita/.test(t)?'respinta':/Scelta confermata/.test(t)?'confermata':/Scelta inviata/.test(t)?'inviata':/Non so ancora/.test(t)?'incerta':'altro';})),scene:observation.scene,event:observation.event,publicPrompt:observation.prompt,participation:observation.participation,buttons:await publicButtons()});
    assert.fail('Nessuna progressione osservabile per 35 s su '+observation.scene+' al turno '+activeTurn);
   }
   let moved=false;
   // At the turn opening, a player's displayed replacement selection
   // precedes the tablet's application and the move to consultation.
   const replacement=button(tablet,'Applica le sostituzioni dovute');
   const needsReplacement=await replacement.isVisible().catch(()=>false);
   if(needsReplacement){
    for(const p of phones){
     const choices=await button(p,/^Sostituzione /).all();
     const done=replacementAnswers.get(p)??new Set();
     replacementAnswers.set(p,done);
     for(const choice of choices){
      const label=await text(choice).catch(()=>'');
      const token=activeTurn+':'+label;
      if(!label||done.has(token))continue;
      if(await tryClick(choice,'scelta personale di sostituzione')){done.add(token);moved=true;break;}
     }
     if(moved)break;
    }
    if(moved){await sleep(250);continue;}
   }
   for(const label of tableLabels){
    if(needsReplacement&&['Vai all’ammutinamento','Prosegui dopo l’apertura'].includes(label))continue;
    if(await tryClick(button(tablet,label),label)){moved=true;break;}
   }
   if(moved){await sleep(250);continue;}
   // Only the ordinary decisions presented on each phone are eligible.
   // In B make the negative preliminary responses concurrently once.
   if(key==='B'&&activeTurn>1&&!once.has('simultaneous-poll')){
    const votes=[];
    for(const p of phones){
     const vote=button(p,'Non chiedere ammutinamento');
     if(await vote.isVisible()&&await vote.isEnabled())votes.push(vote);
    }
    if(votes.length>=2){
     if((await status()).turn!==activeTurn)continue gameLoop;
     const clicks=await Promise.all(votes.map(vote=>tryClick(vote)));
     once.add('simultaneous-poll');
     trace({type:'interruption',evidence:'Consultazione: '+clicks.filter(Boolean).length+' tocchi concorrenti su telefoni indipendenti; l’ordine di consegna non è presunto.'});
     if(clicks.some(Boolean)){mutinyObserved.add(activeTurn);await sleep(250);continue;}
    }
   }
   for(const p of phones){
    const vote=await consultationChoice(p,memory);
    if(!vote)continue;
    const confirmedTurn=(await status()).turn;
    if(confirmedTurn!==activeTurn)continue gameLoop;
    assert.notEqual(confirmedTurn,1,'Consultazione imprevista nel primo turno');
    if(await tryClick(vote,'risposta alla consultazione')){mutinyObserved.add(confirmedTurn);moved=true;break;}
   }
   if(moved){await sleep(250);continue;}
   for(const p of phones){if(await tryClick(button(p,/^Approva [1-9]{3}$/).first(),'conferma personale doppio comando')){moved=true;break;}}
   if(moved){await sleep(250);continue;}
   if(observation.scene==='navigation'){
    const confirm=button(tablet,'Conferma salto');
    if(await confirm.isVisible()&&await confirm.isEnabled()){
     const selected=(await text(tablet.locator('#post17-route-target'))).match(/Destinazione ([1-9]{3})/)?.[1];
     if(await tryClick(confirm,'salto')){
      selectedTurn=activeTurn;
      if(selected)trace({type:'route',coord:selected,method:scenario.risky?'ultima candidata visibile non esclusa':'prima candidata visibile non esclusa; cambia settore se necessario'});
      await sleep(350);continue;
     }
    }
    const cells=tablet.getByRole('button',{name:/^[1-9]{3} · candidata$/}).and(tablet.locator('button:visible:enabled'));
    if(selectedTurn!==activeTurn&&await cells.count()>0 && await tryClick(scenario.risky?cells.last():cells.first(),'seleziona coordinata')){await sleep(200);continue;}
    const nav=tablet.getByRole('group',{name:'Settori galattici'});
    if(selectedTurn!==activeTurn&&await nav.isVisible()){
     const used=triedSectors.get(activeTurn)??new Set();
     used.add(sector);
     const nextSector=[1,2,3,4,5,6,7,8,9].find(s=>!used.has(s));
     triedSectors.set(activeTurn,used);
     if(nextSector&&await tryClick(button(nav,'Settore '+nextSector),'seleziona settore')){
      sector=nextSector;await sleep(200);continue;
     }
    }
   }
   if(await playAvailable({tablet,phones,click:tryClick,trace,memory,scenario,turn:activeTurn})){await sleep(300);continue;}
   if(await tryClick(button(tablet,'Termina attività di bordo'),'termina attività di bordo')){await sleep(350);continue;}
   for(const p of phones){if(await tryClick(button(p,'Conferma fine turno'),'conferma fine turno personale')){moved=true;break;}}
   if(moved){await sleep(350);continue;}
   await sleep(90);
  }
  if(!terminal)trace({type:'external-timeout',timeoutMs:timeout,consolidated:lastConsolidated});
  assert.equal(terminal,true,'esito nativo non raggiunto; non è una sconfitta in gioco');
  trace({type:'coverage',consultationTurns:[...mutinyObserved]});
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
 }catch(error){
  if(!records.some(x=>x.type==='blocked'||x.type==='external-timeout')){
   const snapshot=tablet?await status().catch(()=>({})):{};
   trace({type:'failure',reason:error.code??error.name,consolidated:lastConsolidated,...snapshot,buttons:tablet?await publicButtons().catch(()=>[]):[]});
  }
  throw error;
 }finally{
  await browser?.close();
  await new Promise(r=>server.close(r));
 }
});
