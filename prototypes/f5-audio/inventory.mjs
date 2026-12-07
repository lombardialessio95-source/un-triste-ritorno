import { catalog } from './catalog.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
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
const out={revision:'2.21',status:'Inventario preventivo. Target di formato/peso proposti, non soglie già approvate. Solo 4 file campione. Nessun caricamento in database.',
  fallback:'Titolo e testo sempre leggibili; iconografia CSS o SVG essenziale senza richiesta esterna. Pagina statica all’avvio, asset definitivi locali caricati quando necessari.',
  loading:'SVG locali per campioni e icone; per immagini pittoriche WebP e alternativa PNG secondo browser e test su hardware.',
  total:rows.length,entries:rows};
writeFileSync(new URL('asset-inventory.json',import.meta.url),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({total:out.total,collections:Object.fromEntries([...new Set(rows.map(x=>x.purpose))].map(k=>[k,rows.filter(x=>x.purpose===k).length])),samples:rows.flatMap(x=>x.sample?[x.sample]:[])},null,2));
