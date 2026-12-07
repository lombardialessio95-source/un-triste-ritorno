import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import { performance } from 'node:perf_hooks';
const require=createRequire(import.meta.url);
const {chromium}=process.env.PLAYWRIGHT_PATH?await import(pathToFileURL(process.env.PLAYWRIGHT_PATH).href):require('playwright');
const root=dirname(fileURLToPath(import.meta.url));
const mimes={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.md':'text/plain'};
const bytes={};
const server=createServer(async(req,res)=>{
  try{
    const pathname=new URL(req.url,'http://127.0.0.1').pathname;
    const dest=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!dest.startsWith(root+sep) || !mimes[extname(dest)]){res.writeHead(404).end();return;}
    const b=await readFile(dest);bytes[pathname]=b.length;
    res.writeHead(200,{'Content-Type':mimes[extname(dest)]+'; charset=utf-8'}).end(b);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;const at=()=>performance.now();const t0=at();
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port;
  const native=await browser.newPage({viewport:{width:1024,height:768}});
  const pageErrors=[],transports=[];
  function watch(page){
    page.on('pageerror',e=>pageErrors.push(e.message));
    page.on('request',req=>transports.push({method:req.method(),url:req.url()}));
  }
  watch(native);
  const mark=at();await native.goto(base+'/?device=tablet');const navigationMs=at()-mark;
  const properties=await native.evaluate(()=>({supported:!!window.speechSynthesis,voices:window.speechSynthesis?.getVoices().map(v=>({name:v.name,lang:v.lang,local:v.localService}))??[],
    assets:[...document.images].every(x=>x.complete&&x.naturalWidth>0),overflow:document.documentElement.scrollWidth>window.innerWidth}));
  assert.equal(properties.assets,true);assert.equal(properties.overflow,false);
  await native.locator('#enqueue').click();
  assert.equal(await native.locator('#transcript li').count(),1);
  assert.match(await native.locator('#transcript').innerText(),/container di rifornimenti/);
  await native.locator('#retry').click();
  assert.equal(await native.locator('#transcript li').count(),1);
  await native.locator('#activate').click();
  if(!properties.voices.some(v=>v.local&&/^it(?:[-_]|$)/i.test(v.lang)))assert.match(await native.locator('#status').innerText(),/Solo testo/);
  if(process.env.SCREENSHOT_PATH)await native.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});
  await native.close();

  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await context.addInitScript(()=>{
    const trace=[];
    let voices=[{name:'Italiano remoto (test)',lang:'it-IT',voiceURI:'remote',localService:false}], list=[], events=new Map, throwNext=false;
    const api={getVoices:()=>{trace.push('voices');return voices;},
      addEventListener:(s,f)=>events.set(s,f),removeEventListener:(s,f)=>events.delete(s),
      speak:u=>{if(throwNext){throwNext=false;throw Error('speak sync test');}trace.push({text:u.text,lang:u.lang,voice:u.voice.voiceURI,rate:u.rate,volume:u.volume});list.push({end:u.onend,start:u.onstart,error:u.onerror});},
      cancel:()=>trace.push('cancel'),pause:()=>trace.push('pause'),resume:()=>trace.push('resume')};
    class U {constructor(text){this.text=text;}}
    Object.defineProperty(window,'speechSynthesis',{value:api});Object.defineProperty(window,'SpeechSynthesisUtterance',{value:U});
    window.engineSentinel=Object.freeze({turn:10,stateRevision:22,rngCursor:5});
    window.traceAudio={trace,list,events,failNext:()=>{throwNext=true;},install:()=>{voices=[...voices,{name:'Locale italiano (test)',lang:'it-IT',voiceURI:'locale',localService:true}];events.get('voiceschanged')?.();}};
  });
  const demo=await context.newPage();watch(demo);
  await demo.goto(base+'/?device=tablet');
  const logs=()=>demo.evaluate(()=>window.traceAudio.trace.filter(x=>typeof x==='object'));
  await demo.locator('#activate').click();
  assert.match(await demo.locator('#status').innerText(),/Solo testo/);
  await demo.evaluate(()=>window.traceAudio.install());
  assert.equal(await demo.locator('#voice').inputValue(),'locale');
  await demo.locator('#activate').click();
  await demo.locator('#rate').fill('1.3');await demo.locator('#rate').dispatchEvent('change');
  await demo.locator('#volume').fill('0.4');await demo.locator('#volume').dispatchEvent('change');
  await demo.locator('#sample').click();
  assert.equal((await logs()).length,1);assert.equal((await logs())[0].rate,1.3);assert.equal((await logs())[0].volume,.4);
  await demo.locator('#pause').click();await demo.locator('#resume').click();
  assert.deepEqual(await demo.evaluate(()=>window.traceAudio.trace.filter(x=>x==='pause'||x==='resume')),['pause','resume']);
  await demo.locator('#retry').click();
  assert.equal(await demo.locator('#transcript li').count(),3);
  await demo.locator('#skip').click();assert.equal((await logs()).length,2);
  await demo.evaluate(()=>{window.traceAudio.list[0].end();window.traceAudio.list[0].error()});
  assert.equal((await logs()).length,2);
  await demo.evaluate(()=>window.traceAudio.list[1].end());assert.equal((await logs()).length,3);
  await demo.locator('#disconnect').click();
  await demo.evaluate(()=>window.traceAudio.list[2].end());await demo.locator('#reconnect').click();
  await demo.locator('#enqueue').click();assert.equal((await logs()).length,3);
  await demo.locator('#repeat').click();assert.equal((await logs()).length,4);
  await demo.locator('#cancel').click();assert.match(await demo.locator('#status').innerText(),/annullata/);
  assert.equal(await demo.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
  const perf=await demo.evaluate(()=>{
    let button=document.querySelector('#enqueue');const t=performance.now();for(let i=0;i<600;i++)button.click();
    return {durationMs:performance.now()-t,visibleRows:document.querySelectorAll('#transcript li').length,
      events:window.traceAudio.events.size, speakCalls:window.traceAudio.trace.filter(x=>typeof x==='object').length};
  });
  assert.equal(perf.visibleRows,24);assert.equal(perf.events,1);
  // Wait-free privacy checks run in the actual page JS realm.
  const privacy=await demo.evaluate(async()=>{
    const {publicMessage}=await import('/narrator.mjs');
    const base={scope:'public',confirmed:true,epoch:'f5-demo',occurrence:'x',key:'S03',line:0,phase:'intro',args:{quantità:4}};
    return [!!publicMessage(base), !!publicMessage({...base,scope:'private'}),!!publicMessage({...base,args:{quantità:4,alibi:'NON DIVULGARE'}}),
      document.body.textContent.includes('NON DIVULGARE'),!!publicMessage({...base,key:'S09',args:{}})];
  });
  assert.deepEqual(privacy,[true,false,false,false,false]);
  const phone=await context.newPage();watch(phone);await phone.goto(base+'/?device=phone');
  assert.equal(await phone.locator('#activate').isDisabled(),true);
  await phone.locator('#sample').click();assert.equal(await phone.locator('#transcript li').count(),3);
  assert.equal(await phone.evaluate(()=>window.traceAudio.trace.length),0);
  if(process.env.PHONE_SCREENSHOT_PATH)await phone.screenshot({path:process.env.PHONE_SCREENSHOT_PATH,fullPage:true});
  // Active Synthesis utterance error, stale ends, thrown native invocation and independent action-state sentinel.
  await demo.locator('#enqueue').click();
  {
    const i=await demo.evaluate(()=>window.traceAudio.list.length-1);
    await demo.locator('#sample').click();
    await demo.evaluate(i=>window.traceAudio.list[i].error(new Event('error')),i);
    const traceCount=(await logs()).length;
    assert.match(await demo.locator('#status').innerText(),/resta il testo/);
    await demo.evaluate(i=>window.traceAudio.list[i].end(),i);
    await demo.locator('#enqueue').click();assert.equal((await logs()).length,traceCount);
    await demo.locator('#activate').click();
    await demo.evaluate(()=>window.traceAudio.failNext());
    await demo.locator('#enqueue').click();assert.match(await demo.locator('#status').innerText(),/resta il testo/);
    assert.equal((await logs()).length,traceCount);
  }
  // Browse and render newly audited scene lines through the same controls used by the user.
  await demo.locator('#event').selectOption('JUMP');
  await demo.locator('#enqueue').click();
  assert.equal(await demo.locator('#transcript li').first().innerText(),'Rotta impostata: 246. Salto in corso.');
  assert.equal(await demo.locator('#event').locator('option[value=D08]').count(),1);
  await demo.locator('#event').selectOption('D08');assert.equal(await demo.locator('#line option').count(),2);
  assert.match(await demo.locator('#line').innerText(),/Esito già pubblico/);
  const lifecycleBefore=(await logs()).length;
  await demo.locator('#activate').click();await demo.locator('#enqueue').click();
  await demo.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await demo.evaluate(()=>window.traceAudio.list.at(-1).end());
  await demo.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await demo.locator('#retry').click();
  await demo.locator('#enqueue').click();
  assert.equal((await logs()).length,lifecycleBefore+1);
  assert.deepEqual(await demo.evaluate(()=>window.engineSentinel),{turn:10,stateRevision:22,rngCursor:5});
  // No API at all: HTML remains usable on a fresh context. Deliberately not treated as an audio execution.
  const noApi=await browser.newContext();
  await noApi.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  const plain=await noApi.newPage();watch(plain);await plain.goto(base+'/?device=tablet');
  await plain.locator('#activate').click();assert.match(await plain.locator('#status').innerText(),/Solo testo/);
  await plain.locator('#sample').click();assert.equal(await plain.locator('#transcript li').count(),3);
  assert.ok(transports.every(r=>r.method==='GET' && new URL(r.url).origin===base));
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['Chromium reale: bootstrap, asset, fallback e dedup','Chromium/adattatore finto: voiceschanged, voce locale, controlli, coda e gestione callback','Chromium/adattatore finto: telefono senza accesso API, privacy, pausa e consumi',
      'Chromium/adattatore finto: errore attivo, speak sincrono fallito, callback tardive',
      'Chromium/adattatore finto: navigazione scene approvate e ciclo pagehide/pageshow sintetico',
      'Chromium: fallback con API mancante, traffico solo GET locale; nessun motore integrato'],
    browser:browser.version(),properties,navigationMs,durationMs:at()-t0,perf,transferredBodyBytes:Object.values(bytes).reduce((a,b)=>a+b,0),pathCount:Object.keys(bytes).length,requests:transports.length},null,2));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
