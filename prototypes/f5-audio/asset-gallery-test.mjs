import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
const read=p=>readFileSync(new URL(p,import.meta.url));
const inv=JSON.parse(read('./asset-inventory.json'));
const sha=b=>createHash('sha256').update(b).digest('hex');
test('78 slot, etichette, priorità, quattro campioni legacy',()=>{
 assert.equal(inv.total,78);
 assert.equal(new Set(inv.entries.map(x=>x.id)).size,78);
 assert.deepEqual(inv.counts,{prodotto:13,provvisorio:65,mancante:0});
 assert.deepEqual(inv.entries.reduce((a,{purpose:p})=>(a[p]=(a[p]??0)+1,a),{}),
 {'illustrazione evento':45,ritratto:7,'ambientazione 2D':5,copertina:1,apertura:2,conclusione:5,icona:13});
 assert.equal(inv.entries.filter(x=>x.sample).length,4);
});
test('File, misure, compressione e impronte verificate; nessuna duplicazione del disegno',()=>{
 const bodies=new Set();
 const files=readdirSync(new URL('./assets/concepts/',import.meta.url)).sort();
 assert.deepEqual(files,inv.entries.map(e=>e.id+'.svg').sort());
 for(const e of inv.entries){
  const a=e.asset,b=read('./'+a.file),s=b.toString();
  const [w,h]=a.pixels.split('×');
  assert.match(s,new RegExp('^<svg [^>]+width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"'));
  assert.equal(sha(b),a.sha256);
  assert.equal(b.length,a.bytes);
  assert.equal(gzipSync(b).length,a.gzipBytes);
  assert.ok(a.bytes<=e.target.budgetKiB*1024,e.id+' fuori budget');
  assert.doesNotMatch(s,/<(?:script|image|animate|foreignObject)\b|\bhref=|\bon\w+=/i);
  bodies.add(sha(s.replace(/<title>[^<]*<\/title>/u,'')));
 }
 assert.equal(bodies.size,78);
});
test('La ricostruzione dell’inventario e degli SVG è identica byte per byte',()=>{
 assert.equal(JSON.parse(execFileSync(process.execPath,['inventory.mjs','--check'],{cwd:new URL('.',import.meta.url),encoding:'utf8'})).total,78);
});
