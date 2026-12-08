'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const files=new Set(['core.mjs','bank.mjs','random.mjs','pending.mjs','benchmark.mjs','receipt-matrix.mjs']);
(async()=>{
  let browser,server;
  try{
    server=http.createServer(async(req,res)=>{
      const file=req.url.slice(1);
      if(req.method!=='GET')return res.writeHead(405).end();
      if(!file)return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>CORE-DETERMINISM-LAB</title>');
      if(!files.has(file))return res.writeHead(404).end();
      try{
        const data=await fs.readFile(path.join(__dirname,file));
        res.writeHead(200,{'Content-Type':'text/javascript'}).end(data);
      }catch{res.writeHead(500).end();}
    });
    await new Promise((ok,err)=>server.listen(0,'127.0.0.1',ok).once('error',err));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,
      args:['--no-sandbox','--disable-dev-shm-usage']});
    const page=await browser.newPage(),outgoing=[],pageErrors=[];
    await page.route('**/*',r=>{
      if(new URL(r.request().url()).origin===origin) return r.continue();
      outgoing.push('blocked');return r.abort();
    });
    page.on('pageerror',()=>pageErrors.push('pageerror'));
    await page.goto(origin);
    const seeds=[1,17,0xffffffff];
    const other=await page.evaluate(async(seeds)=>{
      const {runBank}=await import('/benchmark.mjs');
      return {results:seeds.map(seed=>runBank({seed})),skipProbe:runBank({seed:17,includeIntentionalNegatives:false}),
        matrix:seeds.map((await import('/receipt-matrix.mjs')).runReceiptMatrix)};
    },seeds);
    const {runBank}=await import('./bank.mjs');
    assert.deepStrictEqual(other.results,seeds.map(seed=>runBank({seed})));
    const {runReceiptMatrix}=await import('./receipt-matrix.mjs');
    assert.deepStrictEqual(other.matrix,seeds.map(runReceiptMatrix));
    assert.deepStrictEqual(other.skipProbe,runBank({seed:17,includeIntentionalNegatives:false}));
    for(const result of other.results){assert.equal(result.counts.FAIL,0);assert.equal(result.counts.SKIP,0);}
    assert.ok(other.skipProbe.counts.SKIP>0);assert.equal(other.skipProbe.counts.FAIL,0);
    assert.deepStrictEqual(outgoing,[]);assert.deepStrictEqual(pageErrors,[]);
    const details={node:process.version,browser:browser.version(),parity:true,requestsOutsideLoopback:0,pageErrors:0,...other};
    if(process.argv[2]) await fs.writeFile(process.argv[2],JSON.stringify(details,null,2)+'\n',{flag:'wx'});
    for(const r of other.results)console.log('PARITY seed=%d PASS=%d FAIL=%d SKIP=%d',r.seed,r.counts.PASS,r.counts.FAIL,r.counts.SKIP);
    for(const r of other.matrix)console.log('MATRIX seed=%d PASS=%d FAIL=%d',r.seed,r.counts.PASS,r.counts.FAIL);
    if(other.matrix.some(r=>r.counts.FAIL))process.exitCode=1;
    console.log('SKIP control:',other.skipProbe.counts);
    console.log('Actual Chromium:',details.browser,'vs Node',details.node);
  }finally{await browser?.close();server?.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
