import type {Elements} from './elements.js';
import type {DungeonAction,DungeonUnit,PublicPath,PublicRoom} from './models.js';

type Point=readonly [number,number];
export type DungeonCamera={x?:number;y?:number;zoom:number;toolsOpen?:boolean;detailsOpen?:boolean;selectedSlot?:string};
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
// Only an occupant's displayed profession chooses a uniform. No gameplay data.
const crewStyles = {
 commander: ['#c03754','M-10 -5l2 -10 6 -4h5l5 4 2 10 -6 3 -4 -7 -4 7z','M-5 -19v-5l5 -3 5 3v5z','M-4 -14h8m-6 2h4'],
 firstOfficer: ['#3876b0','M-7 -4l1 -11 4 -4h5l4 4 1 11 -3 2 -5 -8 -4 8z','M-6 -19l2 -6h8l2 6z','M-5 -15l5 4 5 -4'],
 engineer: ['#c78131','M-10 -4v-10l5 -4h9l5 4 1 10 -5 1 -5 -7 -3 7z','M-7 -20v-3l3 -4h8l2 4v3z','M4 -15l4 7m-6 -6l2 -2 3 1'],
 communications: ['#4e8f74','M-7 -4l2 -12 3 -3h4l4 4 2 10 -5 3 -3 -8 -4 8z','M-5 -20l1 -5h8l2 5 -2 4h-7z','M5 -12h4v-8m-2 -2l2 2 2 -2'],
 security: ['#70568e','M-12 -4l2 -12 6 -3h8l6 3 2 12 -7 2 -5 -7 -5 7z','M-7 -19v-5l5 -4h4l5 4v5l-7 3z','M5 -15l4 2v5l-4 3 -4 -3v-5z'],
 medic: ['#d7e8df','M-8 -4l1 -11 5 -4h4l5 4 1 11 -4 2 -4 -8 -4 8z','M-6 -20q0 -6 6 -6t6 6l-4 4h-4z','M4 -13h6m-3 -3v6'],
 ensign: ['#6c8a9b','M-6 -4l1 -10 3 -5h4l4 5 1 10 -4 2 -4 -8 -3 8z','M-5 -21q0 -6 5 -6t5 6v3l-5 3 -5 -3z','M-3 -14l3 2 3 -2'],
} as const;
let mapSerial=0;
const themeNames=['Avamposto','Relitto orbitale','Laboratorio','Caverne','Rovine'] as const;
const themePaint:Record<string,number>={base:0,wreck:1,lab:2,caves:3,ruins:4};
export function dungeonIso(ui:Elements,title:string,rooms:readonly PublicRoom[],paths:readonly PublicPath[],theme:string,camera:DungeonCamera,signal:AbortSignal,units?:readonly DungeonUnit[],onAction?:(unit:DungeonUnit,action:DungeonAction)=>void){
 const {node,wrap,panel,button}=ui;
 const cells=rooms.filter(r=>Number.isSafeInteger(r.column)&&r.column>0&&r.column<=32&&Number.isSafeInteger(r.row)&&r.row>0&&r.row<=32);
 if(!cells.length)return panel(title,node('p','f5-muted','Nessuna stanza esplorabile al momento.'));
 const variant=Object.hasOwn(themePaint,theme)?themePaint[theme]!:1;
 const [metal,shadow,trim,light,heat]=palettes[variant]!;
 const ident='utr-iso-'+(++mapSerial);
 const paint=(id:string)=>'url(#'+ident+'-'+id+')';
 const svg=<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>={},label?:string)=>{
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;return e;
 };
 function poly(shape:readonly Point[],fill:string,stroke:string=trim,wide=1){return svg('polygon',{points:points(shape),fill,stroke,'stroke-width':wide,'stroke-linejoin':'round'});}
 const pitch=148, radius=65;
 const cellOrigin=(r:PublicRoom)=>[(r.column-1)*pitch,(r.row-1)*pitch] as const;
 const projected=cells.map(r=>iso(...cellOrigin(r)));
 const cx=projected.map(p=>p[0]),cy=projected.map(p=>p[1]);
 const left=Math.min(...cx)-122,right=Math.max(...cx)+122,top=Math.min(...cy)-106,bottom=Math.max(...cy)+101;
 const bw=right-left,bh=bottom-top;
 const centerX=(left+right)/2,centerY=(top+bottom)/2;
 const canPlay=!!(units&&onAction);
 const map=svg('svg',{role:canPlay?'group':'img','aria-label':'Mappa di stanze e corridoi noti',tabindex:0});
 map.style.cssText='display:block;width:100%;height:100%;min-height:0;touch-action:none;cursor:grab';
 const defs=svg('defs');
 function shade(id:string,stops:readonly string[],radial=false){
  const g=svg(radial?'radialGradient':'linearGradient',{id:ident+'-'+id,...(radial?{}:{x1:0,x2:0,y1:0,y2:1})});
  stops.forEach((value,i)=>g.append(svg('stop',{offset:i/(stops.length-1),'stop-color':value})));
  defs.append(g);
 }
 shade('deck',[metal,trim,metal]);shade('wall',[trim,shadow,'#090d12']);
 shade('front',['#34414a','#091017']);shade('glass',['#142b36','#183e53','#90c4c6','#1c323e']);
 shade('steel',['#12191c',trim,metal,'#080e10']);shade('spot',[heat,shadow,'#020609'],true);
 const hatch=svg('pattern',{id:ident+'-hatch',width:5,height:4,patternUnits:'userSpaceOnUse',patternTransform:'rotate(29)'});
 hatch.append(svg('path',{d:'M0 1h5 M1 3h2',stroke:trim,'stroke-width':.62,opacity:.6}));defs.append(hatch);
 map.append(defs);
 let scaleX=bw,scaleY=bh;
 const fit=()=>{const {width,height}=map.getBoundingClientRect();const aspect=width>0&&height>0?width/height:bw/bh;
  scaleX=Math.max(bw,bh*aspect);scaleY=Math.max(bh,bw/aspect);};
 const render=()=>{
  const width=scaleX/camera.zoom,height=scaleY/camera.zoom;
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
 const pointers=new Map<number,Point>();
 let drag:{id:number;x:number;y:number;moved:boolean}|undefined, pinch:number|undefined, gesture=false, suppressUntil=0;
 const capture=(id:number)=>{try{map.setPointerCapture(id);}catch{/* Already lifted. */}};
 map.addEventListener('pointerdown',e=>{
  if(e.button!==0&&e.pointerType==='mouse')return;
  if(!pointers.size){gesture=false;suppressUntil=0;drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};}
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pointers.size===2){
   const [a,b]=[...pointers.values()];pinch=Math.hypot(a![0]-b![0],a![1]-b![1]);drag=undefined;gesture=true;
   for(const id of pointers.keys())capture(id);
  }
 },{signal});
 map.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pinch!==undefined&&pointers.size===2){
   const [a,b]=[...pointers.values()];const next=Math.hypot(a![0]-b![0],a![1]-b![1]);
   if(next>0&&pinch>0)zoom(next/pinch);
   pinch=next;
   return;
  }
  if(drag?.id!==e.pointerId)return;
  if(!drag.moved){
   if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7)return;
   drag.moved=gesture=true;capture(e.pointerId);
  }
  const rect=map.getBoundingClientRect();
  if(rect.width&&rect.height){
   const scale=Math.max(scaleX/rect.width,scaleY/rect.height)/camera.zoom;
   move((drag.x-e.clientX)*scale,(drag.y-e.clientY)*scale);
  }
  drag.x=e.clientX;drag.y=e.clientY;
 },{signal});
 const endPointer=(e:PointerEvent)=>{
  if(!pointers.delete(e.pointerId))return;
  if(gesture)suppressUntil=performance.now()+360;
  if(drag?.id===e.pointerId)drag=undefined;
  pinch=undefined;
 };
 for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)map.addEventListener(type,endPointer,{signal});
 map.addEventListener('pointerleave',e=>{if(!map.hasPointerCapture(e.pointerId))endPointer(e);},{signal});
 map.addEventListener('keydown',e=>{
  const delta:Record<string,Point>={ArrowLeft:[-32,0],ArrowRight:[32,0],ArrowUp:[0,-32],ArrowDown:[0,32]};
  if(delta[e.key]){e.preventDefault();move(...delta[e.key]!);}
  else if(['+','=','-'].includes(e.key)){e.preventDefault();zoom(e.key==='-'?.8:1.25);}
 },{signal});
 function bindMapControl(el:SVGElement,invoke:()=>void){
  el.addEventListener('click',e=>{e.stopPropagation();if(e.detail===0||performance.now()>=suppressUntil)invoke();},{signal});
  el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();invoke();}},{signal});
 }
 const index=new Map(cells.filter(r=>r.id!==undefined).map(r=>[r.id,r]));
 const routes=new Set<string>();const adjacent=new Map<PublicRoom,Point[]>();
 const connected=(r:PublicRoom,dx:number,dy:number)=>adjacent.get(r)?.some(p=>p[0]===dx&&p[1]===dy);
 for(const p of paths){
  const a=index.get(p.a),b=index.get(p.b);if(!a||!b||a===b||a.visibility==='unexplored'&&b.visibility==='unexplored')continue;
  const key=[p.a,p.b].sort().join('\u0000');if(routes.has(key))continue;routes.add(key);
  const [ax,ay]=cellOrigin(a),[bx,by]=cellOrigin(b);
  const dx=bx-ax,dy=by-ay;const d=Math.hypot(dx,dy);if(!d)continue;
  const ux=dx/d,uy=dy/d;const wx=-uy*15,wy=ux*15;
  adjacent.set(a,[...adjacent.get(a)??[],[Math.sign(dx),Math.sign(dy)]]);
  adjacent.set(b,[...adjacent.get(b)??[],[-Math.sign(dx),-Math.sign(dy)]]);
  // One physical corridor per explicitly projected route, no geometric inference.
  const corridor=[iso(ax+wx,ay+wy),iso(bx+wx,by+wy),iso(bx-wx,by-wy),iso(ax-wx,ay-wy)];
  map.append(poly(corridor,paint('front'),trim,5),poly(corridor,paint('hatch'),metal,1));
  for(const side of [-1,1]){
   const [a,b]=iso(ax+wx*side*.64,ay+wy*side*.64,1),[c,d]=iso(bx+wx*side*.64,by+wy*side*.64,1);
   map.append(svg('path',{d:`M${a} ${b}L${c} ${d}`,stroke:trim,'stroke-width':2,opacity:.9}));
  }
  const [x1,y1]=iso(ax,ay,.5),[x2,y2]=iso(bx,by,.5);
  map.append(svg('line',{x1,y1,x2,y2,stroke:light,'stroke-width':2.5,opacity:.88}));
 }
 const details=node('details','f5-muted'),descriptions=node('ul','f5-dungeon-summary');
 const labels=svg('g',{'pointer-events':'none','aria-hidden':'true'});
 const unitControls=new Map<string,SVGElement>(),roomControls=new Map<string,SVGPolygonElement>();
 const unitLayer=svg('g'),roomLayer=svg('g');
 const available=(units??[]).filter(u=>index.get(u.room)?.visibility==='known');
 if(!available.some(u=>u.slot===camera.selectedSlot))camera.selectedSlot=undefined;
 const selectedUnit=()=>available.find(u=>u.slot===camera.selectedSlot);
 const roomChoice=(unit:DungeonUnit|undefined,room:string)=>unit?.actions.find(a=>a.room===room&&(a.id.startsWith('move:')||a.id.startsWith('flee:')));
 const choose=(slot?:string)=>{camera.selectedSlot=slot;paintControls();};

 for(const room of [...cells].sort((a,b)=>a.row+a.column-b.row-b.column||a.row-b.row)){
  const [x,y]=cellOrigin(room);const [sx,sy]=iso(x,y);const r=radius;
  const proj=(a:number,b:number,z=0)=>iso(x+a,y+b,z);
  const plate=(x1:number,y1:number,x2:number,y2:number,z=0)=>[proj(x1,y1,z),proj(x2,y1,z),proj(x2,y2,z),proj(x1,y2,z)];
  const group=svg('g',{'data-room-visibility':room.visibility});const label='Stanza '+((room.row-1)*6+room.column),known=room.visibility==='known';
  const members=known?(room.occupants??[]):[],enemies=known?(room.enemies?.length??0):0;
  const mechanism=known?room.mechanism:undefined;
  const mechanismLabels={door:'Porta elettronica chiusa',teleport:'Teletrasporto inattivo',trap:'Passaggio con trappola'};
  const description=known?[mechanism?mechanismLabels[mechanism]:'',members.length?'Equipaggio: '+members.join(', '):'',enemies?'Nemici: '+enemies:'',room.hint??''].filter(Boolean).join(' · '):'inesplorata';
  group.append(svg('title',{},[label,description].filter(Boolean).join(' · ')));
  if(!known){
   const fog=poly(plate(-r,-r,r,r),'#080d12','#73828d');fog.setAttribute('stroke-dasharray','4 5');group.append(fog,
    svg('text',{x:sx,y:sy-2,'text-anchor':'middle',fill:'#91a3ae','font-size':20},'?'));
  }else{
   // The deck, theme fixtures, light and characters are separate painting layers.
   const corner=variant===3?15:variant===4?8:4;
   const footprint=[proj(-r+corner,-r),proj(r-corner,-r),proj(r,-r+corner),proj(r,r-corner),
    proj(r-corner,r),proj(-r+corner,r),proj(-r,r-corner),proj(-r,-r+corner)];
   group.append(poly([proj(-r,r),proj(r,r),proj(r,r,-12),proj(-r,r,-12)],paint('front'),shadow,2),
    poly([proj(r,-r),proj(r,r),proj(r,r,-12),proj(r,-r,-12)],shadow,trim,.9),
    poly(footprint,paint('deck'),trim,2),poly(footprint,paint('hatch'),shadow,.6));
   const stroke=(coords:readonly Point[],colour:string,width:number,opacity=1)=>{
    group.append(svg('polyline',{points:points(coords),fill:'none',stroke:colour,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round',opacity}));
   };
   function box(a:number,b:number,w:number,d:number,h:number,fill:string){
    const floor=plate(a,b,a+w,b+d),lid=plate(a,b,a+w,b+d,h);
    group.append(poly([floor[1]!,floor[2]!,lid[2]!,lid[1]!],shadow,trim,.9),
     poly([floor[3]!,floor[2]!,lid[2]!,lid[3]!],paint('wall'),trim,.9),poly(lid,fill,trim,1));
   }
   for(let i=0;i<6;i++)for(let j=0;j<6;j++){
    const a=-57+i*19,b=-57+j*19,offset=(variant===4&&j%2)?4:0;
    const seam=plate(a+offset,b,a+18,b+18,.3);
    const tile=poly(seam,(i*17+j*7+room.row)%5===0?shadow:'none',shadow,.75);tile.setAttribute('opacity','.61');group.append(tile);
    if((i+j)%2===0){const [u,v]=proj(a+2+offset,b+2,.5);group.append(svg('circle',{cx:u,cy:v,r:.95,fill:trim,opacity:.86}));}
   }
   function wall(a:Point,b:Point,edge:Point){
    const gap=connected(room,...edge);
    const at=(t:number,z=0)=>proj(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,z);
    for(const [lo,hi] of gap?[[0,.37],[.63,1]]:[[0,1]]){
     const u=lo!,v=hi!, mid=(u+v)/2;
     group.append(poly([at(u),at(v),at(v,31),at(u,31)],paint('wall'),trim,1.8),
      poly([at(u,30),at(v,30),at(v,34),at(u,34)],paint('steel'),trim,.9));
     for(let q=u+.045;q<v-.012;q+=variant===4?.09:.125){
      stroke([at(q,2),at(q,28)],'#10191c',2.4,.85);
      stroke([at(q+.015,3),at(q+.015,30)],trim,.65,.74);
     }
     if(variant===1||variant===2){stroke([at(u,10),at(v,10)],shadow,5);stroke([at(u,11),at(v,11)],trim,1.2);}
     const [lx,ly]=at(mid,22);
     group.append(svg('ellipse',{cx:lx,cy:ly+7,rx:23,ry:14,fill:paint('spot'),opacity:.43}));
     stroke([at(mid-.038,23),at(mid+.038,23)],heat,3);
     stroke([at(mid-.025,24),at(mid+.025,24)],'#fff0d3',1.25);
    }
    if(gap){
     stroke([at(.31),at(.31,29),at(.69,29),at(.69)],'#090e12',10);
     stroke([at(.34),at(.34,24),at(.66,24),at(.66)],trim,6);
     stroke([at(.36,7),at(.36,24),at(.46,24)],light,1.8);
     stroke([at(.64,7),at(.64,24),at(.54,24)],light,1.8);
    }
   }
   wall([-r,r],[-r,-r],[-1,0]);wall([-r,-r],[r,-r],[0,-1]);
   for(const [dx,dy] of [[1,0],[0,1]] as const) {
    const at=(t:number,z=0)=>dx?proj(r,t,z):proj(t,r,z);
    const gap=connected(room,dx,dy);
    for(const [a,b] of gap?[[-r,-20],[20,r]]:[[-r,r]]){
     group.append(poly([at(a!),at(b!),at(b!,8),at(a!,8)],paint('front'),trim,.85));
     stroke([at(a!,8),at(b!,8)],trim,1.6);
    }
    if(gap)stroke([at(-19,3),at(19,3)],light,2.4);
   }
   // Fixtures are ambient, not clickable objects: only public room facts add markers.
   const props=room.row*7+room.column;
   if(variant===0){
    box(-50,-53,43,19,14,paint('steel'));
    box(-47,-52,36,9,23,paint('glass'));
    for(let i=0;i<4;i++)stroke([proj(-43+i*8,-48,24),proj(-39+i*8,-48,24)],i%2?light:heat,2.2);
    box(30,26,17,28,8,paint('deck'));
   }else if(variant===1){
    const pipe=[proj(-53,-13,15),proj(-53,-38,15),proj(-43,-47,15),proj(11,-47,15),proj(22,-45,15)];
    stroke(pipe,'#090a0b',15);stroke(pipe,paint('steel'),11);stroke(pipe,'#a0866b',1.9,.9);
    for(let q=0;q<5;q++)stroke([proj(-36+q*10,-54,16),proj(-36+q*10,-41,16)],trim,4.4);
    box(-51,-52,19,31,9,paint('deck'));
   }else if(variant===2){
    for(let i=0;i<2;i++){
     box(-54+i*27,-53,19,21,6,paint('steel'));
     const [a,b]=proj(-45+i*27,-42,15);
     group.append(svg('rect',{x:a-6,y:b-11,width:12,height:20,rx:5,fill:paint('glass'),stroke:light,'stroke-width':1.2}),
      svg('ellipse',{cx:a,cy:b-10,rx:6,ry:3,fill:light,opacity:.58}));
    }
   }else if(variant===3){
    for(let i=0;i<4;i++){
     const a=-52+i*12,b=-46+(i%2)*8,h=12+(props+i*31)%12;
     group.append(poly([proj(a-7,b),proj(a+4,b+4),proj(a+2,b-2,h)],metal,shadow),
      poly([proj(a+4,b+4),proj(a+8,b-6),proj(a+2,b-2,h)],trim,shadow));
    }
    stroke([proj(-51,33),proj(-35,25),proj(-26,38),proj(-6,35)],shadow,3.8,.85);
   }else{
    for(const [a,b,h] of [[-48,-48,28],[-19,-48,23],[41,41,9]]) {
     box(a!,b!,12,12,4,trim);box(a!+2,b!+2,8,8,h!,paint('wall'));
    }
    stroke([proj(-38,-26),proj(-12,-26),proj(-12,-14),proj(-3,-14)],light,1,.65);
   }
   if(props%2===0){
    const [gx,gy]=proj(31,-39,1);
    group.append(svg('ellipse',{cx:gx,cy:gy,rx:22,ry:12,fill:paint('spot'),opacity:.35}));
   }
   // Public generic cache: no visual distinction that would reveal its contents.
   if(room.hint){
    const box=plate(19,-23,34,-8),lid=plate(19,-23,34,-8,10);
    group.append(poly([box[1]!,box[2]!,lid[2]!,lid[1]!],'#66441e',heat),
     poly([box[3]!,box[2]!,lid[2]!,lid[3]!],'#846235',heat),poly(lid,'#b48449',heat));
   }
   function unit(px:number,py:number,hostile:boolean,n:number,control?:DungeonUnit, profession?:keyof typeof crewStyles){

    const role=profession&&Object.hasOwn(crewStyles,profession)?profession:'ensign';
    const [uniform,body,helmet,device]=crewStyles[role];
    const ring=hostile?'#fa6d68':'#ffc775',suit=hostile?'#74303b':uniform;
    const [x,y]=proj(px,py);
    const u=svg('g',{transform:`translate(${x} ${y})`,'data-unit':hostile?'enemy':'crew',...(!hostile?{'data-profession':role}:{})});
    u.append(svg('ellipse',{cx:0,cy:0,rx:9,ry:4.7,fill:'#050808',stroke:ring,'stroke-width':1.4}),
      svg('path',{d:hostile?'M-8 -4l4 -6 -2 -5 6 -3 6 3 -2 5 4 6 -3 3 -4 -6 -2 0 -4 6z':body,fill:suit,stroke:'#070b0e','stroke-width':1.4}),
      svg('path',{d:hostile?'M-5 -15l-1 -8 6 2 6 -2 -1 8 -5 3z':helmet,fill:paint('steel'),stroke:suit,'stroke-width':1}),
      svg('path',{d:'M-3 -19h6',stroke:ring,'stroke-width':2.2,'stroke-linecap':'round'}));
    if(!hostile)u.append(svg('path',{d:device,stroke:role==='medic'?'#941c36':'#fff4dd',fill:'none','stroke-width':1.45,'stroke-linecap':'round','stroke-linejoin':'round','data-profession-detail':role}),svg('circle',{cx:5,cy:-12,r:2.1,fill:['#85dfe4','#c1adff','#a6f39c','#ffe59e'][n%4]!}));
    if(control&&canPlay){
     u.setAttribute('role','button');u.setAttribute('tabindex','0');u.setAttribute('aria-label','Seleziona '+control.name);
     const target=svg('rect',{x:-10,y:-27,width:20,height:34,rx:4,fill:'transparent','data-unit-hit':1});
     u.append(target);
     unitControls.set(control.slot,u);
     bindMapControl(u,()=>choose(control.slot));
     unitLayer.append(u);
    }else group.append(u);
   }
   const remaining=available.filter(u=>u.room===room.id);
   members.slice(0,4).forEach((name,i)=>{
    const colour=Array.from(name).reduce((a,c)=>a+c.charCodeAt(0),0);
    const match=remaining.findIndex(u=>u.name===name),control=match<0?undefined:remaining.splice(match,1)[0];
    unit(-29+18*i,18,false,colour,control,room.visibility==='known'?room.occupantRoles?.[i]:undefined);
   });
   for(let i=0;i<Math.min(6,enemies);i++)unit(-39+15*i,-7,true,i);

  }
  if(room.id&&canPlay){
   const id=room.id,hit=poly(plate(-r,-r,r,r),'transparent','transparent',3);
   hit.setAttribute('data-post19-room',id);hit.setAttribute('data-room-label',label.toLocaleLowerCase('it-IT'));
   hit.setAttribute('vector-effect','non-scaling-stroke');
   bindMapControl(hit,()=>{const member=selectedUnit(),action=roomChoice(member,id);if(member&&action)onAction?.(member,action);});
   roomControls.set(id,hit);roomLayer.append(hit);
  }
  const lx=sx,ly=sy+78;
  labels.append(svg('rect',{x:lx-37,y:ly-10,width:74,height:15,rx:3,fill:'#050a0e',opacity:.93}),
   svg('text',{x:lx,y:ly+1,'text-anchor':'middle',fill:known?'#fff5df':'#a7bac5','font-size':12},label));
  if(mechanism){
   const marker=svg('g',{'data-dungeon-mechanism':mechanism,transform:`translate(${sx} ${sy-33})`});
   marker.append(svg('title',{},mechanismLabels[mechanism]),svg('rect',{x:-10,y:-8,width:20,height:17,rx:4,fill:'#291c0b',stroke:'#ffca7b','stroke-width':1.5}),
    svg('path',{d:mechanism==='door'?'M-4 0v-3a4 4 0 0 1 8 0v3M-5 0h10v5h-10z':mechanism==='teleport'?'M-6 4l4-8 3 8 4-8':'M0-5l6 10h-12zM0-2v3',fill:'none',stroke:'#ffe4b9','stroke-width':1.4}));
   group.append(marker);
  }
  map.append(group);
 }
 map.append(roomLayer,unitLayer,labels);
 for(const room of cells){
  const members=room.visibility==='known'?(room.occupants??[]):[];
  const name='Stanza '+((room.row-1)*6+room.column);
  descriptions.append(node('li',undefined,room.visibility==='unexplored'?name+' · inesplorata':
   [name,members.length?'Equipaggio: '+members.join(', '):'',room.enemies?.length?'Nemici: '+room.enemies.length:'',room.hint??''].filter(Boolean).join(' · ')));
 }
 render();const scene=wrap('div','f5-iso-scene',map);
 scene.dataset.theme=themeNames[variant];
 scene.style.cssText='position:relative;height:clamp(260px,68dvh,860px);background:radial-gradient(ellipse at 50% 42%,#162028,#020406 74%);overflow:hidden;border:1px solid #293d47;border-radius:10px';
 const observer=new ResizeObserver(()=>{fit();render();});observer.observe(map);
 signal.addEventListener('abort',()=>observer.disconnect(),{once:true});

 scene.setAttribute('role','region');scene.setAttribute('aria-label','Planimetria conosciuta');
 const tools=node('details','f5-muted');
 tools.open=!!camera.toolsOpen;details.open=!!camera.detailsOpen;
 tools.addEventListener('toggle',()=>{camera.toolsOpen=tools.open;},{signal});
 details.addEventListener('toggle',()=>{camera.detailsOpen=details.open;},{signal});
 tools.append(node('summary',undefined,'Comandi mappa'),wrap('div','f5-row',button('Ingrandisci',()=>zoom(1.25)),
  button('Riduci',()=>zoom(.8)),button('Centra squadra',()=>focus(true)),button('Vista completa',()=>focus(false))));
 details.append(node('summary',undefined,'Elenco delle stanze e delle squadre'),descriptions);
 const hud=wrap('div','f5-iso-hud',details,tools);
 const key=node('span','f5-iso-key','Oro: equipaggio · Rosso: nemici · ?: inesplorata');
 hud.append(key);scene.append(hud);
 const heading=node('h2','f5-iso-title',themeNames[variant]);scene.append(heading);
 const controls=wrap('div','f5-dungeon-controls');
 const members=wrap('div','f5-row f5-dungeon-members');
 members.setAttribute('role','group');members.setAttribute('aria-label','Personaggi sulla mappa');
 const info=node('p','f5-muted');info.setAttribute('aria-live','polite');
 const actions=wrap('div','f5-row f5-dungeon-actions');
 actions.setAttribute('role','group');actions.setAttribute('aria-label','Azioni disponibili del personaggio');
 controls.append(members,info,actions);
 const memberButtons=new Map<string,HTMLButtonElement>();
 for(const member of available){
  const b=button(member.name,()=>choose(member.slot),false);
  b.setAttribute('aria-label','Scegli '+member.name+' dall’equipaggio');
  memberButtons.set(member.slot,b);members.append(b);
 }
 function paintControls(){
  const member=selectedUnit();
  for(const [id,piece] of unitControls)piece.setAttribute('aria-pressed',String(member?.slot===id));
  for(const [id,b] of memberButtons)b.setAttribute('aria-pressed',String(member?.slot===id));
  for(const [id,room] of roomControls){
   const choice=roomChoice(member,id),reachable=!!choice;
   const verb=choice?.id.startsWith('flee:')?'Fuggi verso la ':'Spostati in ';
   room.setAttribute('aria-label',verb+(room.getAttribute('data-room-label')??'stanza'));
   room.setAttribute('data-reachable',String(reachable));
   room.setAttribute('pointer-events',reachable?'all':'none');
   if(reachable){room.setAttribute('role','button');room.setAttribute('tabindex','0');room.removeAttribute('aria-hidden');}
   else{room.removeAttribute('role');room.removeAttribute('tabindex');room.setAttribute('aria-hidden','true');}
  }
  info.textContent=member?
   member.name+' · '+(member.actions.some(a=>a.room)?'Tocca una stanza illuminata oppure scegli un’azione.':
    member.actions.length?'Scegli un’azione.':'Nessuna azione pubblica disponibile adesso.'):
   available.length?'Tocca una pedina o scegli un personaggio dall’equipaggio.':'Non ci sono personaggi da muovere al momento.';
  actions.replaceChildren();
  if(!member)return;
  for(const action of member.actions){
   const b=button(action.label,()=>onAction?.(member,action));b.dataset.dungeonCommand='true';
   b.disabled=map.closest<HTMLElement>('#game-dungeon')?.dataset.actionsReady==='false';
   actions.append(b);
  }
  actions.append(button('Annulla selezione',()=>choose()));
 }
 if(canPlay){paintControls();return wrap('section','f5-panel f5-iso-panel',scene,controls);}
 return wrap('section','f5-panel f5-iso-panel',scene);
}
