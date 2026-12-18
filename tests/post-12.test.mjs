import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {readyRoster} from '../dist/network/session.js';

test('POST-12: a new ordinary lobby retains its three-player minimum',()=>{
 assert.equal(readyRoster(['one'],{one:true},{},{},{},{},{},3),false);
});
const real=process.env.POST12_REAL_RTC==='1';
test('POST-12: '+(real?'actual WebRTC':'simulated channel between independent browsers')+', two turns, pause, persistence and phone return',{timeout:100000},async()=>{
 const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
 const server=createServer(async(req,res)=>{try{
  const path=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!path.startsWith(root+sep))throw Error();
  res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'}).end(await readFile(path));
 }catch{res.writeHead(404).end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 const launch=()=>chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,
  args:['--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});
 let ta,ph;
 const problems=[],traffic=[];
 try{
  [ta,ph]=await Promise.all([launch(),launch()]);
  const tabs=await Promise.all([ta.newPage({viewport:{width:1050,height:800}}),ph.newPage({viewport:{width:390,height:844}})]);
  const [tablet,phone]=tabs;
  for(const p of tabs){p.setDefaultTimeout(7500);p.on('console',m=>{if(m.type()==='warning')console.log(m.text());});}
  for(const p of tabs){p.on('pageerror',e=>problems.push(e.message));await p.route('**/*',r=>{
   if(r.request().url().startsWith(origin))return r.continue();
   traffic.push(r.request().url());return r.abort();
  });}
  if(!real){
   const links=new Map();
   for(const p of tabs){
    await p.routeWebSocket('**/test-demo-channel',ws=>{
     let role;
     ws.onMessage(value=>{
      const data=JSON.parse(String(value));
      if(data.role){
       role=data.role;links.set(role,ws);
       if(links.has('offer')&&links.has('answer'))for(const socket of links.values())socket.send('open');
      }else if(role)links.get(role==='offer'?'answer':'offer')?.send(JSON.stringify(data.payload));
     });
     ws.onClose(()=>{if(role&&links.get(role)===ws)links.delete(role);});
    });
    await p.addInitScript(()=>{
     class FakePeer{
      iceGatheringState='complete';
      createDataChannel(label){return this.channel={label,readyState:'connecting',bufferedAmount:0,send:x=>this.socket.send(JSON.stringify({payload:JSON.parse(x)}))};}
      async createOffer(){return {type:'offer',sdp:'v=0\na=candidate:fixture'};}
      async createAnswer(){return {type:'answer',sdp:'v=0\na=candidate:fixture'};}
      async setLocalDescription(x){this.localDescription=x;if(x.type==='answer')this.join('answer');}
      async setRemoteDescription(x){if(x.type==='answer')this.join('offer');}
      join(role){
       if(!this.channel){this.createDataChannel('utr-demo');this.ondatachannel({channel:this.channel});}
       this.socket=new WebSocket('ws://'+location.host+'/test-demo-channel');
       this.socket.onopen=()=>this.socket.send(JSON.stringify({role}));
       this.socket.onmessage=e=>{
        if(e.data==='open'){
         if(this.channel.readyState!=='open'){this.channel.readyState='open';this.channel.onopen?.();}
        }else this.channel.onmessage?.(e);
       };
      }
      close(){if(this.channel)this.channel.readyState='closed';this.socket?.close();}
     }
     window.RTCPeerConnection=FakePeer;
    });
   }
  }
  await tablet.addInitScript(()=>{const safe=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=a=>a instanceof Uint32Array&&a.length===1?(a[0]=9,a):safe(a);
  });
  const button=(p,n)=>p.getByRole('button',{name:n,exact:true});
  const hit=(p,n)=>button(p,n).click({timeout:8000});
  await tablet.goto(origin+'/local-game/demo.html');await hit(tablet,'Inizia una nuova Demo');
  await tablet.getByText('Partita salvata.',{exact:true}).waitFor();
  const connect=async()=>{
   if(!await tablet.locator('#demo-link details').evaluate(x=>x.open))await tablet.locator('#demo-link summary').click();
   await hit(tablet,'Genera invito Demo');
   const invite=tablet.getByRole('link',{name:'Apri invito sul telefono'});
   await invite.waitFor({timeout:11000});await phone.goto(await invite.getAttribute('href'));
   await hit(phone,'Prepara il codice di risposta');
   await phone.getByText('Risposta pronta. Riportala al tablet.',{exact:true}).waitFor();
   await tablet.getByLabel('Risposta del telefono').fill(await phone.getByLabel('Codice di risposta').inputValue());
   await hit(tablet,'Collega telefono');
   await phone.getByText('Telefono collegato alla Demo.',{exact:true}).waitFor({timeout:12000});
   await phone.getByText('Demo · Tu',{exact:true}).waitFor();
  };
  await connect();
  assert.equal(await tablet.locator('#demo-link svg').count(),1);
  const routes=await tablet.evaluate(async()=>{
    const s=await import('/game/f5/demo-save.js').then(m=>m.readSoloSave()),g=s.snapshot.galaxy;
    return Object.keys(g.locations).filter(x=>g.locations[x]==='merchant'&&x!==g.current&&x!==g.winner).slice(0,2);
  });
  assert.equal(routes.length,2);
  const turn=async(i)=>{
   await hit(tablet,i===0?'Inizia il primo turno':'Apri il turno seguente');
   await hit(tablet,'Vai all’ammutinamento');await hit(tablet,'Apri la consultazione');
   assert.equal(await button(tablet,'Consolida esito').count(),0);
   await hit(tablet,'Simula scelte mancanti');await hit(tablet,'Consolida esito');
   await hit(tablet,'Prosegui: Procedure di bordo');
   await phone.getByLabel('Coordinata',{exact:true}).fill(routes[i]);
   if(i===0){
    await hit(tablet,'Pausa');
    await phone.getByRole('button',{name:'Proponi rotta',exact:true}).evaluate(el=>new Promise(resolve=>{if(el.disabled)return resolve();const o=new MutationObserver(()=>{if(document.querySelector('#actions button:disabled')){o.disconnect();resolve();}});o.observe(document.querySelector('#actions'),{subtree:true,childList:true,attributes:true});}));
    assert.equal(await button(phone,'Proponi rotta').isDisabled(),true);
    await hit(tablet,'Riprendi');
   }
   await hit(phone,'Proponi rotta');
   for(const n of ['Vai alle attività di bordo','Termina attività di bordo','Intercetta trasmissione','Vai al rientro','Prosegui: Rientro'])await hit(tablet,n);
   await hit(phone,'Conferma fine turno');
   for(const n of ['Prosegui: Penalità dello specchio','Prosegui: Debito alieno','Prosegui: Recupero del carburante','Verifica condizioni finali','Prosegui: Scadenze','Consolida il turno'])await hit(tablet,n);
   await tablet.getByText('Turno salvato.',{exact:true}).waitFor();
  };
  await turn(0);
  await tablet.reload();await hit(tablet,'Riprendi la Demo');
  await connect();await turn(1);
  await tablet.reload();await hit(tablet,'Riprendi la Demo');
  assert.equal(await button(tablet,'Apri il turno seguente').count(),1);
  assert.deepEqual(await tablet.evaluate(async()=>(await indexedDB.databases()).map(x=>x.name)),['utr-post12-demo-completa']);
  assert.deepEqual(await phone.evaluate(async()=>(await indexedDB.databases()).map(x=>x.name)),[]);
  assert.deepEqual(traffic,[]);assert.deepEqual(problems,[]);
 }catch(e){for(const b of [ta,ph])for(const c of b?.contexts()??[])for(const p of c.pages())console.log((await p.locator('body').innerText()).slice(0,1200));throw e;}finally{await ta?.close();await ph?.close();await new Promise(ok=>server.close(ok));}
});
