import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
writeFileSync('tmp/from-apk.html',execFileSync('unzip',['-p','tmp/Prova-collegamento.apk','assets/phone.html']));
const server=spawn('java',['-cp','tmp:tmp/*','it.ritorno.testrete.LocalTest','tmp/from-apk.html']);
let log='';
server.stderr.on('data',d=>log+=d);
try{
 const url=(await once(server.stdout,'data'))[0].toString().trim();
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium&&process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  try{
   const p=await browser.newPage({viewport:{width:375,height:720},hasTouch:true});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7500);
   let loads=0;p.on('load',()=>loads++);
   await p.addInitScript(()=>{const Real=WebSocket;window.WebSocket=class extends Real{constructor(...a){super(...a);window.current=this}}});
   await p.goto(url);
   const send=p.locator('#send');
   await p.locator('#status').filter({hasText:'WebSocket attivo'}).waitFor();
   for(let i=1;i<=3;i++){
    await send.tap();await p.locator('#answer').filter({hasText:'WebSocket · '+i}).waitFor();
   }
   await p.evaluate(()=>window.current.close());
   await p.getByText('Prova via HTTP',{exact:true}).waitFor();
   await send.tap();await p.locator('#answer').filter({hasText:'HTTP · 4'}).waitFor();
   await p.locator('#retry').tap();await p.locator('#status').filter({hasText:'WebSocket attivo'}).waitFor();
   await send.tap();await p.locator('#answer').filter({hasText:'WebSocket · 5'}).waitFor();
   assert.equal(loads,1);assert.deepEqual(errors,[]);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   console.log(engine.name(),'OK');
  }finally{await browser.close()}
 }
 console.log(log);
 assert.equal((log.match(/4 · Segnale/g)||[]).length,10);
 assert.equal((log.match(/5 · Il telefono/g)||[]).length,10);
}finally{server.kill()}
