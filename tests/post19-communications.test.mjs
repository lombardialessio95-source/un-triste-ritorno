import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve,sep } from 'node:path';
import { chromium } from 'playwright';
import { publicSignals,ordinarySignal } from '../dist/game/f5/local-signals.js';
import { localSettings,reducedSetup } from '../dist/game/f5/local-config.js';
import { startLocal } from '../dist/game/f5/local-session.js';
import { resumeVoyage } from '../dist/game/f2/voyage.js';
import { setupTabletVoice } from '../static/local-game/audio/tablet-voice.mjs';

test('POST-19: soglia passiva 20/21, tiro unico e nessun dato riservato sulla plancia',()=>{
 const snapshot=startLocal(reducedSetup(['Ada','Bruno','Carla']),'memory',{seed:9}).checkpoint().snapshot;
 for(const roll of [20,21]){
  let throws=0;
  const random={between(s,a,b){
   if(a===1&&b===100&&throws++===0)return {state:s+1,value:roll};
   return localSettings.random.between(s,a,b);
  }};
  const v=resumeVoyage(snapshot,'signal',{...localSettings,random});
  const q=(id,action)=>({epoch:'signal',id,revision:v.revision(),action});
  const setup=v.applyModule(q('fixture',null),null,value=>({...value,
    campaign:{...value.campaign,phase:'passiveIntercept'}}));
  assert.equal(setup.status,'accepted');
  const intercept={kind:'passiveIntercept',clue:'passive_1'};
  assert.equal(v.apply(q('first',intercept)).status,'accepted');
  const firstRangeCalls=throws;
  assert.ok(firstRangeCalls>=1);
  assert.equal(v.apply(q('second',intercept)).status,'rejected');
  assert.equal(throws,firstRangeCalls);
  const state=v.inspectModule(),show=publicSignals(state);
  assert.equal(show.pending,roll===20?1:0);
  assert.equal(show.interception,roll===20?'received':'none');
  assert.deepEqual(show.journal,[]);
  assert.doesNotMatch(JSON.stringify(show),/passive_1|recipient|target|clue|token|"kind"/);
  const personal=ordinarySignal(state,{kind:'hint',decoded:false,recipient:'p1'});
  assert.equal(typeof personal,'object');assert.ok(v.personalView('p0'));
  assert.ok(personal.campaign.personal.some(x=>x.recipient==='p1'));
  assert.deepEqual(publicSignals(personal),show);
 }
});

test('POST-19: la voce annuncia solo trasmissioni pubbliche confermate, senza ripeterle',()=>{
 const el=()=>({textContent:'',disabled:false,checked:false,setAttribute(){}});
 const elements={test:el(),toggle:el(),repeat:el(),online:el(),text:el(),status:el()};
 const voice=setupTabletVoice(elements,{setTimeout,clearTimeout});
 const view={turn:2,phase:'passiveIntercept',publicSignals:{pending:1,status:'received'},privateDetails:'non pronunciare mai'};
 voice.update({epoch:'demo',view},false);
 assert.match(elements.text.textContent,/Ricevuta una trasmissione cifrata/);
 const remembered=elements.text.textContent;elements.text.textContent='';
 voice.update({epoch:'demo',view},false);assert.equal(elements.text.textContent,'');
 voice.update({epoch:'demo',view:{...view,turn:3,publicSignals:{pending:0,status:'received'}}},false);
 assert.doesNotMatch(elements.text.textContent,/Ricevuta una trasmissione cifrata|non pronunciare mai/);
 assert.doesNotMatch(remembered,/non pronunciare mai/);
 voice.close();
});

