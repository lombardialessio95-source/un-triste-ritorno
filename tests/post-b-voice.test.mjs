import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setupTabletVoice} from '../static/local-game/audio/tablet-voice.mjs';
import {contextRule,eventPreferences,createContextController} from '../static/local-game/audio/contextual-guide.mjs';

const voice=(name,lang='it-IT',localService=true)=>({name,lang,voiceURI:name,localService});
function browserFake(){
 const synthesis=Object.assign(new EventTarget(),{
  available:[], spoken:[], cancellations:0, getVoices(){return this.available;},
  speak(u){this.spoken.push(u);u.onstart?.();},
  pause(){},resume(){},cancel(){this.cancellations++;},
 });
 let token=0;const work=new Map();
 const win={speechSynthesis:synthesis,SpeechSynthesisUtterance:class {constructor(text){this.text=text;}},
  setTimeout(fn){const next=++token;work.set(next,fn);return next;},clearTimeout(key){work.delete(key);}};
 const el=()=>({textContent:'',disabled:true,checked:false,setAttribute(k,v){this[k]=v;}});
 const nodes={test:el(),toggle:el(),online:el(),status:el(),text:el()};
 return {synthesis,win,nodes,work,controller:setupTabletVoice(nodes,win)};
}
const intro=epoch=>({epoch,view:{phase:'boundary',turn:1}});
const message=(epoch,scope='public')=>({scope,confirmed:true,epoch,occurrence:'turn-2',key:'P01',text:scope==='public'?'Tre risorse recuperate.':'SEGRETO'});
const event=(epoch,narrationSummary=message(epoch))=>({epoch,view:{phase:'encounter',turn:2,narrationSummary}});

test('Waiting for asynchronous Italian voices; testing does not activate narration',()=>{
 const {controller,nodes,synthesis,work}=browserFake();
 controller.update(intro('episode'),false);
 assert.ok(nodes.text.textContent);assert.equal(synthesis.spoken.length,0);
 nodes.test.onclick();assert.match(nodes.status.textContent,/cercando/);
 synthesis.available=[voice('English','en-US'),voice('Italiano')];
 synthesis.dispatchEvent(new Event('voiceschanged'));
 assert.equal(synthesis.spoken.length,1);assert.match(synthesis.spoken[0].text,/Prova voce/);
 synthesis.spoken[0].onend();
 controller.update(event('episode'),false);
 assert.equal(nodes.text.textContent,'Tre risorse recuperate.');
 assert.equal(synthesis.spoken.length,1);
 assert.equal(nodes.toggle['aria-pressed'],'false');
 controller.close();
 assert.equal(work.size,0);
});

test('Local preferred; online needs consent; public only, no repeats, pause/reset fence',()=>{
 const {controller,nodes,synthesis,work}=browserFake();
 synthesis.available=[voice('Google online','it-IT',false)];
 nodes.test.onclick();
 [...work.values()][0]();
 assert.match(nodes.status.textContent,/Nessuna voce italiana locale/);
 assert.equal(synthesis.spoken.length,0);
 nodes.online.checked=true;nodes.online.onchange();nodes.toggle.onclick();
 assert.equal(nodes.toggle['aria-pressed'],'true');
 synthesis.available.push(voice('Locale'));
 controller.update(intro('episode'),false);
 controller.update(intro('episode'),false);
 assert.equal(synthesis.spoken.length,1);
 assert.equal(synthesis.spoken[0].voice.name,'Locale');
 synthesis.spoken[0].onend();
 const privateMsg=event('episode',message('episode','private'));
 controller.update(privateMsg,false);
 controller.update(event('episode',message('previous')),false);
 assert.doesNotMatch(nodes.text.textContent,/SEGRETO/);
 assert.equal(synthesis.spoken.length,1);
 controller.update(event('episode'),false);
 controller.update(event('episode'),false);
 assert.equal(synthesis.spoken.length,2);
 assert.equal(synthesis.spoken[1].text,'Tre risorse recuperate.');
 const lateEnd=synthesis.spoken[1].onend;
 controller.update(undefined,true);
 lateEnd();
 assert.match(nodes.status.textContent,/sospesa/);
 controller.update(event('episode'),false);
 assert.equal(synthesis.spoken.length,2);
 assert.match(nodes.status.textContent,/gesto/);
 controller.reset();assert.equal(nodes.text.textContent,'');
 controller.close();assert.equal(work.size,0);
});

