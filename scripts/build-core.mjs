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
  'ui/game-tablet-device.js','art/logo.webp','art/nave.webp','art/orbita.svg','art/orbita-apple.png','manifest.webmanifest',
  ...files('local-game').filter(p=>!['local-game/index.html','local-game/solo-sw.js'].includes(p))].sort();
const hash=createHash('sha256');
for(const p of paths)hash.update(p+'\0').update(readFileSync('dist/'+p));
writeFileSync('dist/local-game/solo-assets.js','self.soloAssets='+JSON.stringify({version:hash.digest('hex').slice(0,20),paths})+';\n');
