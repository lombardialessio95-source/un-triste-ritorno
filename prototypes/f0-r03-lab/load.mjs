import {stripTypeScriptTypes} from 'node:module';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
export async function build() {
  const temp=await mkdtemp(join(tmpdir(),'utr-r03-baseline-'));
  const manifest=JSON.parse(await readFile(new URL('provenienza.json',import.meta.url)));
  try {
    await writeFile(join(temp,'package.json'),'{"type":"module"}');
    for (const info of manifest.files) {
      const raw=await readFile(new URL(info.path,import.meta.url));
      if(createHash('sha256').update(raw).digest('hex')!==info.sha256 ||
         createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')!==info.blob)
        throw Error('Provenienza non verificata: '+info.path);
      const target=join(temp,info.path.slice(7).replace(/\.ts$/,'.js'));
      await mkdir(dirname(target),{recursive:true});
      await writeFile(target,stripTypeScriptTypes(raw.toString(),{mode:'transform'}));
    }
    const {RoomSequencer}=await import(pathToFileURL(join(temp,'network/sequencer.js')));
    const {sendPing}=await import(pathToFileURL(join(temp,'network/receipts.js')));
    const engine=await import(pathToFileURL(join(temp,'core/engine.js')));
    return {RoomSequencer,sendPing,engine};
  }finally{await rm(temp,{recursive:true,force:true});}
}