test('Late Italian voice without a notification; activation blocked, then retried by a tap',()=>{
 const {controller,nodes,synthesis,work}=browserFake();
 controller.update(intro('episode'),false);
 nodes.test.onclick();
 const pendingProbe=[...work.values()].at(-1);
 assert.equal(work.size,2);
 synthesis.available=[voice('Italiano')];
 pendingProbe(); // no voiceschanged event
 assert.equal(synthesis.spoken.length,1);
 synthesis.spoken[0].onerror({error:'not-allowed'});
 assert.match(nodes.status.textContent,/ha bloccato l’audio/);
 assert.equal(nodes.toggle['aria-pressed'],'false');
 assert.ok(nodes.text.textContent);
 assert.equal(work.size,0);
 nodes.test.onclick();
 assert.equal(synthesis.spoken.length,2);
 synthesis.spoken[1].onend();
 assert.match(nodes.status.textContent,/pronta/);
 nodes.test.onclick();
 synthesis.spoken[2].onerror({error:'language-unavailable'});
 assert.match(nodes.status.textContent,/lingua italiana non è pronta/);
 synthesis.available=[];
 nodes.test.onclick();
 const staleProbe=[...work.values()].at(-1);
 controller.reset();
 assert.equal(work.size,0);
 synthesis.available=[voice('Tardiva')];
 staleProbe();
 assert.equal(synthesis.spoken.length,3);
 controller.close();
});

