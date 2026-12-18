import type {Elements} from './elements.js';
import type {PublicPath,PublicRoom} from './models.js';

type Point=readonly [number,number];
export type DungeonCamera={x?:number;y?:number;zoom:number;toolsOpen?:boolean;detailsOpen?:boolean};
const palettes=[
 ['#30454a','#101d22','#596569','#65e8dc','#ff8a43'],
 ['#4c493f','#221d1a','#887458','#f5b566','#65dfcb'],
 ['#293e52','#101b29','#4c6383','#72bbff','#e769b4'],
 ['#374537','#15241e','#687465','#9ce4a6','#f3ab53'],
 ['#483a4c','#221824','#745e7c','#db9bf4','#8acaff'],
] as const;
const iso=(x:number,y:number,z=0):Point=>[(x-y)*.866,(x+y)*.5-z];
const rounded=(x:number)=>Math.round(x*10)/10;
const points=(xs:readonly Point[])=>xs.map(([x,y])=>rounded(x)+','+rounded(y)).join(' ');
const themePaint:Record<string,number>={base:0,wreck:1,lab:2,caves:3,ruins:4};
export function dungeonIso(ui:Elements,title:string,rooms:readonly PublicRoom[],paths:readonly PublicPath[],theme:string,camera:DungeonCamera,signal:AbortSignal){
 const {node,wrap,panel,button}=ui;
 const cells=rooms.filter(r=>Number.isSafeInteger(r.column)&&r.column>0&&r.column<=32&&Number.isSafeInteger(r.row)&&r.row>0&&r.row<=32);
 if(!cells.length)return panel(title,node('p','f5-muted','Nessuna stanza esplorabile al momento.'));
 const [metal,shadow,trim,light,heat]=palettes[Object.hasOwn(themePaint,theme)?themePaint[theme]!:1]!;
 const svg=<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>={},label?:string)=>{
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;return e;
 };
 function poly(shape:readonly Point[],fill:string,stroke:string=trim,wide=1){return svg('polygon',{points:points(shape),fill,stroke,'stroke-width':wide,'stroke-linejoin':'round'});}
 const cellOrigin=(r:PublicRoom)=>[(r.column-1)*113,(r.row-1)*113] as const;
 const projected=cells.map(r=>iso(...cellOrigin(r)));
 const cx=projected.map(p=>p[0]),cy=projected.map(p=>p[1]);
 const left=Math.min(...cx)-106,right=Math.max(...cx)+106,top=Math.min(...cy)-112,bottom=Math.max(...cy)+92;
 const bw=Math.max(300,right-left),bh=Math.max(210,bottom-top);
 const centerX=(left+right)/2,centerY=(top+bottom)/2;
 const map=svg('svg',{role:'img','aria-label':'Mappa di stanze e corridoi noti',tabindex:0});
 map.style.cssText='display:block;width:100%;height:100%;min-height:180px;touch-action:none;cursor:grab';
 const render=()=>{
  const width=bw/camera.zoom,height=bh/camera.zoom;
  map.setAttribute('viewBox',[(camera.x??centerX)-width/2,(camera.y??centerY)-height/2,width,height].join(' '));
 };
 const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
 const zoom=(scale:number)=>{camera.zoom=clamp(camera.zoom*scale,.72,3);render();};
 const move=(dx:number,dy:number)=>{
  camera.x=clamp((camera.x??centerX)+dx,left-55,right+55);
  camera.y=clamp((camera.y??centerY)+dy,top-55,bottom+55);render();
 };
 const focus=(useCrew:boolean)=>{
  const players=cells.filter(r=>r.visibility==='known'&&r.occupants?.length);
  if(useCrew&&players.length){
   const ps=players.map(r=>iso(...cellOrigin(r)));
   camera.x=ps.reduce((a,p)=>a+p[0],0)/ps.length;camera.y=ps.reduce((a,p)=>a+p[1],0)/ps.length-20;
   camera.zoom=ps.length===1?Math.max(1,camera.zoom):1;
  }else{camera.x=undefined;camera.y=undefined;camera.zoom=1;}
  render();
 };
 let drag:{id:number;x:number;y:number}|undefined;
 map.addEventListener('pointerdown',e=>{drag={id:e.pointerId,x:e.clientX,y:e.clientY};map.setPointerCapture(e.pointerId);},{signal});
 map.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;const rect=map.getBoundingClientRect();
  const scale=Math.max(bw/rect.width,bh/rect.height)/camera.zoom;
  move((drag.x-e.clientX)*scale,(drag.y-e.clientY)*scale);drag.x=e.clientX;drag.y=e.clientY;
 },{signal});
 for(const type of ['pointerup','pointercancel'] as const)map.addEventListener(type,()=>{drag=undefined;},{signal});
 map.addEventListener('keydown',e=>{
  const delta:Record<string,Point>={ArrowLeft:[-32,0],ArrowRight:[32,0],ArrowUp:[0,-32],ArrowDown:[0,32]};
  if(delta[e.key]){e.preventDefault();move(...delta[e.key]!);}
  else if(['+','=','-'].includes(e.key)){e.preventDefault();zoom(e.key==='-'?.8:1.25);}
 },{signal});
 const index=new Map(cells.filter(r=>r.id!==undefined).map(r=>[r.id,r]));
 const routes=new Set<string>();const adjacent=new Map<PublicRoom,Point[]>();
 const connected=(r:PublicRoom,dx:number,dy:number)=>adjacent.get(r)?.some(p=>p[0]===dx&&p[1]===dy);
 for(const p of paths){
  const a=index.get(p.a),b=index.get(p.b);if(!a||!b||a===b||a.visibility==='unexplored'&&b.visibility==='unexplored')continue;
  const key=[p.a,p.b].sort().join('\u0000');if(routes.has(key))continue;routes.add(key);
  const [ax,ay]=cellOrigin(a),[bx,by]=cellOrigin(b);
  const dx=bx-ax,dy=by-ay;const d=Math.hypot(dx,dy);if(!d)continue;
  const ux=dx/d,uy=dy/d;const wx=-uy*10,wy=ux*10;
  adjacent.set(a,[...adjacent.get(a)??[],[Math.sign(dx),Math.sign(dy)]]);
  adjacent.set(b,[...adjacent.get(b)??[],[-Math.sign(dx),-Math.sign(dy)]]);
  // One physical corridor per explicitly projected route, no geometric inference.
  map.append(poly([iso(ax+wx,ay+wy),iso(bx+wx,by+wy),iso(bx-wx,by-wy),iso(ax-wx,ay-wy)],metal,trim,3));
  const [x1,y1]=iso(ax,ay,.5),[x2,y2]=iso(bx,by,.5);
  map.append(svg('line',{x1,y1,x2,y2,stroke:light,'stroke-width':2,opacity:.65}));
 }
 const details=node('details','f5-muted'),descriptions=node('ul','f5-dungeon-summary');
 for(const room of [...cells].sort((a,b)=>a.row+a.column-b.row-b.column||a.row-b.row)){
  const [x,y]=cellOrigin(room);const [sx,sy]=iso(x,y);const r=42;
  const proj=(a:number,b:number,z=0)=>iso(x+a,y+b,z);
  const plate=(x1:number,y1:number,x2:number,y2:number,z=0)=>[proj(x1,y1,z),proj(x2,y1,z),proj(x2,y2,z),proj(x1,y2,z)];
  const group=svg('g');const label='Stanza '+((room.row-1)*6+room.column),known=room.visibility==='known';
  const members=known?(room.occupants??[]):[],enemies=known?(room.enemies?.length??0):0;
  const description=known?[members.length?'Equipaggio: '+members.join(', '):'',enemies?'Nemici: '+enemies:'',room.hint??''].filter(Boolean).join(' · '):'inesplorata';
  group.append(svg('title',{},[label,description].filter(Boolean).join(' · ')));
  if(!known){
   const fog=poly(plate(-r,-r,r,r),'#080d12','#73828d');fog.setAttribute('stroke-dasharray','4 5');group.append(fog,
    svg('text',{x:sx,y:sy-2,'text-anchor':'middle',fill:'#91a3ae','font-size':20},'?'));
  }else{
   // Beveled deck, panels with seam and bolt detail; reusable room module.
   group.append(poly([proj(-r,r),proj(r,r),proj(r,r,-7),proj(-r,r,-7)],shadow),
    poly([proj(r,-r),proj(r,r),proj(r,r,-7),proj(r,-r,-7)],'#11191e'),
    poly(plate(-r,-r,r,r),metal),poly(plate(-r+3,-r+3,r-3,r-3),metal,light,.8));
   for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const a=-36+i*18,b=-36+j*18;
    group.append(poly(plate(a,b,a+17,b+17),((i+j)%3===0)?shadow:metal,'#25323a',.6));
    const [u,v]=proj(a+2,b+2);group.append(svg('circle',{cx:u,cy:v,r:.75,fill:trim}));
   }
   function wall(a:Point,b:Point,edge:Point){
    const gap=connected(room,...edge);
    const at=(t:number,z=0)=>proj(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,z);
    for(const [lo,hi] of gap?[[0,.37],[.63,1]]:[[0,1]]){
     const u=lo!,v=hi!;
     group.append(poly([at(u),at(v),at(v,23),at(u,23)],shadow,trim,2),
      poly([at(u,23),at(v,23),at(v,25),at(u,25)],trim));
     for(let q=u+.095;q<v-.04;q+=.12){
      const [x1,y1]=at(q,2),[x2,y2]=at(q,21);
      group.append(svg('path',{d:`M${x1} ${y1}L${x2} ${y2}`,stroke:trim,'stroke-width':2,opacity:.6}));
     }
     const [lx,ly]=at((u+v)/2,17);
     group.append(svg('ellipse',{cx:lx,cy:ly,rx:14,ry:7,fill:heat,opacity:.13}),
      svg('path',{d:`M${lx-4} ${ly}h8`,stroke:heat,'stroke-width':2}));
    }
    if(gap)group.append(poly([at(.37,20),at(.63,20),at(.63,24),at(.37,24)],trim,light,.8));
   }
   wall([-r,r],[-r,-r],[-1,0]);wall([-r,-r],[r,-r],[0,-1]);
   for(const e of [[1,0],[0,1]] as const)if(connected(room,e[0],e[1])){
    const [dx,dy]=e;
    if(dx)group.append(poly([proj(r,-11),proj(r,11),proj(r,11,3),proj(r,-11,3)],trim,light));
    if(dy)group.append(poly([proj(-11,r),proj(11,r),proj(11,r,3),proj(-11,r,3)],trim,light));
   }
   // Decorative modules have no correspondence to game objects or access.
   if((room.row*7+room.column)%3!==0){
    const base=plate(-32,-32,-14,-21),lid=plate(-32,-32,-14,-21,7);
    group.append(poly([base[3]!,base[2]!,lid[2]!,lid[3]!],shadow,trim),poly(lid,metal,trim));
    for(let i=0;i<3;i++){
     const [a,b]=proj(-29+i*5,-27,7.2);
     group.append(svg('ellipse',{cx:a,cy:b,rx:1.75,ry:1,fill:i===1?heat:light,opacity:.8}));
    }
   }
   // Public generic cache: no visual distinction that would reveal its contents.
   if(room.hint){
    const box=plate(19,-23,34,-8),lid=plate(19,-23,34,-8,10);
    group.append(poly([box[1]!,box[2]!,lid[2]!,lid[1]!],'#66441e',heat),
     poly([box[3]!,box[2]!,lid[2]!,lid[3]!],'#846235',heat),poly(lid,'#b48449',heat));
   }
   function unit(px:number,py:number,hostile:boolean){
    const ring=hostile?'#fa6d68':'#ffc775',suit=hostile?'#683b48':'#a7c3ca';
    const [x,y]=proj(px,py);
    group.append(svg('ellipse',{cx:x,cy:y,rx:7,ry:4,fill:ring,opacity:.24,stroke:ring,'stroke-width':1}),
      svg('path',{d:`M${x-4} ${y-1}l2 -7 4 0 2 7m-6 -7v-4h5v4`,fill:suit,stroke:'#10171d','stroke-width':1.2}),
      svg(hostile?'rect':'circle',hostile?{x:x-3,y:y-17,width:6,height:6,rx:1,fill:ring}:{cx:x,cy:y-14,r:3.2,fill:suit,stroke:light}));
   }
   members.slice(0,4).forEach((_,i)=>unit(-20+12*i,12,false));
   for(let i=0;i<Math.min(5,enemies);i++)unit(-25+12*i,-14,true);
  }
  group.append(svg('text',{x:sx,y:sy+47,'text-anchor':'middle',fill:known?'#eef4f3':'#91a3ae','font-size':12,
   'paint-order':'stroke',stroke:'#04090d','stroke-width':3},label));
  map.append(group);
 }
 for(const room of cells){
  const members=room.visibility==='known'?(room.occupants??[]):[];
  const name='Stanza '+((room.row-1)*6+room.column);
  descriptions.append(node('li',undefined,room.visibility==='unexplored'?name+' · inesplorata':
   [name,members.length?'Equipaggio: '+members.join(', '):'',room.enemies?.length?'Nemici: '+room.enemies.length:'',room.hint??''].filter(Boolean).join(' · ')));
 }
 render();const scene=wrap('div','f5-iso-scene',map);
 scene.style.cssText='height:clamp(245px,60dvh,740px);background:radial-gradient(ellipse at 50% 40%,#13222b,#020406 70%);overflow:hidden;border:1px solid #293d47;border-radius:10px';
 scene.setAttribute('role','region');scene.setAttribute('aria-label','Planimetria conosciuta');
 const tools=node('details','f5-muted');
 tools.open=!!camera.toolsOpen;details.open=!!camera.detailsOpen;
 tools.addEventListener('toggle',()=>{camera.toolsOpen=tools.open;},{signal});
 details.addEventListener('toggle',()=>{camera.detailsOpen=details.open;},{signal});
 tools.append(node('summary',undefined,'Comandi mappa'),wrap('div','f5-row',button('Ingrandisci',()=>zoom(1.25)),
  button('Riduci',()=>zoom(.8)),button('Centra squadra',()=>focus(true)),button('Vista completa',()=>focus(false))));
 details.append(node('summary',undefined,'Elenco delle stanze e delle squadre'),descriptions);
 return panel(title,scene,node('p','f5-muted','Oro: equipaggio · Rosso: nemici · Cassa: risorse · ?: inesplorata'),details,tools);
}
