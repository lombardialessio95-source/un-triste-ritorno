import {buildSync} from 'esbuild';
import {cpSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
const dir='assets/lan/';
rmSync('assets',{recursive:true,force:true});
cpSync('../dist/lan',dir,{recursive:true});
cpSync('connect.js',dir+'connect.js');
cpSync('../dist/local-game',dir+'local-game',{recursive:true});
cpSync('index.html',dir+'index.html');
const solo=dir+'game/f5/local.js';
writeFileSync(solo,readFileSync(solo,'utf8').replace("if (isSingle && 'serviceWorker' in navigator)", "if (false)"));
for(const name of ['single','index']){
 const page=dir+'local-game/'+name+'.html';
 writeFileSync(page,readFileSync(page,'utf8').replace('target="_blank"','').replace('id="offline-state"','hidden id="offline-state"'));
}
for(const role of ['tablet','phone']){
 const path=dir+'game-'+role+'.html';
 let html=readFileSync(path,'utf8').replace(/<a [^>]*data-utr-link[^>]*>[^<]*<\/a>/g,'').replace(/<script defer src="\.\/vendor\/(?:jsQR|qrcode-generator)\.js"><\/script>/g,'');
 if(role==='tablet')html=html.replace('Compagni della demo','Compagni automatici').replace('<h2>Plancia · Wi-Fi locale</h2>','<h2>Plancia di gioco</h2><a href="./index.html">Torna al menu</a>').replace('</head>','<script defer src="./vendor/qrcode-generator.js"></script></head>').replace('<div id="player-fields">','<label for="room-code">Scegli il codice stanza</label><input id="room-code" maxlength="12" autocomplete="off" placeholder="Es. LUNA"><p>Usa da 3 a 12 lettere o numeri. Comunicalo ai giocatori.</p><div id="player-fields">')
 .replace('</body>',`<script>
 const buttons=document.querySelectorAll('#home button');buttons.forEach(b=>b.disabled=true);
 document.addEventListener('DOMContentLoaded',()=>buttons.forEach(b=>b.disabled=false));
 const demoMode=new URLSearchParams(location.search).get('demo')==='1';
 document.querySelector('#home h2').textContent=demoMode?'Da solo con il telefono':'Con gli amici';
 document.querySelector('#room-code').value=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000);
 document.querySelector('#wizard-form').addEventListener('submit',e=>{
 const field=document.querySelector('#room-code');
 if(field.closest('[hidden]'))return;
 field.value=field.value.trim().toUpperCase();
 if(!/^[A-Z0-9]{3,12}$/.test(field.value)){
 e.preventDefault();e.stopImmediatePropagation();field.setCustomValidity('Scegli da 3 a 12 lettere o numeri, senza spazi.');field.reportValidity();field.oninput=()=>field.setCustomValidity('');
 }
 },true);
 </script><style>#rotate-invite,#tablet-fullscreen{display:none!important}</style></body>`);
 else html=html.replace('</head>',`<script>
 if(!crypto.randomUUID)crypto.randomUUID=()=>{
 const a=crypto.getRandomValues(new Uint8Array(16));a[6]=64|(a[6]&15);a[8]=128|(a[8]&63);
 return [...a].map((n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('');
 };
 </script></head>`);
 if(role==='phone'){
  html=html.replace('<section id="hotspot-entry" hidden></section><script src="./entry.js"></script>','')
   .replace('<form id="join-form"','<section id="boot-room" role="status">Apro la stanza…</section><form hidden id="join-form"')
   .replace('<script type="module" src="./ui/game-phone.js"></script>',`<script>
   setTimeout(function(){var b=document.getElementById('boot-room');if(b)b.innerHTML='Resta collegato all’hotspot del tablet e consenti l’accesso alla rete locale. <button onclick="location.reload()">Riprova</button>'},9000)
   </script><script type="module" src="./ui/f5/phone-boot.js"></script>`)
   .replace('<script type="module" src="./local-game/identity.mjs"></script>','')
   .replace('<link rel="manifest" href="./manifest.webmanifest">','');
 }
 writeFileSync(path,html);
}
cpSync('NanoHTTPD-LICENSE.txt',dir+'NanoHTTPD-LICENSE.txt');

import {configureExpedition} from './expedition.mjs';
configureExpedition(dir);
const backup=dir+'saves/backup.js';
const source=readFileSync(backup,'utf8');
if(!source.includes('export async function downloadBackup(a)'))throw Error('Verifica esportazione Android');
writeFileSync(backup,source.replace('export async function downloadBackup(a)',`export async function downloadBackup(a){
 const {json}=await exportBackup(a);
 if(prompt('utr-save',json)!=='ok')throw Error('Copia non salvata');
}
async function browserDownload(a)`));

// Keep import.meta.url at the same depth as the portrait renderer.
// Load the phone and its local transport in one request on slow hotspots.
const entry=readFileSync(dir+'ui/game-phone.js','utf8')
 .replace("import(new URL('../connect.js', import.meta.url).href)","import('../connect.js')");
if(!entry.includes("import('../connect.js')"))throw Error('Trasporto locale mancante');
buildSync({stdin:{contents:entry+"\nimport '../local-game/identity.mjs';",resolveDir:new URL('./assets/lan/ui/',import.meta.url).pathname},
 bundle:true,format:'esm',target:['safari15','chrome96'],minify:true,external:['../network/firebase-sdk.mjs'],outfile:dir+'ui/f5/phone-boot.js'});

// Map focus is scoped to the tablet APK. Keep the existing game DOM and camera.
for(const ext of ['css','js'])cpSync('map.'+ext,dir+'map.'+ext);
for(const page of ['game-tablet.html','local-game/single.html','local-game/index.html']){
 const prefix=page.startsWith('local-game/')?'../':'./';
 const html=readFileSync(dir+page,'utf8');
 writeFileSync(dir+page,html.replace('</head>',`<link rel="stylesheet" href="${prefix}map.css"><script defer src="${prefix}map.js"></script></head>`));
}
