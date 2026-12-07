import {readFile,writeFile,link,rm,mkdtemp} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {migrate,decode} from './checkpoint.mjs';
const [source,destination,campaignId,checkpointId]=process.argv.slice(2);
if(!source||!destination||!campaignId||!checkpointId||process.argv.length!==6){
  console.error('Uso: node migrate.mjs origine.json nuova-copia.json campagna checkpoint');
  process.exit(2);
}
let stage;
try {
  const b=await readFile(source,'utf8');
  const bytes=migrate(b,{campaignId,checkpointId});
  if(decode(bytes).bytes!==bytes) throw Error('Round trip');
  // Create private temporary data in the destination directory. Publish via exclusive
  // hard link on the same filesystem; existing originals/destinations remain untouched.
  stage=await mkdtemp(join(dirname(destination),'.migration-'));
  const tmp=join(stage,'checkpoint');
  await writeFile(tmp,bytes,{flag:'wx',mode:0o600});
  await link(tmp,destination);
  console.log('Copia sintetica verificata e creata; originale invariato.');
} catch(e) {
  console.error('Migrazione rifiutata:',e.code??'VALIDATION');
  process.exitCode=1;
} finally {
  if(stage) await rm(stage,{recursive:true,force:true});
}
