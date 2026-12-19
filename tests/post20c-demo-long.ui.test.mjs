import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(process.env.POST20_GAME_DIST??'dist');
const mime={'.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
const evidence=`
 import {openGame as original} from './firebase-sdk.mjs';
 export async function openGame(...args){const result=await original(...args);globalThis.post12proof=result;return result;}
`;
test('POST-20-C · ten demo turns with two virtual companions, restart and victory',{timeout:420000},async()=>{
 const server=createServer(async(req,res)=>{
  try{const p=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(p)]??'application/octet-stream');
   if(p.endsWith('/network/post12-evidence.mjs'))return res.end(evidence);
   const body=await readFile(p);
   res.end(/\/ui\/game-(tablet|phone)\.js$/.test(p)?String(body).replace('../network/firebase-sdk.mjs','../network/post12-evidence.mjs'):body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 const options=process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{};
 const errors=[],external=[];
 let tabletBrowser,phoneBrowser,tablet;
 const wait=async(fn,label)=>{const end=Date.now()+15000;while(!await fn().catch(()=>false)){
  if(Date.now()>end)throw Error(label+' '+JSON.stringify(errors)+' '+(await tablet?.locator('body').innerText()).slice(0,1200));
  await new Promise(r=>setTimeout(r,80));
 }};
 const hit=async(page,name)=>page.getByRole('button',{name,exact:true}).click({timeout:12000}).catch(async e=>{throw Error(name+': '+(await page.locator('body').innerText()).slice(0,2000),{cause:e});});
 try{
  [tabletBrowser,phoneBrowser]=await Promise.all([chromium.launch(options),chromium.launch(options)]);
  async function context(browser,viewport){
   const c=await browser.newContext({serviceWorkers:'block',viewport});
   const local=url=>new URL(url).hostname==='127.0.0.1'&&[String(server.address().port),'9000','9099'].includes(new URL(url).port);
   await c.route('**/*',r=>local(r.request().url())?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await c.routeWebSocket(/.*/,w=>local(w.url())?w.connectToServer():(external.push(new URL(w.url()).origin),w.close()));
   await c.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:undefined});Object.defineProperty(navigator,'clipboard',{value:undefined});});
   return c;
  }
  const tc=await context(tabletBrowser,{width:1250,height:850}),pc=await context(phoneBrowser,{width:390,height:844});
  tablet=await tc.newPage();tablet.on('dialog',d=>d.accept());const phone=await pc.newPage();
  await tc.addInitScript(()=>{const original=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=x=>x instanceof Uint32Array&&x.length===1?(x[0]=9,x):original(x);});
  for(const p of [tablet,phone]){p.setDefaultTimeout(7500);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});}
  await tablet.goto(origin+'/index.html');await tablet.getByRole('link',{name:/Demo con tablet e telefono/}).click();await tablet.waitForLoadState('load');
  await tablet.locator('#choose-new').click();await tablet.locator('#campaign-name').fill('Demo banco');
  await tablet.locator('#new-campaign').click();await tablet.locator('#player-name-1').fill('Alessio');
  await tablet.locator('#new-campaign').click();await tablet.locator('#new-campaign').click();
  async function invitation(){
   await wait(async()=>await tablet.locator('#share-invite').isVisible()&&await tablet.locator('#share-invite').isEnabled(),'invite ready');await tablet.locator('#share-invite').click();await tablet.locator('#invite-link').waitFor();
   assert.equal(await tablet.locator('#invite-qr svg').count(),1);
   return tablet.locator('#invite-link').inputValue();
  }
  const link=await invitation();assert.match(link,/game-phone\.html\?demo=1#invito=[a-f0-9]{32}$/);
  const connect=async confirm=>{
   if(phone.url()===link)await phone.reload();else await phone.goto(link);await phone.locator('#phone-seat').selectOption({label:'Alessio'});
   assert.equal(await phone.locator('#phone-seat option').count(),2);
   await phone.locator('#join').click();
   if(confirm)await hit(tablet,'Conferma Alessio');
   await phone.locator('#surface').waitFor();
   await wait(async()=> (await tablet.locator('#demo-connection').textContent()).includes('Due compagni collegati'),'automatic virtual admissions');
  };
  await connect(true);
  const peers=()=>tablet.frames().filter(f=>new URL(f.url()).searchParams.has('virtual'));
  async function identities(){
   const frames=peers();assert.equal(frames.length,2);
   return Promise.all([tablet,phone,...frames].map(p=>p.evaluate(()=>post12proof.uid)));
  }
  const first=await identities();assert.equal(new Set(first).size,4);
  const key=new URL(link).hash.slice(8);
  const registered=async()=>await tablet.evaluate(async key=>{
   const t=post12proof,{room}=await t.readServer('campaignInvites/'+key+'/entry');
   return {room,hosts:t.uid,phones:await t.readServer('rooms/'+room+'/players')};
  },key);
  const reg=await registered();assert.deepEqual(Object.values(reg.phones).sort(),first.slice(1).sort());
  await tablet.locator('#begin-managed').click();
  const ready=async p=>await p.locator('#surface').getAttribute('data-ready')==='true';
  const save=async()=>tablet.evaluate(async()=>{
   const db=await new Promise((ok,fail)=>{const r=indexedDB.open('utr-post12b-demo-campaigns',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
   try{
    const rows=await new Promise((ok,fail)=>{const r=db.transaction('authority').objectStore('authority').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
    return JSON.parse(rows[0].proof);
   }finally{db.close();}
  });
  const initial=await save();
  assert.equal(initial.domain.snapshot.campaign.crewFormat,'reduced-v1');
  assert.equal(initial.domain.snapshot.campaign.slots.length,3);
  assert.deepEqual(initial.domain.snapshot.campaign.slots.map(x=>x.label),['Comandante / Medico','Primo ufficiale / Sicurezza','Ingegnere / Comunicazioni']);
  // Controlled routing plan, read only from the seeded initial checkpoint.
  // The actual participants still click every sector, coordinate and jump.
  const galaxy=initial.domain.snapshot.galaxy;
  const fixtureStops=['119',...Object.keys(galaxy.locations).filter(c=>galaxy.locations[c]==='merchant').sort().slice(0,7)];
  assert.equal(galaxy.locations[fixtureStops[0]],'event');
  assert.equal(fixtureStops.length,8);
  async function ordinaryInterception(){
   await hit(tablet,'Intercetta trasmissione');
   const goBack=tablet.getByRole('button',{name:'Vai al rientro',exact:true});
   const signal=tablet.locator('#post19-signals-status');
   await wait(async()=>await goBack.isVisible()||(await signal.textContent()).includes('attesa di decifrazione'),'intercettazione o rientro');
   if(!await goBack.isVisible()){
    await tablet.locator('#post17-tools-open').click();
    const group=tablet.locator('#demo-frames details').nth(1);
    await group.locator('summary').click();
    const listener=peers()[1];
    await listener.getByRole('button',{name:/Decifra l’indizio/}).first().click();
    await listener.getByRole('heading',{name:'Memorizza la sequenza'}).waitFor();
    const digits=await listener.locator('.phone-puzzle .phone-puzzle-tiles li').allTextContents();
    assert.ok(digits.length>0);
    await hit(listener,'Nascondi la sequenza');
    for(const digit of digits)await hit(listener,'Aggiungi '+digit);
    await hit(listener,'Conferma risposta');
    await listener.locator('.phone-puzzle-result').filter({hasText:'Decifrazione riuscita'}).waitFor();
    await group.locator('summary').click();
    await tablet.locator('#post17-tools-close').click();
   }
   await hit(tablet,'Vai al rientro');
  }
  const playTurn=async n=>{
   await hit(tablet,n===1?'Inizia il primo turno':'Apri il turno seguente');
   const before=await save(),g=before.domain.snapshot.galaxy;
   const dest=n===1?'111':n===10?g.target:fixtureStops[n-2];
   assert.match(dest,/^[1-9]{3}$/);
   await wait(async()=>await ready(phone)&&await tablet.getByRole('group',{name:'Settori galattici'}).isVisible(),'automatic votes accepted and captain has the map');
   assert.equal(await phone.getByLabel('Coordinata',{exact:true}).count(),0);
   if(n===1&&process.env.POST16_DEMO_SHOT)await phone.screenshot({path:process.env.POST16_DEMO_SHOT.replace(/\.png$/,'-rotta.png')});
   await hit(tablet,'Settore '+dest[0]);
   const cell=tablet.getByRole('button',{name:new RegExp('^'+dest+' · (candidata|esclusa)$')});
   await cell.click();
   await hit(tablet,'Conferma salto');
   if(n===10){
    await tablet.getByRole('heading',{name:'Esito: Vittoria',exact:true}).waitFor();
    await wait(async()=> (await save()).domain.snapshot.campaign.outcome==='victory','finale consolidato');
    assert.equal((await save()).domain.snapshot.campaign.turn,10);
    console.log(JSON.stringify({turn:n,destination:dest,result:'vittoria'}));
    if(process.env.POST20_DEMO_WIN_SHOT)await tablet.screenshot({path:process.env.POST20_DEMO_WIN_SHOT});
    return;
   }
   if(n===1){
    assert.equal(await phone.getByRole('group',{name:'Squadra di sbarco'}).count(),0);
    const sheet=tablet.getByRole('group',{name:'Squadra di sbarco'});
    await sheet.waitFor();
    await sheet.getByRole('button',{name:'Comandante / Medico',exact:true}).click();
    if(process.env.POST27_BOTS)await sheet.getByRole('button',{name:'Primo ufficiale / Sicurezza',exact:true}).click();
    await hit(tablet,'Invia e sbarca');
    await tablet.locator('#game-dungeon').getByRole('region',{name:'Planimetria conosciuta'}).waitFor();
    assert.ok(await tablet.locator('#game-dungeon').isVisible());
    assert.equal(await tablet.locator('#game-board').isHidden(),true);
    assert.equal(await tablet.locator('#post16-roles').isHidden(),true);
    assert.ok(await tablet.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1));
    await tablet.setViewportSize({width:768,height:1024});
    assert.ok(await tablet.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1));
    assert.equal(await tablet.locator('#game-dungeon').isVisible(),true);
    await tablet.setViewportSize({width:1250,height:850});
    if(process.env.POST16_DEMO_SHOT)await tablet.screenshot({path:process.env.POST16_DEMO_SHOT});
    await wait(()=>ready(phone),'expedition phone ready');
    if(process.env.POST16_DEMO_SHOT)await tablet.screenshot({path:process.env.POST16_DEMO_SHOT});
    const at=i=>wait(async()=>await tablet.locator('#game-dungeon svg title').filter({hasText:new RegExp('^Stanza '+i+' · Equipaggio: Comandante')}).count()===1,'demo stanza '+i);
    await hit(tablet,'Scegli Comandante / Medico dall’equipaggio');
    const phoneMove=phone.getByRole('button',{name:'Entra nella stanza 2',exact:true});
    await phoneMove.waitFor();
    if(!process.env.POST27_BOTS)for(const peer of peers())assert.equal(await peer.getByRole('button',{name:'Entra nella stanza 2',exact:true}).count(),0);
    if(process.env.POST26_PHONE_MOVE_SHOT)await phone.screenshot({path:process.env.POST26_PHONE_MOVE_SHOT});
    await hit(phone,'Entra nella stanza 2');await at(2);
    if(process.env.POST27_BOTS){
     await wait(async()=>await tablet.locator('#game-dungeon svg title').filter({hasText:/^Stanza 2 · Equipaggio: .*Primo ufficiale/}).count()===1,'il compagno segue il giocatore senza input');
     await tablet.locator('#post17-tools-open').click();
     const wing=tablet.locator('#demo-frames details').first();
     await wing.locator('summary').click();
     await hit(peers()[0],'Prendi controllo manuale');
     await peers()[0].getByRole('button',{name:'Attiva pilota automatico',exact:true}).waitFor();
     await hit(peers()[0],'Attiva pilota automatico');
     await wing.locator('summary').click();
     await tablet.locator('#post17-tools-close').click();
    }
    if(process.env.POST26_TABLET_MOVE_SHOT)await tablet.screenshot({path:process.env.POST26_TABLET_MOVE_SHOT});
    await hit(tablet,'Entra nella stanza 3');await at(3);await hit(tablet,'Raccogli risorsa');
    await hit(tablet,'Entra nella stanza 4');await at(4);
    if(process.env.POST16_DEMO_SHOT){await tablet.getByRole('button',{name:'Attacca il nemico 1',exact:true}).waitFor();await tablet.screenshot({path:process.env.POST16_DEMO_SHOT.replace(/\.png$/,'-combattimento.png')});}
    const attack=tablet.getByRole('button',{name:'Attacca il nemico 1',exact:true});
    const nextRoom=tablet.getByRole('button',{name:'Entra nella stanza 3',exact:true});
    for(let round=0;round<6;round++){
     await wait(async()=>await attack.isEnabled().catch(()=>false)||await nextRoom.isEnabled().catch(()=>false),'prossima scelta dello scontro');
     if(await nextRoom.isEnabled().catch(()=>false))break;
     const stamp=await phone.locator('#surface').getAttribute('data-stamp');
     await hit(tablet,'Attacca il nemico 1');
     await wait(async()=>await phone.locator('#surface').getAttribute('data-stamp')!==stamp,'round consolidato, nessun secondo tocco sullo stesso stato');
    }
    await nextRoom.waitFor();
    for(const [action,i] of [['Entra nella stanza 3',3],['Entra nella stanza 2',2],['Torna all’ingresso',1]]){
     await hit(tablet,action);await at(i);
    }
    await hit(tablet,'Rientra sulla nave');
    if(process.env.POST27_BOTS)await tablet.locator('#game-dungeon').waitFor({state:'hidden',timeout:15000});

   }
   if(n===2){
    await tablet.locator('#post20-event-title').filter({hasText:'Un segnale disperato'}).waitFor();
    await tablet.locator('#post20-event-instruction').waitFor();
    assert.equal(await tablet.getByRole('button',{name:'Prosegui',exact:true}).count(),0);
    // The loyal automatic companion cannot invent an event recommendation.
    // Open the first officer's ordinary phone frame and advise there.
    await tablet.locator('#post17-tools-open').click();
    const officerPanel=tablet.locator('#demo-frames details').first();
    await officerPanel.locator('summary').click();
    await hit(peers()[0],'Suggerisci: Rinuncia');
    await officerPanel.locator('summary').click();
    await tablet.locator('#post17-tools-close').click();
    await hit(phone,'Rinuncia');
    await tablet.locator('#post20-event-result').waitFor();
    if(process.env.POST20_DEMO_WIN_SHOT)await tablet.screenshot({path:process.env.POST20_DEMO_WIN_SHOT.replace(/\.png$/,'-evento.png')});
    await hit(tablet,'Prosegui');
    // Simulate one virtual tab being frozen. Do not write presence directly:
    // let the actual phone lifecycle handler retire its live connection.
    const wing=peers()[0];
    await wing.evaluate(()=>document.dispatchEvent(new Event('freeze')));
    await wait(async()=>/in pausa/.test(await tablet.locator('#managed-phase').textContent()),'pausa dopo perdita presenza del virtuale');
    await tablet.locator('#post17-tools-open').click();
    await tablet.locator('#demo-frames details').first().locator('summary').click();
    await wing.locator('#retry').click();
    await wait(async()=>await ready(phone)&&await ready(wing),'ripresa del virtuale con riallineamento');
    await tablet.locator('#demo-frames details').first().locator('summary').click();
    await tablet.locator('#post17-tools-close').click();
    console.log('Virtuale: pausa su perdita presenza simulata, ricollegamento e ripresa verificati');
    const onward=tablet.getByRole('button',{name:'Prosegui',exact:true});
    const operations=tablet.getByRole('button',{name:'Termina attività di bordo',exact:true});
    await wait(async()=>await onward.isEnabled().catch(()=>false)||await operations.isEnabled().catch(()=>false),'esito verificato della scelta prima della disconnessione');
    // If the command had not reached the host fence, the ordinary, explicit
    // action is still visible. Retry only then, without replaying the event.
    if(await onward.isEnabled().catch(()=>false)){
      await hit(tablet,'Prosegui');
      console.log('Il primo Prosegui non era applicato: ripetuto dalla scheda rimasta aperta');
    }
   }
   await hit(tablet,'Termina attività di bordo');await ordinaryInterception();
   await hit(tablet,'Conferma fine turno');
   await wait(async()=> (await save()).generation===n,'demo local checkpoint');
   const after=await save();assert.equal(after.domain.snapshot.campaign.turn,n);
   assert.equal(after.domain.snapshot.campaign.ship.fuel,before.domain.snapshot.campaign.ship.fuel-(n===1?0:1));
   console.log(JSON.stringify({turn:n,destination:dest,generation:after.generation,fuel:after.domain.snapshot.campaign.ship.fuel,virtuals:peers().length}));
  };
  await playTurn(1);
  const checkpoint=await save();
  await tablet.locator('#post17-tools-open').click();await tablet.locator('.options summary').click();await tablet.locator('#terminate-managed').click();
  await wait(async()=> (await tablet.locator('#campaign-status').textContent())==='Partita chiusa.','normal close');
  assert.equal(peers().length,0);
  await tablet.reload();await tablet.locator('#choose-resume').click();
  await tablet.getByRole('radio',{name:/Demo banco/}).check();await tablet.locator('#open-campaign').click();
  assert.equal(await invitation(),link);assert.deepEqual(await save(),checkpoint);
  await connect(false);assert.deepEqual(await identities(),first);
  assert.notEqual((await registered()).room,reg.room);
  await tablet.locator('#begin-managed').click();
  for(let turn=2;turn<=10;turn++)await playTurn(turn);
  console.log('Nine consecutive checkpoints and terminal victory on turn ten; actual demo tablet, human phone and two virtual identities.');
  const normal=tablet;
  const response=await normal.goto(origin+'/game-tablet.html');
  assert.equal(response?.status(),200);
  assert.equal(await normal.locator('#choose-resume').count(),1);
  await normal.locator('#choose-resume').click();await wait(async()=>/Non ho trovato campagne/.test(await normal.locator('#catalog-status').textContent()),'ordinary catalog has no demo');
  assert.equal(await normal.locator('#campaign-list input').count(),0);
  assert.equal(await normal.locator('#demo-companions').isHidden(),true);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{
  await Promise.all([tabletBrowser?.close(),phoneBrowser?.close()]);
  await new Promise(ok=>server.close(ok));
 }
});
