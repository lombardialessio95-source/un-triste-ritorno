import {mkdirSync,writeFileSync,symlinkSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sha256,relPath} from './paths.mjs';
export const config={deploymentDir:'site',manifestPath:'site/manifest.webmanifest',sourceRoots:['src'],assetRoots:['site/media'],
  allowedExternalOrigins:['https://static.example.invalid'],requiredFiles:['site/version.txt'],maxFileBytes:20000,maxTextBytes:100000};
export const syntheticMarker=['D',...'iagnostic','Only','X3','Aq8'].join('');
export function installFixture(folder,variant='good'){
  if(!['good','bad','partial'].includes(variant))throw new Error('variant');
  const write=(p,v)=>{if(!relPath(p))throw new Error('not-relative'); const path=resolve(folder,p);
    mkdirSync(dirname(path),{recursive:true});writeFileSync(path,typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v)+'\n',{flag:'wx'});
  };
  write('site/index.html','<!doctype html><meta charset="utf-8"><title>UTR demo di rilascio</title><link rel="manifest" href="manifest.webmanifest"><link rel="stylesheet" href="style.css"><script type="module" src="entry.mjs"></script><a href="info/index.html">Info</a><img src="media/mark.svg" alt="Segno">');
  write('site/info/index.html','<title>Info</title><a href="../index.html">Indietro</a>');
  write('site/entry.mjs','export const version="1.2.3";');
  write('site/manifest.webmanifest',{id:'./',start_url:'./',scope:'./',icons:[{src:'media/mark.svg',sizes:'any'}]});
  write('site/style.css','body{background:black;color:white}header{background:url(media/mark.svg)}');
  write('site/media/mark.svg','<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><path d="M0 0h48v48H0z"/></svg>');
  write('site/version.txt','1.2.3\n');
  write('src/boot.js','import firebase from "firebase/app"; export {firebase};');
  write('package.json',{name:'utr-demo-fixture',version:'1.2.3',dependencies:{firebase:'^1.0.0',...(variant==='bad'?{redundant:'^1.0.0'}:{})}});
  write('package-lock.json',{lockfileVersion:3,packages:{'':{dependencies:{firebase:'^1.0.0'}}}});
  write('src/public-config.js','export const config={apiKey:"public-fixture-value",authDomain:"fixture.example.invalid",projectId:"utr-diagnostic"};');
  write('docs/.env.example','PUBLIC_NAME=example\n');
  if(variant==='bad'){
    write('site/case.html','<img src="media/MARK.svg"><img src="/rootpath.svg"><img src="https://other.example.invalid/x.png"><script src="%2e%2e/private.js"></script><script type=module src=missing.mjs></script>');
    write('site/media/orphan.webp','synthetic-unreferenced');
    write('site/oversize.dat',Buffer.alloc(20001,3));
    write('src/settings.json',{service_key:syntheticMarker});
    write('saves/synthetic.json',{campaignId:'fixture-camp',players:[],turn:0});
    write('site/prototypes/f7/demo.html','<p>Not for publication</p>');
    symlinkSync('media/mark.svg',resolve(folder,'site/alias.svg'));
  }
  if(variant==='partial')write('docs/over-cap.md',Buffer.alloc(100002,32));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [, , dir,variant]=process.argv;
  if(!dir||!variant)process.exitCode=2;
  else {
    mkdirSync(dir,{recursive:false}); const root=resolve(dir,'target'); mkdirSync(root);
    installFixture(root,variant);
    const evidence=resolve(dir,'evidence');mkdirSync(evidence);
    const a=resolve(evidence,'a');const b=resolve(evidence,'b');mkdirSync(a);mkdirSync(b);
    const bytes=Buffer.from('artifact only synthetic\n');
    for(const v of [a,b])writeFileSync(resolve(v,'build.txt'),bytes);
    writeFileSync(resolve(evidence,'version.txt'),'1.2.3\n');
    writeFileSync(resolve(dir,'config.json'),JSON.stringify(config));
    writeFileSync(resolve(dir,'inventory.json'),JSON.stringify({
      versionSchema:1,version:'1.2.3',commit:'0'.repeat(40),tree:'0'.repeat(40),deploymentDir:'site',
      versionMarker:'version.txt',artifacts:[{path:'a/build.txt',bytes:bytes.length,sha256:sha256(bytes)}],
      rebuild:{directoryA:'a',directoryB:'b'}
    }));
  }
}