test('Tablet entry page in Chromium: consent, click to test, voiceschanged and Italian fallback',async t=>{
 const {chromium,devices}=await import('playwright');
 const root=fileURLToPath(new URL('../dist/',import.meta.url));
 const mime={html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',svg:'image/svg+xml'};
 const server=createServer(async(req,res)=>{
  try{
   const path=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
   if(!path.startsWith(root))return res.writeHead(404).end();
   res.setHeader('content-type',mime[path.split('.').at(-1)]??'application/octet-stream');
   res.end(await readFile(path));
  }catch{return res.writeHead(404).end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(r=>server.close(r)));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const page=await browser.newPage(devices['Pixel 7']);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.routeWebSocket(/.*/,socket=>{errors.push('unexpected websocket');socket.close();});
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(errors.push('unexpected external request'),route.abort()));
 await page.addInitScript(()=>{
  window.voicePlayed=[];
  const synth=Object.assign(new EventTarget(),{available:[],getVoices(){return this.available;},
   speak(u){window.voicePlayed.push({text:u.text,name:u.voice.name,activated:navigator.userActivation.hasBeenActive});u.onstart?.();u.onend?.();},cancel(){},pause(){},resume(){}});
  Object.defineProperty(window,'speechSynthesis',{value:synth});
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
 });
 await page.goto(origin+'/game-tablet.html');
 await page.getByText('Voce e narrazione',{exact:true}).click();
 await page.getByRole('button',{name:'Prova voce',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#voice-status').textContent.includes('cercando'));
 await page.evaluate(()=>{
  speechSynthesis.available=[{name:'Locale italiano',voiceURI:'local',lang:'it-IT',localService:true}];
  speechSynthesis.dispatchEvent(new Event('voiceschanged'));
 });
 assert.deepEqual(await page.evaluate(()=>window.voicePlayed.map(x=>[x.name,x.activated])),[['Locale italiano',true]]);
 assert.equal(await page.getByRole('button',{name:'Attiva narrazione'}).getAttribute('aria-pressed'),'false');
 await page.evaluate(()=>{speechSynthesis.available=[{name:'Voce del browser',voiceURI:'remote',lang:'it-IT',localService:false}];});
 await page.getByRole('checkbox',{name:/Consenti voci/}).check();
 await page.getByRole('button',{name:'Prova voce',exact:true}).tap();
 assert.deepEqual(await page.evaluate(()=>window.voicePlayed.map(x=>x.name)),['Locale italiano','Voce del browser']);
 // The preexisting trial uses the same late-voice path, but stays local-only.
 await page.goto(origin+'/local-game/index.html');
 await page.getByRole('button',{name:'Avvia partita locale',exact:true}).click();
 await page.getByRole('button',{name:'Riascolta',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('cercando'));
 await page.evaluate(()=>{
  speechSynthesis.available=[{name:'Italiano differito',voiceURI:'it-trial',lang:'it-IT',localService:true}];
  speechSynthesis.dispatchEvent(new Event('voiceschanged'));
 });
 assert.deepEqual(await page.evaluate(()=>window.voicePlayed.map(x=>x.name)),['Italiano differito']);
 assert.doesNotMatch(await page.evaluate(()=>window.voicePlayed[0].text),/Prova voce/);
 assert.deepEqual(errors,[]);
});

test('POST-16: public phase guidance speaks on activation and only once per turn and phase',()=>{
 const {controller,nodes,synthesis}=browserFake();
 synthesis.available=[voice('Italiano')];
 const phase=(n,p)=>({epoch:'guide',view:{turn:n,phase:p}});
 controller.update(phase(1,'navigation'),false);
 assert.match(nodes.text.textContent,/mappa/);
 controller.update(phase(1,'navigation'),false);
 assert.equal(synthesis.spoken.length,0);
 nodes.toggle.onclick();
 assert.equal(synthesis.spoken.length,1);
 assert.match(synthesis.spoken[0].text,/mappa/);synthesis.spoken[0].onend();
 controller.update(phase(1,'navigation'),false);
 assert.equal(synthesis.spoken.length,1);
 controller.update(phase(1,'operations'),false);
 assert.equal(synthesis.spoken.length,2);
 assert.match(nodes.text.textContent,/Attività di bordo/);
 assert.match(synthesis.spoken[1].text,/Attività di bordo/);synthesis.spoken[1].onend();
 controller.update(phase(2,'navigation'),false);
 assert.equal(synthesis.spoken.length,3);
 assert.match(synthesis.spoken[2].text,/mappa/);
 controller.close();
});

test('POST-26: cinematic cues vary delivery, discard stale guides and stop with the existing mute button',()=>{
 const {controller,nodes,synthesis}=browserFake();
 synthesis.available=[voice('Italiano')];
 controller.update(intro('episode'),false);
 nodes.toggle.onclick();
 const opening=synthesis.spoken[0];
 controller.update({epoch:'episode',view:{phase:'navigation',turn:1}},false);
 controller.update({epoch:'episode',view:{phase:'journal',turn:1}},false);
 controller.update(event('episode'),false);
 opening.onend();
 const publicEvent=synthesis.spoken[1];
 assert.equal(publicEvent.text,'Tre risorse recuperate.');
 assert.ok(opening.rate<publicEvent.rate);
 assert.ok(opening.pitch<publicEvent.pitch);
 assert.equal(nodes.toggle.textContent,'Disattiva narrazione');
 nodes.toggle.onclick();
 assert.equal(nodes.toggle['aria-pressed'],'false');
 assert.ok(synthesis.cancellations>0);
 assert.equal(nodes.text.textContent,'Tre risorse recuperate.');
 assert.equal(publicEvent.onend,null);
 controller.close();
});

test('POST-27: contextual public explanation, opt-out per saved campaign, skip and explicit repeat',()=>{
 const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
 const calls=[],model={skipExplanation:()=>calls.push('skip'),queueExplanation:text=>calls.push(text),
  requestVoiceFromGesture:(action,opts)=>calls.push(action+':'+opts.explanation)};
 const view={turn:2,encounter:{key:'D10',title:'Asta',intro:'Offri carburante.',options:['Rinuncia'],
  instruction:'Le offerte restano sui telefoni.',secret:'ESITO SEGRETO'},private:'CARTA PRIVATA'};
 assert.match(contextRule(view,'encounter').text,/Rinuncia/);
 assert.doesNotMatch(contextRule(view,'encounter').text,/SEGRETO|PRIVATA/);
 const first=createContextController(model,{localStorage:storage});
 first.update(view,'encounter','commander-save');
 assert.equal(calls.filter(s=>s.includes('Offri')).length,1);
 first.update(view,'encounter','commander-save');
 assert.equal(calls.filter(s=>s.includes('Offri')).length,1);
 first.toggle();assert.equal(eventPreferences(storage,'commander-save').has('D10'),true);
 assert.equal(eventPreferences(storage,'second-save').has('D10'),false);
 const restored=createContextController(model,{localStorage:storage});
 restored.update({...view,turn:5},'encounter','commander-save');
 assert.equal(calls.filter(s=>s.includes('Offri')).length,1);
 restored.repeat();assert.match(calls.at(-1),/^explanation:/);
});
test('POST-27: communications announcement is public-only and deduplicated',()=>{
 const {controller,nodes,synthesis}=browserFake();
 synthesis.available=[voice('Italiano')];
 nodes.toggle.onclick();
 const view={turn:3,phase:'encounter',dungeon:[{visibility:'known',occupants:['Ada']}],planetCommunications:'interrupted'};
 controller.update({epoch:'comms',view},false);
 while(synthesis.spoken.at(-1)?.onend)synthesis.spoken.at(-1).onend();
 assert.equal(synthesis.spoken.filter(u=>/Comunicazioni planetarie interrotte/.test(u.text)).length,1);
 controller.update({epoch:'comms',view},false);
 assert.equal(synthesis.spoken.filter(u=>/Comunicazioni planetarie interrotte/.test(u.text)).length,1);
 controller.update({epoch:'comms',view:{...view,planetCommunications:'active'}},false);
 assert.match(synthesis.spoken.at(-1).text,/di nuovo operative/);
 controller.close();
});

test('POST-30 · tutte le introduzioni pubbliche sono leggibili senza dati personali',async()=>{
 const {EVENTS}=await import('../dist/game/f4/events-catalogue.js');
 const {publicMessage}=await import('../static/local-game/audio/narrator.mjs');
 for(const {id:key} of EVENTS){
  if(['D04','D08','S03','S08','S09'].includes(key))continue;
  const event={scope:'public',confirmed:true,epoch:'test',occurrence:'turn-1',key,line:0,phase:'intro',args:{}};
  const intro=publicMessage(event);
  assert.ok(intro?.text,key);
  assert.doesNotMatch(intro.text,/\[.*\]/);
  assert.equal(publicMessage({...event,scope:'private'}),null);
 }
});
