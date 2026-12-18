import test from 'node:test';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
test('POST-18: ambienti procedurali, vera comparativa 2D/POST-17/POST-18, camera e segreti',{timeout:45000},async()=>{
const server=createServer(async(req,r)=>{
  const route=new URL(req.url,'http://127.0.0.1').pathname;
  if(route==='/fixture')return r.writeHead(200,{'Content-Type':'text/html'}).end('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#000"><main id="subject"></main>');
  const m=route.match(/^\/(published|post17|post18)(\/[\w/.-]+\.js)$/);
  if(!m||m[2].includes('..'))return r.writeHead(404).end();
  const build={published:process.env.POST18_PUBLISHED_DIST,post17:process.env.POST18_POST17_DIST,post18:'dist'}[m[1]];
  if(!build)return r.writeHead(404).end();
  try{const file=await fs.readFile(build+m[2]);r.writeHead(200,{'Content-Type':'text/javascript'}).end(file)}catch{r.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
 const samples=await page.evaluate(async()=>{
  const {startLocal}=await import('/post18/game/f5/local-session.js');
  const {setup,suggest}=await import('/post18/game/f5/local-config.js');
  const entries=[];
  for(let seed=1;seed<500&&entries.length<3;seed++){
   const game=startLocal(setup(3,['Ada','Bruno','Carla'],suggest(3),[]),'memory',{seed});
   const location=Object.entries(game.checkpoint().snapshot.galaxy.locations).find(([_,x])=>x==='planet')?.[0];
   if(!location)continue;
   for(const action of ['begin','step','mutiny-open'])game.boardAction(action);
   for(const p of ['p1','p2'])game.phoneAction(p,undefined,'request:no');
   game.boardAction('mutiny-apply');game.continueAutomatic();
   if(game.propose('p0',location)||game.boardAction('planet')||game.dispatch('p0',['s0','s2','s3'],0))continue;
   for(const [p,s] of [['p0','s0'],['p1','s2'],['p2','s3']]){
    for(let i=0;i<3;i++){
     const choice=game.phoneChoices(p,s).find(c=>c.id.startsWith('move:')&&Number(c.id.match(/_r(\d+)$/)?.[1])===i+1);
     if(!choice||game.phoneAction(p,s,choice.id))break;
     if(p==='p2'&&i===0)break;
    }
   }
   const theme=game.dungeonTheme(),d=game.publicDungeon();
   if(!theme||entries.some(e=>e.theme===theme)||d.rooms.length<3)continue;
   entries.push({seed,theme,rooms:d.rooms,paths:d.paths});
  }
  window.entries=entries;
  const {mountTablet}=await import('/post18/ui/f5/tablet.js');let widget=mountTablet(document.querySelector('#subject'));
  window.render=(i,onlyEntry=false)=>{const entry=entries[i];widget.update({view:'dungeon',title:'Mappa esplorata',...entry,
   ...(onlyEntry?{rooms:[entry.rooms.find(r=>r.visibility==='known')],paths:[]}:{} )}, {});};
  window.renderRedactionCheck=()=>{
   const entry=entries[0],hidden=entry.rooms.find(r=>r.visibility==='unexplored');
   widget.update({view:'dungeon',title:'Mappa esplorata',...entry,
    rooms:entry.rooms.map(r=>r===hidden?{...r,hint:'RISERVATO_CARBURANTE',occupants:['RISERVATO_EQUIPAGGIO'],enemies:['RISERVATO_NEMICO']}:r)}, {});
  };
  window.renderBuild=async (version,i)=>{
   const {mountTablet}=await import('/'+version+'/ui/f5/tablet.js');
   const mount=document.querySelector('#subject');const child=document.createElement('div');mount.replaceChildren(child);
   widget=mountTablet(child);window.render(i);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  };
  return entries.map(e=>({seed:e.seed,theme:e.theme,rooms:e.rooms.length,known:e.rooms.filter(x=>x.visibility==='known').length,paths:e.paths.length,occupied:e.rooms.filter(x=>x.occupants?.length).length}));
 });
 if(samples.length!==3)throw Error('Missing samples: '+JSON.stringify(samples));
 for(let i=0;i<3;i++){
  const sample=samples[i];await page.evaluate(i=>window.render(i),i);
  if(await page.locator('svg line').count()!==sample.paths)throw Error('Bad public route count');
  if(await page.locator('polygon[stroke-dasharray]').count()!==sample.rooms-sample.known)throw Error('Incorrect fog count');
  if(process.env.POST18_SHOTS){
   const comparisons=process.env.POST18_PUBLISHED_DIST&&process.env.POST18_POST17_DIST;
   for(const stage of comparisons?['published','post17','post18']:['post18']){
    await page.evaluate(([stage,i])=>window.renderBuild(stage,i),[stage,i]);
    assert.equal(await page.locator('.f5-iso-scene').count(),stage==='published'?0:1,stage+' did not use expected renderer');
    const boxes=await page.locator('svg[aria-label="Mappa di stanze e corridoi noti"] line').count();assert.equal(boxes,sample.paths);
    await page.screenshot({path:process.env.POST18_SHOTS+'/'+sample.theme+'-'+stage+'.png'});
   }
  }
 }
 await page.evaluate(()=>window.renderRedactionCheck());
 assert.doesNotMatch(await page.locator('#subject').textContent(),/RISERVATO_/);
 assert.equal(await page.locator('[data-room-visibility="unexplored"] [data-unit]').count(),0);
 await page.setViewportSize({width:768,height:1024});
 await page.evaluate(()=>window.render(2,true));
 await page.waitForTimeout(100);
 const coverage=await page.locator('.f5-iso-scene svg').evaluate(svg=>{
  const room=svg.querySelector('[data-room-visibility="known"]').getBoundingClientRect(),map=svg.getBoundingClientRect();
  return {x:room.width/map.width,y:room.height/map.height};
 });
 assert.ok(Math.max(coverage.x,coverage.y)>.75,JSON.stringify(coverage));
 await page.evaluate(()=>window.render(2));
 await page.waitForTimeout(100);
 const prior=await page.locator('svg').getAttribute('viewBox');
 await page.getByText('Comandi mappa',{exact:true}).click();
 await page.getByRole('button',{name:'Ingrandisci',exact:true}).click();
 const after=await page.locator('svg').getAttribute('viewBox');
 if(prior===after)throw Error('No zoom');
 await page.evaluate(()=>window.render(2));
 await page.waitForTimeout(100);
 if(after!==await page.locator('svg').getAttribute('viewBox'))throw Error('Lost zoom on refresh');
 await page.setViewportSize({width:360,height:800});
 if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))throw Error('Page overflows at 360');
 console.log(JSON.stringify({samples,oneRoomCoverage:coverage}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}

});
