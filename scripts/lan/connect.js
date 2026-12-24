import {store,serve,remote} from './lan-store.js';
const makeClient=store(),tablet=makeClient();
const connections=new Set();
let pending,stopScan=()=>{};
function panel(el){
 el.classList.add('pair');
 el.innerHTML='<p role="status"></p><div class="code"></div><video muted playsinline hidden></video><div class="commands"></div><details><summary>Scambia i codici a mano</summary><label>Il tuo codice<textarea readonly></textarea></label><label>Codice ricevuto<textarea></textarea></label><button type="button">Usa codice</button></details>';
 const [output,input]=el.querySelectorAll('textarea'),video=el.querySelector('video');
 const status=msg=>el.querySelector('p').textContent=msg;
 const qr=el.querySelector('.code'),commands=el.querySelector('.commands');
 function display(s){
  output.value=s;qr.replaceChildren();
  if(!s)return;
  const code=qrcode(0,'M');code.addData(s);code.make();
  qr.innerHTML=code.createSvgTag(4,16);
 }
 function button(label,fn){
  const b=document.createElement('button');b.textContent=label;b.type='button';
  b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){if(e.message==='wifi')status('Nessuna rete locale disponibile. Controlla il Wi-Fi e i permessi di rete del browser.');else status('Collegamento non riuscito. Controlla la rete e riprova con un nuovo codice.')}finally{b.disabled=false}};
  commands.append(b);
 }
 function listen(prefix,accept){
  const use=async text=>{
   if(!text.startsWith(prefix)){status('Codice errato. Inquadra il QR dell’altro dispositivo.');return}
   stopScan();
   try{await accept(text.slice(prefix.length))}
   catch{status('Codice non valido o scaduto. Genera un nuovo QR sul tablet e riprova.')}
  };
  el.querySelector('details button').onclick=()=>void use(input.value.trim());
  button(prefix==='UT1:'?'Leggi il QR del tablet':'Leggi la risposta del telefono',async()=>{
   stopScan();let cancelled=false;
   stopScan=()=>{cancelled=true;video.srcObject?.getTracks().forEach(t=>t.stop());video.srcObject=null;video.hidden=true;qr.hidden=false};
   try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
    if(cancelled){stream.getTracks().forEach(t=>t.stop());return}
    qr.hidden=true;video.hidden=false;video.srcObject=stream;await video.play();
    status('Inquadra tutto il quadrato, compreso il bordo bianco.');
    const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
    function scan(){
     if(cancelled)return;
     const size=Math.min(video.videoWidth,video.videoHeight);
     if(size){
      c.width=c.height=Math.min(900,size);
      ctx.drawImage(video,(video.videoWidth-size)/2,(video.videoHeight-size)/2,size,size,0,0,c.width,c.height);
      const hit=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'});
      if(hit?.data.startsWith(prefix)){void use(hit.data);return}
     }
     setTimeout(scan,160);
    }
    scan();
   }catch{stopScan();status('Consenti l’uso della fotocamera e riprova. Puoi anche incollare il codice a mano.')}
  });
  button('Ferma fotocamera',()=>{stopScan();status('Fotocamera spenta.')});
 }
 return {status,button,display,listen,commands};
}
async function convert(bytes,decode){
 const transform=decode?new DecompressionStream('deflate'):new CompressionStream('deflate');
 return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
}
async function unpack(code,type){
 if(code.length>2400)throw Error();
 const sdp=new TextDecoder().decode(await convert(Uint8Array.from(atob(code),c=>c.charCodeAt(0)),true));
 if(!sdp.includes('m=application')||/m=(audio|video)/.test(sdp)||sdp.length>20000)throw Error();
 return {type,sdp};
}
async function pack(pc,desc){
 await pc.setLocalDescription(desc);
 if(pc.iceGatheringState!=='complete')await new Promise(ok=>{
  const timer=setTimeout(ok,4500);
  pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);ok()}};
 });
 const {sdp}=pc.localDescription;
 if(!sdp.includes('a=candidate:'))throw Error('wifi');
 return btoa(String.fromCharCode(...await convert(new TextEncoder().encode(sdp))));
}
function peer(ui){
 stopScan();pending?.close();
 const pc=pending=new RTCPeerConnection({iceServers:[]});connections.add(pc);
 pc.onconnectionstatechange=()=>{
  if(pc.connectionState==='connected'&&pending===pc)pending=null;
  if(['failed','closed'].includes(pc.connectionState)){
   connections.delete(pc);
   if(pending===pc)ui.status('Collegamento interrotto. Verifica che il Wi-Fi consenta lo scambio tra dispositivi e riprova.');
   pc.close();
  }
 };
 return pc;
}
export function host(key,el){
 stopScan();pending?.close();
 const ui=panel(el);
 ui.status('Sul telefono apri Partita locale → Telefono. Collega un giocatore alla volta.');
 ui.button('Collega un telefono',async()=>{
  ui.display('');ui.status('Preparo il codice…');
  const pc=peer(ui),dc=pc.createDataChannel('partita');
  serve(dc,makeClient(key),key);
  dc.addEventListener('open',()=>{
   if(pending===pc)pending=null;
   ui.display('');ui.status('Telefono collegato. Scegli il nome sul telefono e conferma la richiesta qui.');
   while(ui.commands.children.length>1)ui.commands.lastChild.remove();
  });
  ui.display('UT1:'+await pack(pc,await pc.createOffer()));
  ui.status('1. Fai leggere questo QR al telefono. 2. Usa la fotocamera del tablet per leggere la risposta.');
  while(ui.commands.children.length>1)ui.commands.lastChild.remove();
  ui.listen('UT2:',async code=>{
   ui.status('Attendo il telefono…');await pc.setRemoteDescription(await unpack(code,'answer'));
  });
 });
}
export function join(ready){
 const el=document.querySelector('#join-form'),box=document.createElement('section');
 el.before(box);el.hidden=true;const ui=panel(box);
 ui.status('Usa lo stesso Wi-Fi del tablet. Chiedi a chi lo usa di premere «Collega un telefono».');
 ui.listen('UT1:',async code=>{
  const pc=peer(ui);
  pc.ondatachannel=e=>remote(e.channel,(t,key)=>{box.remove();el.hidden=false;ready(t,key)},()=>{
   if(pc.connectionState!=='closed')location.reload();
  });
  await pc.setRemoteDescription(await unpack(code,'offer'));
  ui.display('UT2:'+await pack(pc,await pc.createAnswer()));
  ui.status('Mostra questo QR alla fotocamera del tablet. Poi scegli il tuo nome.');
 });
}
export async function openGame(){return tablet}
function reset(){
 stopScan();pending=null;for(const pc of connections)pc.close();connections.clear();
}
document.addEventListener('wifi-reset',reset);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopScan()});
window.addEventListener('pagehide',reset);
