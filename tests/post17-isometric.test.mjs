import test from 'node:test';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
test('POST-17: tre mappe isometriche procedurali, collegamenti reali, nebbia e camera persistente',{timeout:45000},async()=>{
const server=createServer(async(req,r)=>{
  if(req.url==='/fixture')return r.writeHead(200,{'Content-Type':'text/html'}).end('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#000"><main id="subject"></main>');
  const path=new URL(req.url,'http://127.0.0.1').pathname;if(!/^\/[\w/.-]+\.js$/.test(path)||path.includes('..'))return r.writeHead(404).end();
  try{r.writeHead(200,{'Content-Type':'text/javascript'}).end(await fs.readFile('dist'+path))}catch{r.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
 const samples=await page.evaluate(async()=>{
  const {startLocal}=await import('/game/f5/local-session.js');
  const {setup,suggest}=await import('/game/f5/local-config.js');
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
  const {mountTablet}=await import('/ui/f5/tablet.js');const widget=mountTablet(document.querySelector('#subject'));
  window.render=i=>widget.update({view:'dungeon',title:'Mappa esplorata',...entries[i]}, {});
  return entries.map(e=>({seed:e.seed,theme:e.theme,rooms:e.rooms.length,known:e.rooms.filter(x=>x.visibility==='known').length,paths:e.paths.length,occupied:e.rooms.filter(x=>x.occupants?.length).length}));
 });
 if(samples.length!==3)throw Error('Missing samples: '+JSON.stringify(samples));
 for(let i=0;i<3;i++){
  const sample=samples[i];await page.evaluate(i=>window.render(i),i);
  if(await page.locator('svg line').count()!==sample.paths)throw Error('Bad public route count');
  if(await page.locator('polygon[stroke-dasharray]').count()!==sample.rooms-sample.known)throw Error('Incorrect fog count');
  if(i===2)await page.setViewportSize({width:768,height:1024});
  if(process.env.POST17_SHOTS)await page.screenshot({path:process.env.POST17_SHOTS+'/isometria-'+sample.theme+'.png'});
 }
 const prior=await page.locator('svg').getAttribute('viewBox');
 await page.getByText('Comandi mappa',{exact:true}).click();
 await page.getByRole('button',{name:'Ingrandisci',exact:true}).click();
 const after=await page.locator('svg').getAttribute('viewBox');
 if(prior===after)throw Error('No zoom');
 await page.evaluate(()=>window.render(2));
 if(after!==await page.locator('svg').getAttribute('viewBox'))throw Error('Lost zoom on refresh');
 await page.setViewportSize({width:360,height:800});
 if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))throw Error('Page overflows at 360');
 console.log(JSON.stringify(samples));
}finally{await browser?.close();await new Promise(r=>server.close(r));}

});
