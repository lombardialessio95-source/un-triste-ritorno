import { rmSync, cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
rmSync('dist', { recursive: true, force: true });
const result = spawnSync(process.platform === 'win32' ? 'tsc.cmd' : 'tsc', ['-p', 'tsconfig.json'], { stdio: 'inherit', shell: process.platform === 'win32' });
if (result.error || result.status !== 0) throw result.error ?? new Error('TypeScript build failed');
cpSync('static', 'dist', { recursive: true });

// Deterministic cache version for the isolated offline single-player shell.
// No Firebase transport, Rules, multiplayer pages, or data are in this cache.
const files=(dir)=>readdirSync('dist/'+dir,{withFileTypes:true}).flatMap(f=>{
  const path=dir+'/'+f.name; return f.isDirectory()?files(path):[path];
});
const paths=[...files('game').filter(p=>p.endsWith('.js')&&p!=='game/f5/session-port.js'),
  ...files('ui/f5').filter(p=>p.endsWith('.js')),
  'ui/game-tablet-device.js','art/orbita-192.png','art/orbita-512.png','art/orbita-maskable.png','art/logo.webp','art/nave.webp','art/orbita.svg','art/orbita-apple.png','manifest.webmanifest',
  ...files('local-game').filter(p=>!['local-game/index.html','local-game/solo-sw.js'].includes(p))].sort();
const hash=createHash('sha256');
for(const p of paths)hash.update(p+'\0').update(readFileSync('dist/'+p));
writeFileSync('dist/local-game/solo-assets.js','self.soloAssets='+JSON.stringify({version:hash.digest('hex').slice(0,20),paths})+';\n');

// Separate offline scope. No Firebase SDK, online invitations or campaign data.
const lan='dist/lan/';
cpSync('scripts/lan',lan,{recursive:true});
for(const p of ['game-tablet.html','game-phone.html','game-tablet.css','style.css','menu.css','art','vendor','local-game/identity.css','local-game/identity.mjs','local-game/assets','local-game/audio','local-game/guida','manifest.webmanifest','game','network','saves','ui','core']){
 cpSync('dist/'+p,lan+p,{recursive:true});
}
const wifiManifest=JSON.parse(readFileSync(lan+'manifest.webmanifest','utf8'));
writeFileSync(lan+'manifest.webmanifest',JSON.stringify({...wifiManifest,name:'Un triste ritorno · Wi-Fi locale',short_name:'Ritorno Wi-Fi',start_url:'./index.html'}));
cpSync('node_modules/jsqr/dist/jsQR.js',lan+'vendor/jsQR.js');
cpSync('node_modules/jsqr/LICENSE',lan+'vendor/jsQR.LICENSE.txt');
for(const role of ['phone','tablet']){
 const p=lan+'game-'+role+'.html';
 writeFileSync(p,readFileSync(p,'utf8').replace('./lan/entry.js','./entry.js').replace('</head>','<script defer src="./vendor/jsQR.js"></script>'+(role==='phone'?'<script defer src="./vendor/qrcode-generator.js"></script>':'')+'<style>.pair svg,.pair video{display:block;width:min(100%,26rem,67vh);height:auto;margin:.6rem auto}.pair video[hidden]{display:none}.pair textarea{display:block;width:95%}.pair button{min-height:46px;margin:.25rem}.pair button:first-child{background:#a7eadc;color:#082120}</style></head>').replace('Plancia di gioco','Plancia · Wi-Fi locale').replace('Entra in partita','Entra in partita · Wi-Fi locale'));
}
const offline=files('lan').filter(p=>!p.endsWith('offline.js')).sort();
const digest=createHash('sha256');
for(const p of offline)digest.update(p).update(readFileSync('dist/'+p));
writeFileSync(lan+'offline.js','const version="utr-wifi-'+digest.digest('hex').slice(0,16)+'",files='+JSON.stringify(offline.map(x=>x.slice(4)))+';\n'+readFileSync(lan+'offline.js','utf8'));
