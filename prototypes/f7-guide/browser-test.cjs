const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {performance}=require('node:perf_hooks');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const chrome=process.env.CHROMIUM_PATH||undefined;
const out=process.env.GUIDE_EVIDENCE;
const url=f=>pathToFileURL(join(__dirname,f)).href;
const dims=[[320,640],[360,800],[390,844],[430,932],[640,320],[932,430],[768,1024],[1024,768],[1440,900]];
(async()=>{
 const browser=await chromium.launch({executablePath:chrome,args:['--no-sandbox','--disable-dev-shm-usage']});
 let findings=[],matrix=[],ticks=[],assets=[];
 const t0=performance.now();
 async function shot(p,n){if(out){await fs.mkdir(out,{recursive:true});await p.screenshot({path:join(out,n+'.png')});assets.push(n+'.png');}}
 try {
  for (const [width,height] of dims) {
   const context=await browser.newContext({offline:true,viewport:{width,height},deviceScaleFactor:1});
   const page=await context.newPage();const errors=[];const network=[];
   page.on('pageerror',e=>errors.push(String(e)));
   page.on('request',req=>{if(!req.url().startsWith('file:'))network.push(req.url());});
   for (const file of ['index.html','matrice.html']) {
    await page.goto(url(file));await page.locator('#cerca').waitFor();
    const res=await page.evaluate(()=>{
     const contrast=(a,b)=>{
      const toLinear=x=>{x/=255;return x<=0.04045?x/12.92:((x+.055)/1.055)**2.4};
      const lum=x=>x.map(toLinear).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
      const a2=lum(a),b2=lum(b);
      return (Math.max(a2,b2)+.05)/(Math.min(a2,b2)+.05);
     };
     const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number);
     const items=[...document.querySelectorAll('h1,h2,.panel p,.panel li,.notice,blockquote,a:not(.skip),td,th,label,button')].filter(e=>e.getClientRects().length);
     const measures=items.map(e=>{
      let p=e,b=[0,0,0];
      while(p){const v=rgb(getComputedStyle(p).backgroundColor);if(v.length===3||(v.length===4&&v[3]>0)){b=v.slice(0,3);break;}p=p.parentElement;}
      return contrast(rgb(getComputedStyle(e).color).slice(0,3),b);
     });
     const touch=[...document.querySelectorAll('nav li a,button,.actions a,input')].filter(e=>e.getClientRects().length).map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height]);
     return {width:innerWidth,contentWidth:document.documentElement.scrollWidth,
      panels:document.querySelectorAll('section[data-search]').length,rows:document.querySelectorAll('tbody tr').length,
      contrastMin:Math.min(...measures),touchHeight:Math.min(...touch.map(v=>v[1])),
      tableOverflow:document.querySelector('.table-wrap')?.scrollWidth};
    });
    assert.equal(res.width,width);assert.ok(res.contentWidth<=width+1,JSON.stringify(res));
    assert.ok(res.contrastMin>=4.5,JSON.stringify(res));
    assert.ok(res.touchHeight>=43.9,JSON.stringify(res));
    assert.ok(file==='index.html'?res.panels===24:res.rows===197);
    matrix.push({file,width,height,...res});
   }
   assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
   if(width===320) await shot(page,'03-matrice-320');
   await context.close();
  }
  findings.push('18 prove dimensione/orientamento · offline file:// · overflow e contrasto');
  const context=await browser.newContext({offline:true,viewport:{width:390,height:844}});
  const page=await context.newPage();await page.goto(url('index.html'));
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Vai al contenuto');
  await page.keyboard.press('Enter');assert.ok(page.url().endsWith('#contenuto'));
  await page.goto(url('index.html')+'#rapido'); await shot(page,'01-guida-rapida-390');
  const links=await page.locator('nav li a').evaluateAll(ns=>ns.map(n=>n.getAttribute('href')));
  for(const href of links){await page.locator('nav a[href="'+href+'"]').click();await page.waitForFunction(h=>location.hash===h,href);assert.ok(await page.locator(href+' h2').isVisible());}
  await page.waitForFunction(()=>document.activeElement?.closest('section')?.id==='matrice');
  findings.push('24 voci navigabili e focus da tastiera');
  await page.locator('#cerca').fill('dèbìto aliéno');
  assert.equal(await page.locator('#speciali').isVisible(),true);assert.equal(await page.locator('#equipaggio').isVisible(),false);
  await shot(page,'02-ricerca-390');
  await page.locator('#cerca').fill('termine-inesistente-zz91');assert.match(await page.locator('#risultati').innerText(),/Nessun risultato/);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#equipaggio').isVisible(),true);
  await page.locator('#cerca').fill('debito alieno');assert.equal(await page.locator('#equipaggio').isVisible(),false);
  await page.evaluate(()=>location.hash='equipaggio');await page.waitForFunction(()=>!document.getElementById('equipaggio').hidden);
  assert.equal(await page.locator('#cerca').inputValue(),'');
  findings.push('ricerca accent-insensitive · nessun esito · Escape · collegamento a sezione filtrata ripristinato');
  await page.goto(url('matrice.html'));
  await page.locator('#cerca').fill('183');assert.ok(await page.locator('#r183').isVisible());assert.equal(await page.locator('#r105').isVisible(),false);
  await page.locator('#azzera').click();assert.equal(await page.locator('tbody tr:visible').count(),197);
  await page.locator('#r183 a').first().click();await page.waitForURL('**/index.html#risorse');
  findings.push('ricerca/regole nell’appendice e rinvio al quadro giocatori');
  await context.close();
  const desktop=await browser.newContext({offline:true,viewport:{width:1440,height:900}});
  const p=await desktop.newPage();
  await p.goto(url('index.html'));await shot(p,'04-indice-desktop');
  await p.locator('#cerca').fill('termine-inesistente-zz91');await p.emulateMedia({media:'print'});
  assert.equal(await p.locator('section[data-search]:visible').count(),24);
  if(out) {
   await p.pdf({path:join(out,'guida-stampa.pdf'),format:'A4',margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}});
   assets.push('guida-stampa.pdf');
  }
  await p.emulateMedia({media:'screen'});await p.goto(url('matrice.html'));await p.locator('#cerca').fill('183');await p.emulateMedia({media:'print'});
  assert.equal(await p.locator('tbody tr:visible').count(),197);
  if(out) {await p.pdf({path:join(out,'matrice-stampa.pdf'),format:'A4',margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}});
  assets.push('matrice-stampa.pdf');}
  findings.push('stampa del documento intero anche con ricerca attiva');
  await desktop.close();
  const nojs=await browser.newContext({offline:true,javaScriptEnabled:false,viewport:{width:320,height:640}});
  const plain=await nojs.newPage();await plain.goto(url('index.html'));
  assert.equal(await plain.locator('section[data-search]:visible').count(),24);assert.equal(await plain.locator('.search').isVisible(),false);
  await plain.locator('nav a[href="#traditori"]').click();assert.ok(plain.url().endsWith('#traditori'));
  await plain.goto(url('matrice.html'));assert.equal(await plain.locator('tbody tr').count(),197);
  findings.push('funzioni di base HTML senza JavaScript, in assenza di rete');
  await nojs.close();
  const result={browser:browser.version(),matrix,checks:findings,assets,elapsedMs:Math.round(performance.now()-t0)};
  console.log(JSON.stringify(result,null,2));if(out)await fs.writeFile(join(out,'browser.json'),JSON.stringify(result,null,2)+'\n');
 } finally {await browser.close();}
})().catch(err=>{console.error(err.stack);process.exitCode=1;});
