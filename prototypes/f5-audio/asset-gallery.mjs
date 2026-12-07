const selector=document.querySelector('#asset-select');
const preview=document.querySelector('#preview');
const caption=document.querySelector('#caption');
const info=document.querySelector('#info');
const previous=document.querySelector('#prev');
const next=document.querySelector('#next');
let list=[];
function select(index) {
  const row=list[index];
  if(!row)return;
  selector.selectedIndex=index;
  previous.disabled=index===0;
  next.disabled=index===list.length-1;
  preview.replaceChildren();
  const a=row.asset;
  caption.textContent=row.label+' · '+row.stato+(a?' · '+a.pixels+' · '+a.bytes.toLocaleString('it-IT')+' byte':'');
  if(!a){preview.textContent='Nessuna illustrazione disponibile.';return;}
  const img=new Image();
  img.alt=row.label;
  const [w,h]=a.pixels.split('×').map(Number);
  img.width=w;img.height=h;img.decoding='async';
  img.addEventListener('error',()=>{
    if(preview.firstChild===img)preview.textContent='Immagine non disponibile.';
  },{once:true});
  preview.replaceChildren(img);
  img.src=a.file;
}
try{
  const response=await fetch('./asset-inventory.json');
  if(!response.ok)throw Error('Inventario non disponibile.');
  const inventory=await response.json();
  const order=['copertina','ritratto','ambientazione 2D','illustrazione evento','apertura','conclusione','icona'];
  list=[...inventory.entries].sort((a,b)=>order.indexOf(a.purpose)-order.indexOf(b.purpose));
  if(!list.length)throw Error('Inventario vuoto.');
  for(const row of list)selector.add(new Option(row.label+' · '+row.purpose,row.id));
  info.textContent=inventory.total+' slot: '+inventory.counts.prodotto+' prodotti, '+inventory.counts.provvisorio+' provvisori, '+inventory.counts.mancante+' mancanti.';
  selector.disabled=false;
  selector.addEventListener('change',()=>select(selector.selectedIndex));
  previous.addEventListener('click',()=>select(selector.selectedIndex-1));
  next.addEventListener('click',()=>select(selector.selectedIndex+1));
  select(0);
}catch {
  info.textContent='Inventario non disponibile. Avvia la galleria tramite un server HTTP locale.';
}
