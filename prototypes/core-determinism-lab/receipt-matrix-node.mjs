import {writeFileSync} from 'node:fs';
import {runReceiptMatrix} from './receipt-matrix.mjs';
const runs=[1,17,0xffffffff].map(runReceiptMatrix);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(runs,null,2)+'\n',{flag:'wx'});
for(const r of runs)console.log('MATRIX seed=%d PASS=%d FAIL=%d',r.seed,r.counts.PASS,r.counts.FAIL);
if(runs.some(r=>r.counts.FAIL))process.exitCode=1;
