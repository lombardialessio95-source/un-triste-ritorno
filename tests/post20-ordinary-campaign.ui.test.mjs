import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';

const mime={'.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
const root=resolve(process.env.POST20_GAME_DIST??'dist');
const route=['111','119','141','145','213','215','228','241','281','899'];
const names=['Ada','Bruno','Carla','Dario'];
const portNumber=9000,authPort=9099;
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const click=(page,name)=>button(page,name).click({timeout:15000});
const until=async(condition,label,timeout=14000)=>{
 const deadline=Date.now()+timeout;
 while(!await condition().catch(()=>false)) {
  if(Date.now()>deadline)throw Error(label);
  await new Promise(resolve=>setTimeout(resolve,75));
 }
};

test('POST-20-C: normale, quattro telefoni, dieci turni effettivi fino alla vittoria',{timeout:360000},async()=>{
 // Emulator startup is intentionally not part of this harness. Run only on an
 // independently verified local Auth + RTDB fixture; never use it in production.
 const candidate=await readFile(resolve(root,'network/firebase-sdk.mjs'),'utf8');
 assert.match(candidate,/demo-un-triste-ritorno/,'serve bundle emulatore, non quello operativo');
 assert.doesNotMatch(candidate,/const activeFirebaseConfig=/,'bundle inatteso');
 const server=createServer(async(req,res)=>{
  try{
   const file=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!file.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(file)]??'application/octet-stream');
   res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const port=server.address().port,origin='http://127.0.0.1:'+port, external=[], errors=[], trace=[];
 const local=url=>{const x=new URL(url);return x.hostname==='127.0.0.1'&&[port,portNumber,authPort].includes(Number(x.port));};
 let browser,tablet,phones=[];
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  async function page(viewport) {
   const context=await browser.newContext({viewport,serviceWorkers:'block'});
   await context.route('**/*',r=>local(r.request().url())?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await context.routeWebSocket(/.*/,w=>local(w.url())?w.connectToServer():(external.push(new URL(w.url()).origin),w.close()));
   await context.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:undefined});Object.defineProperty(navigator,'clipboard',{value:undefined});});
   const p=await context.newPage();
   p.setDefaultTimeout(15000);
   p.on('dialog',d=>d.accept());
   p.on('pageerror',e=>errors.push(e.message));
   return p;
  }
  tablet=await page({width:1250,height:850});
  await tablet.addInitScript(()=>{
   const real=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=x=>x instanceof Uint32Array&&x.length===1?(x[0]=9,x):real(x);
  });
  await tablet.goto(origin+'/game-tablet.html');
  await tablet.locator('#choose-new').click();
  await tablet.locator('#campaign-name').fill('Campagna lunga ordinaria');
  await tablet.locator('#new-campaign').click();
  await tablet.locator('#player-count').selectOption('4');
  await tablet.locator('#new-campaign').click();
  for(const [i,name] of names.entries())await tablet.locator('#player-name-'+(i+1)).fill(name);
  await tablet.locator('#new-campaign').click();
  await tablet.locator('#new-campaign').click();
  await tablet.locator('#share-invite').click();
  await tablet.locator('#invite-link').waitFor();
  const link=await tablet.locator('#invite-link').inputValue();
  assert.equal(new URL(link).origin,origin);
  for(const [i,name] of names.entries()){
   const p=await page({width:[390,412,375,430][i],height:[844,915,812,932][i]});
   phones.push(p);
   await p.goto(link);
   await p.locator('#phone-seat').selectOption({label:name});
   await p.locator('#join').click();
   await click(tablet,'Conferma '+name);
  }
  await tablet.locator('#begin-managed').click();
  const action=async(p,name)=>{
   await click(p,name);
   trace.push([await tablet.locator('#post17-turn').innerText().catch(()=>''),p===tablet?'plancia':names[phones.indexOf(p)],name]);
  };
  const branch=async(...entries)=>{
   let selected;
   await until(async()=>{
    for(const entry of entries){
     const b=button(...entry);
     if(await b.isVisible()&&await b.isEnabled()){selected=entry;return true;}
    }
    return false;
   },'Manca il comando previsto: '+entries.map(([,label])=>label).join(', '));
   await action(...selected);
  };
  for(const [i,coord] of route.entries()){
   const n=i+1;
   await action(tablet,n===1?'Inizia il primo turno':'Apri il turno seguente');
   if(n===1){
    await tablet.getByRole('group',{name:'Settori galattici'}).waitFor();
    for(const p of phones)assert.equal(await button(p,'Non chiedere ammutinamento').count(),0);
   }else{
    // Autonomy also opens the consultative stage in some builds. The explicit
    // opening click is optional; the three individual responses are not.
    const open=button(tablet,'Apri la consultazione');
    if(await open.isVisible()&&await open.isEnabled()){
     await click(tablet,'Apri la consultazione').catch(async error=>{
      if(!await button(phones[1],'Non chiedere ammutinamento').isVisible())throw error;
     });
    }
    for(const p of phones.slice(1))await action(p,'Non chiedere ammutinamento');
   }
   await action(tablet,'Settore '+coord[0]);
   await action(tablet,coord+' · candidata');
   await action(tablet,'Conferma salto');
   if(n===10){
    await tablet.getByRole('heading',{name:/Vittoria/}).first().waitFor();
    trace.push(['Turno 10','plancia','Vittoria']);
    break;
   }
   if(n===1){
    const sheet=tablet.getByRole('group',{name:'Squadra di sbarco'});
    await sheet.waitFor();
    await sheet.getByRole('button',{name:'Comandante / Medico',exact:true}).click();
    await action(tablet,'Invia e sbarca');
    const map=tablet.locator('#game-dungeon');
    const at=i=>until(async()=>await map.locator('svg title').filter({hasText:new RegExp('^Stanza '+i+' · Equipaggio: Comandante')}).count()===1,'La miniatura non raggiunge la stanza '+i);
    await at(1);
    if(process.env.POST26_ORDINARY_MOVES)await until(async()=>await phones[0].locator('[data-planet-communications="active"]').count()===1&&await tablet.locator('[data-planet-communications="active"]').count()===1,'radio attiva confermata su telefono e plancia');
    await action(tablet,'Scegli Comandante / Medico dall’equipaggio');
    if(process.env.POST26_ORDINARY_MOVES){
     const label='Entra nella stanza 2';
     assert.equal(await button(phones[1],label).count(),0);
     await action(phones[0],label);
     await at(2);
     await action(tablet,'Entra nella stanza 3');await at(3);
    }else{
     for(const [label,room] of [['Entra nella stanza 2',2],['Entra nella stanza 3',3]]){
      await action(tablet,label);await at(room);
     }
    }
    await action(tablet,'Raccogli risorsa');
    await action(tablet,'Entra nella stanza 4');await at(4);
    const nextRoom=button(tablet,'Entra nella stanza 3'),attack=button(tablet,'Attacca il nemico 1');
    for(let round=0;round<6;round++){
     await until(async()=>await nextRoom.isEnabled().catch(()=>false)||await attack.isEnabled().catch(()=>false),'azione del round o rientro');
     if(await nextRoom.isEnabled().catch(()=>false))break;
     const stamp=await phones[0].locator('#surface').getAttribute('data-stamp');
     await action(tablet,'Attacca il nemico 1');
     await until(async()=>await phones[0].locator('#surface').getAttribute('data-stamp')!==stamp,'round confermato sul telefono');
    }
    await nextRoom.waitFor();
    for(const [label,room] of [['Entra nella stanza 3',3],['Entra nella stanza 2',2],['Torna all’ingresso',1]]){
     await action(tablet,label);await at(room);
    }
    await action(tablet,'Rientra sulla nave');
   }
   if(n===2){
    await tablet.locator('#post20-event-title').filter({hasText:'Un segnale disperato'}).waitFor();
    assert.equal(await button(tablet,'Prosegui').isVisible(),false);
    await action(phones[1],'Suggerisci: Rinuncia');
    assert.equal(await button(tablet,'Prosegui').isVisible(),false);
    await action(phones[0],'Rinuncia');
    await tablet.locator('#post20-event-result').waitFor();
    await action(tablet,'Prosegui');
   }
   // The approach command is an automatic host step. Never race it with a
   // click on a button that correctly disappears while the scene advances.
   await action(tablet,'Termina attività di bordo');
   await action(tablet,'Intercetta trasmissione');
   const goBack=button(tablet,'Vai al rientro');
   const puzzle=phones[3].getByRole('button',{name:/Decifra l’indizio/}).first();
   await until(async()=>await goBack.isEnabled().catch(()=>false)||await puzzle.isVisible(),'Rientro o enigma personale atteso');
   if(!await goBack.isEnabled().catch(()=>false)){
    await puzzle.click();
    await phones[3].getByRole('heading',{name:'Memorizza la sequenza'}).waitFor();
    const digits=await phones[3].locator('.phone-puzzle .phone-puzzle-tiles li').allTextContents();
    assert.ok(digits.length>0);
    await action(phones[3],'Nascondi la sequenza');
    for(const digit of digits)await action(phones[3],'Aggiungi '+digit);
    await action(phones[3],'Conferma risposta');
    await phones[3].locator('.phone-puzzle-result').filter({hasText:'Decifrazione riuscita'}).waitFor();
   }
   await action(tablet,'Vai al rientro');
   await branch([tablet,'Conferma fine turno'],[phones[0],'Conferma fine turno']);
   await until(async()=>await button(tablet,'Apri il turno seguente').isEnabled(),'Turno '+n+' non consolidato');
   console.log(JSON.stringify({turn:n,coordinate:coord,status:'consolidato'}));
  }
  for(const p of phones)assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'nessun overflow orizzontale');
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
 }catch(error){
  console.error(JSON.stringify({trace,errors,external,visible:await Promise.all([tablet,...phones].filter(Boolean).map(p=>p.locator('body').innerText().then(x=>x.slice(0,2000)).catch(()=>'')))}));
  throw error;
 }finally{
  await browser?.close();
  await new Promise(r=>server.close(r));
 }
});
