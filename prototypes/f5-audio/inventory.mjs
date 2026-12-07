import { catalog } from './catalog.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { scene, portrait, dungeon, icon, illustrationIds } from './asset-art.mjs';
const check=process.argv.includes('--check');
const verifyOrWrite=(rel,content)=>{
  const loc=new URL(rel,import.meta.url);
  if(check) {
    if(!readFileSync(loc).equals(Buffer.from(content))) throw Error('Output non riproducibile: '+rel);
  } else writeFileSync(loc,content);
};
const rows=[], add=(id,label,purpose,shape,sample)=>rows.push({id,label,purpose,target:{format:'webp',pixels:shape,budgetKiB:purpose==='icona'?16:purpose==='ritratto'?140:250},sample:sample??null});
const events=Object.keys(catalog).filter(id=>/^[PNDS]\d\d$/.test(id));
for(const id of events)add('event-'+id.toLowerCase(),catalog[id].name,'illustrazione evento','960×540',id==='S02'?'assets/event-s02.svg':null);
for(const [i,l] of ['Comandante','Primo ufficiale','Capo ingegnere','Ufficiale comunicazioni','Ufficiale sicurezza','Medico','Guardiamarina'].entries())
  add('portrait-'+(i+1),l,'ritratto','640×800',i===0?'assets/portrait-command.svg':null);
for(const [i,l] of ['Base tecnologica','Caverne aliene','Rovine antiche','Laboratorio contaminato','Relitto o avamposto distrutto'].entries())
  add('dungeon-'+(i+1),l,'ambientazione 2D','960×540', i===3?'assets/dungeon-lab.svg':null);
add('cover','Copertina','copertina','960×540');
for(const [i,l] of ['Il viaggio di ritorno','Il tunnel sconosciuto'].entries())add('intro-'+(i+1),l,'apertura','960×540');
for(const [i,l] of ['Ritorno alla Terra','Fine per carburante','Fine per scafo','Fine per equipaggio','Fine per debito'].entries())
  add('outro-'+(i+1),l,'conclusione','960×540');
for(const [i,l] of ['Nave','Equipaggio','Nemico debole','Nemico normale','Posto indisponibile','Ingresso','Mercante'].entries())
  add('unit-'+(i+1),l,'icona','96×96');
for(const [i,l] of ['Arma','Armatura','Accessorio','Carburante','Materiali di riparazione','Scorte mediche'].entries())
  add('gear-'+(i+1),l,'icona','96×96',i===5?'assets/icon-med.svg':null);
for(const entry of rows) if(entry.sample){
  const buf=readFileSync(new URL(entry.sample,import.meta.url));
  entry.sample={file:entry.sample,format:'SVG',provenance:'Opera vettoriale geometrica originale disegnata in questo prototipo; nessun logo, divisa o asset Star Trek.',pixels:entry.target.pixels,
    bytes:buf.length,gzipBytes:gzipSync(buf).length,status:'campione, non asset definitivo'};
}
if(!check)mkdirSync(new URL('assets/concepts/',import.meta.url),{recursive:true});
for (const entry of rows) {
 const {id,label,purpose,target}=entry;
 const idx=Number(id.split('-').at(-1))-1;
 const art=id.startsWith('portrait-')?portrait(idx,label):
   id.startsWith('dungeon-')?dungeon(idx,label):
   id.startsWith('unit-')?icon(idx,label):
   id.startsWith('gear-')?icon(idx+7,label):
   illustrationIds.has(id)?scene(id,label):null;
 if(!art) { entry.asset=null; entry.stato='mancante'; continue; }
 const file='assets/concepts/'+id+'.svg';
 verifyOrWrite(file,art);
 const buf=Buffer.from(art);
 entry.asset={file,format:'SVG',pixels:target.pixels,bytes:buf.length,
   gzipBytes:gzipSync(buf).length,sha256:createHash('sha256').update(buf).digest('hex'),
   status:purpose==='icona'?'prodotto, pronto per il prototipo':'provvisorio, concept illustrato del prototipo',
   provenance:'Disegni vettoriali originali statici: asset-art.mjs, senza input esterni o loghi/divise di franchise.'};
 entry.stato=purpose==='icona'?'prodotto':'provvisorio';
}
const counts=Object.fromEntries(['prodotto','provvisorio','mancante'].map(s=>[s,rows.filter(x=>x.stato===s).length]));
const out={revision:'2.24',status:'Asset effettivi del prototipo. Le illustrazioni vettoriali sono concept, non equivalgono a pittura cinematografica semi-realistica definitiva. I quattro campioni legacy restano separati.',
 fallback:'Titolo sempre leggibile. Se SVG manca o non viene decodificato compare un avviso testuale; nessun asset nel database.',
 loading:'Galleria: un solo SVG quando selezionato, nessun preload dell’intero catalogo. SVG nativo, gzip stimato in Node, nessuna presunzione di configurazione HTTP.',
 total:rows.length,counts,entries:rows};
verifyOrWrite('asset-inventory.json',JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({total:out.total,counts,bytes:rows.reduce((s,x)=>s+(x.asset?.bytes??0),0),gzipBytes:rows.reduce((s,x)=>s+(x.asset?.gzipBytes??0),0)},null,2));
