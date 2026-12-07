import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {config,installFixture,syntheticMarker} from './fixture.mjs';
import {CHECK,staticAudit} from './scan.mjs';
import {evaluate,toMarkdown} from './release-check.mjs';
import {deploymentDigest,localIdentity} from './evidence.mjs';
import {sha256,pathId} from './paths.mjs';
const sandbox=t=>{const d=mkdtempSync(join(tmpdir(),'utr-f7-release-test-'));t.after(()=>rmSync(d,{recursive:true,force:true}));return d;};
const check=(report,id)=>report.rows?.find(x=>x.id===id)??report.checks.find(x=>x.id===id);
const cli=fileURLToPath(new URL('./release-check.mjs',import.meta.url));
test('snapshot sintetico pulito: 12 controlli statici superano, non equivale a rilascio',t=>{
  const root=sandbox(t);installFixture(root);
  const a=staticAudit(root,config);
  assert.equal(a.rows.length,12);assert.ok(a.rows.every(x=>x.status===CHECK.pass),JSON.stringify(a.rows));
  const b=evaluate({root,config,mode:'synthetic'});
  assert.equal(b.ready,false); assert.equal(b.publishAuthorized,false);assert.equal(check(b,'synthetic-mode').status,CHECK.skip);
  assert.ok(b.checks.filter(x=>x.id.startsWith('phase-')).every(x=>x.status===CHECK.unknown&&!x.executed));
});
test('sintetico negativo: asset mancante/case, Pages, origine, orfano, size, segreti, salvataggi, dipendenza e prototipi',t=>{
  const root=sandbox(t);installFixture(root,'bad');const a=evaluate({root,config,mode:'synthetic'});
  for(const id of ['inventory','required','pages','remote','orphan-assets','size','credentials','saves','dependencies','lock','prototype-scope'])
    assert.equal(check(a,id).status,CHECK.fail,id);
  assert.ok(check(a,'pages').findings.some(x=>x.code==='reference-outside-deployment'));
  assert.ok(check(a,'required').findings.some(x=>x.file===pathId('site/case.html')));
  assert.ok(!JSON.stringify(a).includes(syntheticMarker));
  assert.ok(!toMarkdown(a).includes(syntheticMarker));
  assert.ok(!toMarkdown(a).includes('src/settings.json')&&!toMarkdown(a).includes('fixture-camp'));
  assert.ok(!JSON.stringify(a).includes('other.example.invalid'));
});
test('copertura parziale non passa e le informazioni omesse non figurano negli export',t=>{
  const root=sandbox(t);installFixture(root,'partial');
  const r=evaluate({root,config,mode:'synthetic'});
  for(const id of ['credentials','saves','required','pages','prototype-scope'])assert.equal(check(r,id).executed,false);
  assert.equal(check(r,'credentials').status,CHECK.unknown);
});
test('configurazione client Firebase pubblica e .env.example non sono segreti server',t=>{
  const root=sandbox(t);installFixture(root);
  const a=staticAudit(root,config);
  assert.equal(check(a,'credentials').status,CHECK.pass);
  writeFileSync(join(root,'src/internal.pem'),['-----BEGIN','PRIVATE KEY-----','SYNTHETIC ONLY'].join(' '));
  assert.equal(check(staticAudit(root,config),'credentials').status,CHECK.fail);
});
test('declared dynamic users avoid false positives; allowlist matches exact origin only',t=>{
  const root=sandbox(t);installFixture(root,'bad');
  const a=staticAudit(root,{...config,dynamicAssets:['site/media/orphan.webp'],dynamicDependencies:['redundant'],allowedExternalOrigins:['https://other.example.invalid']});
  assert.equal(check(a,'orphan-assets').status,CHECK.unknown);
  assert.equal(check(a,'dependencies').status,CHECK.unknown);
  assert.equal(check(a,'remote').status,CHECK.unknown);
  assert.equal(check(a,'orphan-assets').findings.length,0);
});
test('digest is byte-sensitive, deterministic and refuses missing deployment/path traversal',t=>{
  const root=sandbox(t);installFixture(root);const a=deploymentDigest(root,'site');
  assert.match(a,/^[0-9a-f]{64}$/);assert.equal(a,deploymentDigest(root,'site'));
  assert.equal(deploymentDigest(root,'../site'),null);
  assert.equal(deploymentDigest(root,'missing'),null);
  writeFileSync(join(root,'site/version.txt'),'1.2.4');
  assert.notEqual(a,deploymentDigest(root,'site'));
});
test('artefact hashes, missing files, inconsistent version contract and two completed outputs',t=>{
  const root=sandbox(t);installFixture(root);const storage=sandbox(t);
  for(const d of ['a','b']){mkdirSync(join(storage,d));writeFileSync(join(storage,d,'artifact'),'x');}
  const artifact={path:'a/artifact',bytes:1,sha256:sha256('x')};
  const inventory={versionSchema:1,version:'1.0.0',commit:'0'.repeat(40),tree:'0'.repeat(40),deploymentDir:'site',
    artifacts:[artifact],rebuild:{directoryA:'a',directoryB:'b'}};
  const run=(i=inventory)=>evaluate({root,config,fileRoot:storage,inventory:i,mode:'synthetic'});
  assert.equal(check(run(),'artifacts').status,CHECK.pass);
  assert.equal(check(run(),'repro').status,CHECK.pass);
  assert.equal(check(run({...inventory,artifacts:[artifact,artifact]}),'artifacts').status,CHECK.fail);
  assert.equal(check(run({...inventory,artifacts:[{...artifact,path:'../artifact'}]}),'artifacts').status,CHECK.fail);
  writeFileSync(join(storage,'b/artifact'),'y');
  assert.equal(check(run(),'repro').status,CHECK.fail);
  assert.equal(check(run({...inventory,deploymentDir:'other'}),'deployment-contract').status,CHECK.fail);
  writeFileSync(join(storage,'a/artifact'),'y');
  assert.equal(check(run(),'artifacts').status,CHECK.fail);
  assert.equal(check(run(),'inventory-release').status,CHECK.unknown);
});
test('CLI output used by reviewers: two exports, skip/unknown/fail, absence of leaks and safe exit',t=>{
  const root=sandbox(t),out=sandbox(t);installFixture(root,'bad');
  const cfg=join(out,'c.json');writeFileSync(cfg,JSON.stringify(config));
  const j=join(out,'r.json'),md=join(out,'report.md');
  const r=spawnSync(process.execPath,[cli,'--target',root,'--config',cfg,'--synthetic','--json',j,'--markdown',md],{encoding:'utf8'});
  assert.equal(r.status,1,r.stderr);const data=JSON.parse(readFileSync(j,'utf8'));const text=readFileSync(md,'utf8');
  assert.equal(data.ready,false);
  for(const status of Object.values(CHECK))assert.ok(text.includes(status),status);
  assert.ok(!text.includes(syntheticMarker));assert.ok(!readFileSync(j,'utf8').includes(syntheticMarker));
  const block=spawnSync(process.execPath,[cli,'--target',root,'--config',cfg,'--json',join(root,'mutate.json')]);
  assert.equal(block.status,2);
});
test('read-only git identity, evidence tied to ancestor and no synthetic acceptance',t=>{
  const root=sandbox(t);installFixture(root);
  const git=(...args)=>{const r=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
  git('init','-q');git('config','user.email','fixture@example.invalid');git('config','user.name','Synthetic fixture');git('add','-A');git('commit','-qm','fixture');
  const code=git('rev-parse','HEAD');const documentation='Synthetic narrative, not a phase acceptance.\n';
  mkdirSync(join(root,'docs/release-evidence'),{recursive:true});
  writeFileSync(join(root,'docs/release-evidence/F0.md'),documentation);
  writeFileSync(join(root,'docs/release-acceptances.json'),JSON.stringify({schemaVersion:1,entries:[{
    phase:'F0',authority:'CONTROLLO',decision:'accepted',scope:'integrated',acceptedCommit:code,
    evidencePath:'docs/release-evidence/F0.md',evidenceSha256:sha256(documentation)
  }],releaseChecks:[]}));
  git('add','docs/release-evidence','docs/release-acceptances.json');git('commit','-qm','synthetic schema');
  const commit=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
  assert.deepEqual(localIdentity(root),{commit,tree,clean:true});
  const inventory={versionSchema:1,version:'1.2.3',commit,tree,versionMarker:'site/version.txt',deploymentDir:'site'};
  const a=evaluate({root,config,inventory,acceptanceCommit:commit,mode:'synthetic'});
  assert.equal(check(a,'phase-F0').status,CHECK.unknown);
  const b=evaluate({root,config,inventory,acceptanceCommit:commit,mode:'repository'});
  assert.equal(check(b,'inventory-release').status,CHECK.pass);assert.equal(check(b,'phase-F0').status,CHECK.unknown);assert.equal(b.ready,false);
  assert.equal(check(b,'phase-F1').status,CHECK.unknown);
  writeFileSync(join(root,'site/version.txt'),'1.2.4');
  const c=evaluate({root,config,inventory,acceptanceCommit:commit,mode:'repository'});
  assert.equal(check(c,'inventory-release').status,CHECK.fail);assert.equal(check(c,'phase-F0').status,CHECK.unknown);
});

test('anchors and static service worker assets are resolved without executing code',t=>{
  const root=sandbox(t);installFixture(root);
  writeFileSync(join(root,'site/index.html'),'<main id="play"><a href="#play">ok</a><a href="#no">missing</a></main>');
  writeFileSync(join(root,'site/worker.js'),'cache.addAll(["./a.css","./b.png"]);');
  const r=staticAudit(root,config);
  assert.ok(check(r,'required').findings.some(x=>x.file===pathId('site/index.html')&&x.code==='referenced-anchor-absent'));
  assert.ok(check(r,'required').findings.some(x=>x.file===pathId('site/worker.js')&&x.code==='referenced-file-absent'));
});
