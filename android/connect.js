import {store,serve,remote} from './lan-store.js';
const client=store(),tablet=client(),socket=()=>new WebSocket('ws://'+location.host+'/room');
export async function openGame(){return tablet}
let owner;
const demo=new URLSearchParams(location.search).get('demo')==='1';
function reset(){delete window.openCompanion;owner?.close();owner=null}
document.addEventListener('wifi-reset',reset);
window.addEventListener('pagehide',reset);
export function host(key,el){
 reset();
 if(demo)window.openCompanion=(child,invite)=>{
  if(invite!==key||![...document.querySelectorAll('#demo-frames iframe')].some(f=>f.contentWindow===child))throw Error('Compagno sconosciuto');
  return client(key);
 };
 const params=new URLSearchParams(location.hash.slice(1));
 const addresses=(params.get('address')||'').split(' oppure ').filter(x=>/^http:\/\/[0-9.]+:8080$/.test(x));
 const note=el.parentElement.querySelector('p');
 note.textContent='Collegatevi all’hotspot del tablet. Ognuno inquadra questo QR con la fotocamera e sceglie il proprio nome. Conferma qui le richieste.';
 if(demo)note.textContent='Collega il telefono all’hotspot e inquadra il QR. Premi Entra sul telefono e conferma il tuo nome qui. I due compagni si collegano da soli.';
 const panel=document.createElement('section');
 panel.id='scan-room';
 const qr=document.createElement('div'),detail=document.createElement('small'),change=document.createElement('button');
 qr.style.cssText='width:min(244px,100%);line-height:0;background:white';
 change.type='button';change.textContent='Il telefono non apre la pagina? Prova l’altra rete';
 change.hidden=addresses.length<2;
 detail.style.cssText='display:block;overflow-wrap:anywhere;margin:.45rem 0';
 panel.append(qr,change,detail);
 let index=0;
 function showRoom(code){
  const base=addresses[index];
  if(!base){status.textContent='Attiva l’hotspot e riapri la plancia.';return}
  const link=base+'/lan/game-phone.html'+(demo?'?demo=1':'')+'#room='+code;
  const image=qrcode(0,'M');image.addData(link);image.make();
  qr.innerHTML=image.createSvgTag(5,20);
  qr.firstElementChild.style.cssText='width:100%;height:auto;max-height:none';
  detail.textContent='Se non si apre, attiva la modalità aereo sul telefono, riaccendi il Wi-Fi e riconnettiti all’hotspot del tablet. Consenti l’accesso alla rete locale. In alternativa apri '+base+' e inserisci '+code+'.';
  change.onclick=()=>{index=(index+1)%addresses.length;showRoom(code)};
  el.prepend(panel);
 }
 el.classList.add('pair');
 const field=document.createElement('input'),status=document.createElement('p'),start=document.createElement('button');
 field.placeholder='Codice stanza';field.maxLength=12;
 field.value=document.querySelector('#room-code').value;
 start.textContent='Apri stanza';start.type='button';
 el.replaceChildren(status,field,start);
 start.onclick=()=>{
  const code=field.value.trim().toUpperCase();
  if(!/^[A-Z0-9]{3,12}$/.test(code)){status.textContent='Scegli da 3 a 12 lettere o numeri, senza spazi.';return}
  start.disabled=true;field.disabled=true;
  const ws=owner=socket(),peers=new Map();
  ws.onopen=()=>ws.send('H'+params.get('token')+code);
  ws.onmessage=({data})=>{
   if(ws!==owner)return;
   if(data==='PAGE'){
    status.textContent='Il telefono ha raggiunto il tablet. Attendo che si apra la stanza.';return;
   }
   if(data==='OK'){
    field.hidden=start.hidden=true;
    status.textContent='Stanza '+code+' aperta. In attesa dei telefoni.';showRoom(code);return;
   }
   const id=data.slice(1,37),peer=peers.get(id);
   if(data[0]==='+'){
    const dc={readyState:'open',send:s=>{if(ws.readyState===1)ws.send('='+id+s)},close:()=>{if(ws.readyState===1)ws.send('-'+id)}};
    status.textContent='Telefono collegato. Scegli il nome sul telefono e premi Entra.';
    peers.set(id,dc);serve(dc,client(key),key);dc.onopen();
   }else if(data[0]==='=')peer?.onmessage({data:data.slice(37)});
   else if(data[0]==='-'&&peer){peers.delete(id);peer.readyState='closed';peer.onclose()}
  };
  ws.onclose=()=>{
   for(const p of peers.values()){p.readyState='closed';p.onclose()}
   if(owner===ws){
    panel.remove();status.textContent='Stanza chiusa. Riaprila per collegare i telefoni.';
    start.disabled=field.disabled=start.hidden=field.hidden=false;
   }
  };
 };
 if(field.value)start.click();
}
export function join(ready){
 const el=document.querySelector('#join-form'),box=document.createElement('form');
 if(demo && parent!==window && parent.location.origin===location.origin && typeof parent.openCompanion==='function'){
  const key=new URLSearchParams(location.hash.slice(1)).get('invito');
  const virtual=parent.openCompanion(window,key);
  document.getElementById('boot-room')?.remove();el.hidden=false;
  ready(virtual,key);return;
 }
 box.className='phone-lobby';
 box.innerHTML='<label>Codice stanza <input maxlength="12" autocomplete="off" required placeholder="Es. LUNA"></label><button>Cerca stanza</button><p role="status"></p>';
 document.getElementById('boot-room')?.remove();
 el.before(box);el.hidden=true;
 const scanned=new URLSearchParams(location.hash.slice(1)).get('room');
 const input=box.querySelector('input');
 const status=box.querySelector('p'),button=box.querySelector('button');
 box.onsubmit=e=>{
  e.preventDefault();if(button.disabled)return;
  const code=box.querySelector('input').value.trim().toUpperCase();
  if(!/^[A-Z0-9]{3,12}$/.test(code)){status.textContent='Inserisci da 3 a 12 lettere o numeri.';return}
  button.disabled=true;status.textContent='Mi collego al tablet…';
  let active=false,reason='';
  const ws=socket();
  const timeout=setTimeout(()=>{reason='Il tablet non risponde. Resta sull’hotspot e riprova.';ws.close()},10000);
  const dc={get readyState(){return ws.readyState===1?'open':'closed'},send:s=>ws.send(s),close:()=>ws.close()};
  remote(dc,(t,key)=>{clearTimeout(timeout);active=true;box.remove();el.hidden=false;ready(t,key)},()=>{
   if(active){location.reload();return}
   button.hidden=false;input.parentElement.hidden=false;button.disabled=false;status.textContent=reason||'Collegamento interrotto. Verifica l’hotspot e riprova.';
  });
  ws.onopen=()=>ws.send('P'+code);
  ws.onmessage=e=>{
   reason=({wrong:'Codice errato. Controlla il codice sul tablet.',closed:'La stanza non è ancora aperta.',wait:'Attendi un secondo e riprova.',full:'Stanza piena.'})[e.data];
   if(!reason)dc.onmessage(e);
  };
  ws.onclose=()=>{clearTimeout(timeout);dc.onclose()};
 };
 if(scanned&&/^[A-Z0-9]{3,12}$/.test(scanned)){
  input.value=scanned;input.parentElement.hidden=button.hidden=true;
  box.dispatchEvent(new Event('submit',{cancelable:true}));
 }
}
