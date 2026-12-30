import {cpSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
const dir='assets/lan/';
rmSync('assets',{recursive:true,force:true});
cpSync('../dist/lan',dir,{recursive:true});
cpSync('connect.js',dir+'connect.js');
for(const role of ['tablet','phone']){
 const path=dir+'game-'+role+'.html';
 let html=readFileSync(path,'utf8').replace(/<a [^>]*data-utr-link[^>]*>[^<]*<\/a>/g,'').replace(/<script defer src="\.\/vendor\/(?:jsQR|qrcode-generator)\.js"><\/script>/g,'');
 if(role==='tablet')html=html.replace('<div id="player-fields">','<label for="room-code">Scegli il codice stanza</label><input id="room-code" maxlength="12" autocomplete="off" placeholder="Es. LUNA"><p>Usa da 3 a 12 lettere o numeri. Comunicalo ai giocatori.</p><div id="player-fields">')
 .replace('</body>',`<script>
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
 writeFileSync(path,html);
}
cpSync('NanoHTTPD-LICENSE.txt',dir+'NanoHTTPD-LICENSE.txt');

const backup=dir+'saves/backup.js';
const source=readFileSync(backup,'utf8');
if(!source.includes('export async function downloadBackup(a)'))throw Error('Verifica esportazione Android');
writeFileSync(backup,source.replace('export async function downloadBackup(a)',`export async function downloadBackup(a){
 const {json}=await exportBackup(a);
 if(prompt('utr-save',json)!=='ok')throw Error('Copia non salvata');
}
async function browserDownload(a)`));
