import {parseArgs} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeFixture,fixtureGrid} from './fixtures.mjs';
import {DEMO_IDS,illustrativeAdapter} from './demo.mjs';
import {inventory,runSuite,toCSV,summarizeRuns} from './runner.mjs';
try {
  const {values:v}=parseArgs({options:{seed:{type:'string',default:'42'},players:{type:'string',default:'6'},survivors:{type:'string'},
    profile:{type:'string',default:'equilibrata'},adapter:{type:'string'},json:{type:'string'},csv:{type:'string'},matrix:{type:'boolean'},stable:{type:'boolean'}}});
  if(!/^\d+$/.test(v.seed)||!/^\d+$/.test(v.players)||(v.survivors!==undefined&&!/^\d+$/.test(v.survivors)))throw new Error('numeric-options');
  const opts={seed:Number(v.seed),players:Number(v.players),survivors:v.survivors===undefined?undefined:Number(v.survivors),profile:v.profile};
  const adapter=v.adapter?(await import(pathToFileURL(resolve(v.adapter)).href)).default:illustrativeAdapter();
  const cases=[...inventory(),...(!v.adapter?DEMO_IDS.map(x=>[x,'diagnostic']):[])];
  const fixtures=v.matrix?fixtureGrid(opts):[makeFixture(opts)];
  if(v.matrix&&v.csv)throw new Error('csv-requires-single-config');
  const runs=[];
  for(const fixture of fixtures)runs.push(await runSuite({adapter,cases,fixture,measure:!v.stable}));
  const output={schemaVersion:1,runs,aggregate:summarizeRuns(runs)};
  if(v.json)await writeFile(v.json,JSON.stringify(output,null,2)+'\n');
  if(v.csv)await writeFile(v.csv,toCSV(runs[0]));
  console.log(JSON.stringify({runs:runs.map(({people,survivors,summary,runMeasurement})=>({people,survivors,summary,runMeasurement})),
    aggregate:output.aggregate},null,2));
  if(runs.some(r=>r.summary.fail))process.exitCode=1; // La demo include negativi intenzionali.
} catch {console.error('Configurazione non valida o esportazione non riuscita. Vedere README.');process.exitCode=2;}
