import {connection,decode,makeCode,received,transmit} from './demo-link.js';
type Qr=(type:number,level:string)=>{addData(s:string):void;make():void;createSvgTag():string};
export function mountDemoLink(parent:HTMLElement,changed:()=>void,command:(v:unknown)=>void){
 let peer:RTCPeerConnection|null=null,channel:RTCDataChannel|null=null;
 const make=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>{
  const x=document.createElement(tag);x.textContent=text;return x;
 };
 const panel=make('details'),status=make('p','Telefono non collegato.'),code=make('textarea'),response=make('textarea');
 const link=make('a','Apri invito sul telefono'),qr=make('div'),prepare=make('button','Genera invito Demo'),join=make('button','Collega telefono');
 const copy=make('button','Copia invito'),send=make('button','Condividi invito');
 const close=()=>{const last=peer;peer=null;channel=null;last?.close();};
 code.readOnly=true;code.setAttribute('aria-label','Invito Demo');
 response.setAttribute('aria-label','Risposta del telefono');
 link.hidden=true;join.disabled=true;copy.disabled=true;send.disabled=true;
 panel.append(make('summary','Collega il telefono'),status,
  make('p','Sul tablet genera l’invito. Sul telefono apri il link o inquadra il QR e prepara la risposta. Riporta il codice di risposta qui.'),
  prepare,link,qr,code,copy,send,response,join);
 parent.append(panel);panel.open=true;
 copy.onclick=()=>void navigator.clipboard.writeText(code.value).catch(()=>code.select());
 send.onclick=()=>{if(navigator.share)void navigator.share({text:code.value}).catch(()=>{});else copy.click();};
 prepare.onclick=async()=>{
  close();prepare.disabled=true;join.disabled=true;copy.disabled=true;send.disabled=true;link.hidden=true;
  qr.replaceChildren();code.value='';response.value='';status.textContent='Preparo il collegamento…';changed();
  try{
   const p=connection();peer=p;
   const ch=p.createDataChannel('utr-demo');channel=ch;
   ch.onopen=()=>{if(channel===ch){status.textContent='Telefono collegato.';panel.open=false;changed();}};
   ch.onclose=()=>{if(channel===ch){status.textContent='Telefono scollegato. Genera un nuovo invito per rientrare.';changed();}};
   ch.onmessage=e=>{if(channel===ch)command(received(e,16000));};
   const offer=await makeCode(p,'offer');if(peer!==p)return;
   const url=new URL('./demo-phone.html',location.href);url.hash=offer;link.href=url.href;
   code.value=url.href;link.hidden=false;join.disabled=false;copy.disabled=false;send.disabled=false;
   const generator=(globalThis as typeof globalThis&{qrcode?:Qr}).qrcode;
   if(generator)try{const q=generator(0,'L');q.addData(url.href);q.make();qr.innerHTML=q.createSvgTag();}catch{/* copy link also works */}
   status.textContent='Apri l’invito sul telefono, poi incolla qui la risposta.';
  }catch(e){status.textContent=e instanceof Error&&e.message.startsWith('Connessione')?e.message:'Invito non riuscito. Verifica che il browser supporti il collegamento diretto.';}
  finally{prepare.disabled=false;}
 };
 join.onclick=async()=>{
  const p=peer;if(!p)return;
  try{
   await p.setRemoteDescription(decode(response.value,'answer'));
   setTimeout(()=>{if(peer===p&&channel?.readyState!=='open')status.textContent='Telefono non raggiunto. Controlla la rete Wi-Fi e genera un nuovo invito.';},12000);
   if(peer===p&&channel?.readyState!=='open')status.textContent='Collegamento in corso. Tieni aperti entrambi gli schermi sulla stessa rete Wi-Fi.';
  }catch{status.textContent='Risposta non valida. Incolla quella del telefono per questo invito.';}
 };
 addEventListener('pagehide',close);
 return {send:(v:unknown)=>transmit(channel,v),get connected(){return channel?.readyState==='open';}};
}