test('POST-19 Chromium: quattro minigiochi, diario privato, successo, errore e ripresa',async t=>{
 const dist=resolve('dist')+sep;
 const phoneCss=(await readFile(dist+'game-phone.html','utf8')).match(/<style>([\s\S]*?)<\/style>/)?.[1]??'';
 const server=createServer(async(req,r)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/fixture'){
   r.writeHead(200,{'Content-Type':'text/html'}).end('<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><style>'+phoneCss+'</style><main><section id="extra"><div id="subject"></div></section></main>');
   return;
  }
  const file=resolve(dist,'.'+path);
  if(!file.startsWith(dist))return r.writeHead(404).end();
  try{const bytes=await readFile(file);r.writeHead(200,{'Content-Type':path.endsWith('.webp')?'image/webp':path.endsWith('.css')?'text/css':'application/javascript'}).end(bytes);}
  catch{r.writeHead(404).end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(async()=>{await browser.close();await new Promise(r=>server.close(r));});
 const page=await browser.newPage({viewport:{width:375,height:720}});
 await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
 await page.evaluate(async()=>{
  const [{phonePuzzle},{startLocal},{localSettings},{mountPhone}]=await Promise.all([
   import('/ui/f5/phone-puzzle.js'),import('/game/f5/local-session.js'),import('/game/f5/local-config.js'),import('/ui/f5/phone.js')
  ]);
  const setup={id:'solo',players:[{id:'p0',name:'Ada'}],baseHp:localSettings.baseHp,
   assignments:[{id:'s0',holder:'p0',label:'Sicurezza',role:'security'}]};
  document.body.append(document.createElement('aside')); // real component, local deterministic engine
  const diaryHost=document.querySelector('aside'),mounted=mountPhone(diaryHost);
  const host=document.querySelector('#subject');
  window.start=(kind)=>{
   const game=startLocal(setup,kind,{solo:true,seed:3,puzzleTiming:{[kind]:{hard:{revealMs:5000,answerMs:10000}}}});
   game.boardAction('begin');game.continueAutomatic();game.propose('p0','112');game.boardAction('event');game.boardAction('step');
   const clue=game.publicView('1').ciphers[0];game.phoneAction('p0','s0','decrypt:'+clue);
   const draft=new Map();
   window.current=()=>({...game.publicView('1'),map:[...'123456789'].flatMap(s=>game.publicView(s).map)});
   window.tick=()=>{game.advancePuzzleClock(1000);render();};
   const render=()=>{
    host.replaceChildren();
    for(const ch of game.personalView('p0').challenges)host.append(phonePuzzle(ch,draft,{
     canSend:()=>true,hide:clue=>{game.hide(clue);render();},answer:(clue,answer)=>{game.answer('p0',clue,answer);render();}
    }));
    window.display(kind,game.personalMessages('p0').map((m,i)=>({...m,id:'message-'+i})));
   };
   render();
  };
  window.display=(scope,messages,paused=false)=>{
   mounted.setDiaryScope(scope);
   mounted.update(paused?{view:'pause',session:{state:'disconnected'}}:
     {view:'terminal',title:'Ada',session:{state:'active'},characters:[],actions:[],messages},{});
  };
 });
 const glyphNames={'◇':'diamante','○':'cerchio','△':'triangolo','□':'quadrato','✦':'stella','✚':'croce','♧':'trifoglio','♢':'rombo','♤':'picca'};
 const puzzle=page.locator('.phone-puzzle');
 for(const kind of ['memory','symbols','number','logic']){
  await page.evaluate(k=>window.start(k),kind);
  assert.equal(await puzzle.count(),1);
  assert.doesNotMatch(await puzzle.innerText(),/\{"kind"|attemptedTurn|event_1_/);
  if(kind==='memory'||kind==='symbols'){
   const correct=await puzzle.locator('.phone-puzzle-tiles li').allTextContents();
   assert.ok(correct.length>=2);
   await puzzle.getByRole('button',{name:'Nascondi la sequenza'}).click();
   assert.equal(await puzzle.locator('.phone-puzzle-tiles li').count(),0);
   for(const [i,tile] of correct.entries()){
    if(i===1){
     await page.evaluate(()=>window.tick());
     assert.equal(await puzzle.locator('.phone-puzzle-tiles li').count(),1);
     assert.match(await puzzle.getByRole('timer').innerText(),/9 s/);
    }
    await puzzle.getByRole('button',{name:'Aggiungi '+(glyphNames[tile]??tile),exact:true}).click();
   }
   await puzzle.getByRole('button',{name:'Annulla ultimo'}).click();
   assert.equal(await puzzle.getByRole('button',{name:'Conferma risposta'}).isDisabled(),true);
   const last=correct.at(-1);await puzzle.getByRole('button',{name:'Aggiungi '+(glyphNames[last]??last),exact:true}).click();
  }else if(kind==='number'){
   const numbers=(await puzzle.locator('.phone-puzzle-tiles li').allTextContents()).map(Number);
   await puzzle.getByRole('textbox',{name:'Numero successivo'}).fill('non valido');
   assert.equal(await puzzle.getByRole('button',{name:'Conferma risposta'}).isDisabled(),true);
   await puzzle.getByRole('textbox',{name:'Numero successivo'}).fill(String(numbers.at(-1)+numbers[1]-numbers[0]));
  }else{
   if(process.env.POST19_COMMS_SHOT)await puzzle.screenshot({path:process.env.POST19_COMMS_SHOT});
   const clues=await puzzle.locator('ul li').allTextContents();
   const pairs=clues.map(text=>text.split(' viene prima di '));
   const next=new Map(pairs),children=new Set(next.values());
   for(let token=pairs.find(x=>!children.has(x[0]))?.[0];token;token=next.get(token))
    await puzzle.getByRole('button',{name:'Aggiungi '+token,exact:true}).click();
  }
  await puzzle.getByRole('button',{name:'Conferma risposta'}).click();
  const post=await page.evaluate(()=>window.current());
  assert.equal(post.ciphers.length,0);
  assert.equal(post.clues.length,1);
  assert.ok(post.map.some(x=>x.kind==='excluded'));
  await page.getByText('1 nuovo messaggio personale',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Leggi i messaggi',exact:true}).click();
  assert.match(await page.locator('.f5-phone-diary').innerText(),/Decifrazione riuscita/);
 }
 await page.evaluate(()=>window.start('number'));
 await puzzle.getByRole('textbox',{name:'Numero successivo'}).fill('0');
 await puzzle.getByRole('button',{name:'Conferma risposta'}).click();
 const fail=await page.evaluate(()=>window.current());
 assert.equal(fail.ciphers.length,1);assert.equal(fail.clues.length,0);
 const old=[{id:'read-a',title:'Avviso',text:'CONTENUTO_RISERVATO'},{id:'read-b',title:'Avviso',text:'Un altro messaggio'}];
 await page.evaluate(messages=>window.display('campaign-seat1',messages),old);
 await page.getByText('2 nuovi messaggi personali',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Leggi i messaggi',exact:true}).click();
 assert.equal(await page.locator('.f5-phone-diary').getAttribute('open'),'');
 await page.evaluate(messages=>window.display('campaign-seat1',messages,true),old);
 assert.doesNotMatch(await page.locator('aside').textContent(),/CONTENUTO_RISERVATO/);
 await page.evaluate(messages=>window.display('campaign-seat1',messages),old);
 assert.equal(await page.locator('.f5-phone-diary').getAttribute('open'),'');
 assert.equal(await page.locator('.f5-phone-notice').isHidden(),true);
 const stored=await page.evaluate(()=>localStorage.getItem('utr.phone-diary.read.v1:campaign-seat1'));
 assert.deepEqual(JSON.parse(stored),['read-a','read-b']);assert.doesNotMatch(stored,/RISERVATO|Avviso/);
 await page.evaluate(()=>window.display('campaign-seat2',[]));
 assert.doesNotMatch(await page.locator('aside').textContent(),/CONTENUTO_RISERVATO/);
});
