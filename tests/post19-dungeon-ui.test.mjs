import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';

test('POST-19: dungeon controls target only projected rooms and keep pan, zoom and keyboard distinct', {timeout:30000},async()=>{
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/')return res.writeHead(200,{'Content-Type':'text/html'}).end('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;background:#05090c"><main></main>');
  if(!/^\/[\w/.-]+\.js$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{const source=await fs.readFile('dist'+path);res.writeHead(200,{'Content-Type':'text/javascript'}).end(source);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{
   const {mountTablet}=await import('/ui/f5/tablet.js');
   const camera={zoom:1};
   const table=mountTablet(document.querySelector('main'),camera);
   const rooms=[
    {id:'r1',visibility:'known',column:1,row:1,title:'Stanza 1',mechanism:'door',occupants:['Ada','Bruno']},
    {id:'r2',visibility:'unexplored',column:2,row:1,hint:'RISERVATO',mechanism:'trap'},
    {id:'r3',visibility:'known',column:2,row:2,title:'Stanza 8'},
   ];
   const paths=[{a:'r1',b:'r2'}];
   const ada={slot:'s0',player:'p0',name:'Ada',room:'r1',actions:[
    {id:'move:r2',label:'Entra nella stanza 2',room:'r2'},
    {id:'return',label:'Rientra sulla nave',confirm:true}
   ]};
   const bruno={slot:'s1',player:'p1',name:'Bruno',room:'r1',actions:[{id:'collect',label:'Raccogli risorsa'}]};
   window.invocations=[];
   window.replica=(removeAda=false)=>table.update({view:'dungeon',title:'Mappa conosciuta',rooms,paths,theme:'base',units:removeAda?[bruno]:[ada,bruno]},
    {onDungeonAction:(u,a)=>window.invocations.push([u.slot,a.id])});
   window.replica();
  });
  assert.equal(await page.locator('[data-room-visibility="known"] [data-dungeon-mechanism="door"]').count(),1);
  assert.equal(await page.locator('[data-room-visibility="unexplored"] [data-dungeon-mechanism]').count(),0);
  const calls=()=>page.evaluate(()=>window.invocations);
  assert.equal(await page.getByRole('button',{name:'Spostati in stanza 2'}).count(),0);
  assert.equal(await page.getByText('RISERVATO').count(),0);
  await page.getByRole('button',{name:'Seleziona Ada',exact:true}).tap();
  const destination=page.getByRole('button',{name:'Spostati in stanza 2',exact:true});
  await destination.waitFor();
  assert.equal(await page.getByRole('button',{name:'Spostati in stanza 8'}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Seleziona Ada',exact:true}).getAttribute('aria-pressed'),'true');
  await destination.tap();
  assert.deepEqual(await calls(),[['s0','move:r2']]);
  const map=page.locator('svg[aria-label="Mappa di stanze e corridoi noti"]');
  const box=await destination.boundingBox(),before=await map.getAttribute('viewBox');
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();await page.mouse.move(box.x+box.width/2+50,box.y+box.height/2+23,{steps:5});await page.mouse.up();
  assert.equal((await calls()).length,1);
  assert.notEqual(await map.getAttribute('viewBox'),before);
  const handset=await page.context().newCDPSession(page);
  const viewport=await map.boundingBox();
  const x=Math.round(viewport.x+viewport.width*.5),y=Math.round(viewport.y+viewport.height*.48);
  const point=(id,x,y)=>({id,x,y});
  const beforePinch=await map.getAttribute('viewBox');
  await handset.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(0,x-30,y),point(1,x+30,y)]});
  await handset.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(0,x-65,y),point(1,x+65,y)]});
  await handset.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.notEqual(await map.getAttribute('viewBox'),beforePinch);
  assert.equal((await calls()).length,1,'no action may be sent by a two-finger gesture');
  await handset.detach();
  await map.press('+');
  const zoomed=await map.getAttribute('viewBox');
  await page.evaluate(()=>window.replica());
  await page.waitForFunction(value=>document.querySelector('svg[aria-label="Mappa di stanze e corridoi noti"]').getAttribute('viewBox')===value,zoomed);
  assert.equal(await page.getByRole('button',{name:'Seleziona Ada',exact:true}).getAttribute('aria-pressed'),'true');
  await destination.press('Enter');
  assert.equal((await calls()).length,2);
  await page.getByRole('button',{name:'Annulla selezione'}).click();
  assert.equal(await destination.count(),0);
  await page.getByRole('button',{name:'Scegli Bruno dall’equipaggio'}).click();
  await page.getByRole('button',{name:'Raccogli risorsa',exact:true}).click();
  assert.deepEqual((await calls()).at(-1),['s1','collect']);
  await page.getByRole('button',{name:'Scegli Ada dall’equipaggio'}).click();
  await page.evaluate(()=>window.replica(true));
  assert.equal(await destination.count(),0);
  assert.equal(await page.getByRole('button',{name:'Seleziona Ada'}).count(),0);
  if(process.env.POST19_DUNGEON_SCREENSHOT){
   await page.evaluate(()=>window.replica());
   await page.getByRole('button',{name:'Scegli Ada dall’equipaggio'}).click();
   await page.screenshot({path:process.env.POST19_DUNGEON_SCREENSHOT});
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
