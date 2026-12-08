import { frozen, sample, validId } from '../f1/model.js';
import type { ID, RandomPort, Ship, Specialty } from '../f1/model.js';
import { categories, createMarket } from '../f2/ship.js';
import type { Item, Market } from '../f2/ship.js';

export const dungeonThemes=['base','caves','ruins','lab','wreck'] as const;
export type Resource=Exclude<keyof Ship,'hull'>;
export type Deposit=Readonly<{id:ID;resource:Resource;easy:boolean;gate?:ID}>;
export type Foe=Readonly<{id:ID;strength:'weak'|'normal'}>;
export type Path=Readonly<{id:ID;a:ID;b:ID;gate?:ID;hidden?:boolean}>;
export type RoomEvent=
  | Readonly<{id:ID;type:'door'|'teleport'|'signal'|'trap'; specialty:Specialty;path:ID}>
  | Readonly<{id:ID;type:'machine'|'contaminated';specialty:Specialty}>
  | Readonly<{id:ID;type:'terminal'|'prisoner';specialty:Specialty}>
  | Readonly<{id:ID;type:'locker';item:Item}>
  | Readonly<{id:ID;type:'merchant';market:Market}>;
type RoomKind='entry'|'hostile'|'resource'|'event'|'empty';
export type Room=Readonly<{id:ID;column:number;row:number;kind:RoomKind;foes:readonly Foe[];
  deposits:readonly Deposit[];event?:RoomEvent}>;
export type Dungeon=Readonly<{id:ID;turn:number;special:boolean;favorable:boolean;connected:boolean;
  theme:typeof dungeonThemes[number];entry:ID;rooms:readonly Room[];paths:readonly Path[]}>;
export type DungeonPolicy<S>=Readonly<{
  size?:(special:boolean,state:S)=>Readonly<{state:S;value:number}>;
  /** Placement after topology and reservations: callbacks receive only compatible event types and their relative weights. */
  event?:(choices:readonly RoomEvent['type'][],weights:readonly number[],state:S)=>Readonly<{state:S;value:RoomEvent['type']|null}>;
}>;
const eventWeights={door:15,machine:10,teleport:5,terminal:15,signal:10,contaminated:10,trap:10,prisoner:10,locker:10,merchant:5};

export function neighbors(d:Dungeon,id:ID,isOpen:(p:Path)=>boolean):ID[] {
  return d.paths.flatMap(p=>!isOpen(p)?[]:p.a===id?[p.b]:p.b===id?[p.a]:[]);
}
export function reachable(d:Dungeon,from:ID,isOpen:(p:Path)=>boolean,isSafe:(id:ID)=>boolean) {
  const depth=new Map<ID,number>();
  if(!isSafe(from))return depth;
  const queue=[from];
  depth.set(from,0);
  for(const id of queue)for(const n of neighbors(d,id,isOpen))if(!depth.has(n)&&isSafe(n)){
    depth.set(n,(depth.get(id)??0)+1);queue.push(n);
  }
  return depth;
}

/** Rules 42–46, 142–145, 183, 187; paths and reserved deposits take priority over indicative weights. */
export function createDungeon<S>(id:ID,turn:number,port:RandomPort<S>,initial:S,policy:DungeonPolicy<S>={}) {
  if(!validId(id)||id.length>36||!Number.isSafeInteger(turn)||turn<1)throw Error('dungeon-id');
  let state=initial;
  const roll=(lo:number,hi:number)=>{const r=sample(port,state,lo,hi);state=r.state;return r.value;};
  const special=roll(1,100)>80,favorable=roll(1,100)<=80;
  const connected=roll(1,100)>(special?25:10);
  const theme=dungeonThemes[roll(0,4)]!;
  const lo=special?20:10,hi=special?30:20;
  const dimension=policy.size?.(special,state);
  const n=dimension?.value??roll(lo,hi);
  if(dimension)state=dimension.state;
  if(!Number.isSafeInteger(n)||n<lo||n>hi)throw Error('dungeon-size-policy');
  const roomId=(i:number)=>id+'_r'+i, pathId=(i:number)=>id+'_p'+i;
  type Mutable={id:ID;column:number;row:number;kind:RoomKind;foes:Foe[];deposits:Deposit[];event?:RoomEvent};
  const rooms:Mutable[]=Array.from({length:n},(_,i)=>({
    id:roomId(i),column:i%6,row:Math.floor(i/6),
    kind:i===0?'entry':'empty',foes:[],deposits:[]
  }));
  const paths:Path[]=[];
  // Fixed initial depth supports the guaranteed early deposit and enough deep ones.
  // Beyond the spine, randomized branching plus cycles/optional gated edges.
  for(let i=1;i<n;i++)paths.push({id:pathId(paths.length),a:roomId(i<=7?i-1:roll(2,i-1)),b:roomId(i)});
  const dungeon:Dungeon={id,turn,special,favorable,connected,theme,entry:roomId(0),rooms,paths};
  const has=(a:ID,b:ID)=>paths.some(p=>p.a===a&&p.b===b||p.a===b&&p.b===a);
  for(let i=6;i<n;i++){
    const a=roomId(i),b=roomId(4+roll(0,i-4));
    if(a!==b&&!has(a,b)&&roll(0,1)===1)paths.push({id:pathId(paths.length),a,b});
  }
  // Always at least one cycle; appended deep shortcut cannot reduce guaranteed depths below four.
  if(paths.length===n-1)paths.push({id:pathId(paths.length),a:roomId(5),b:roomId(7)});
  const distances=reachable(dungeon,dungeon.entry,()=>true,()=>true);
  if(distances.size!==n)throw Error('dungeon-connectivity');
  const deep=rooms.filter(r=>(distances.get(r.id)??0)>3);
  const extras=favorable?roll(special?1:0,special?3:2):roll(special?2:1,special?4:2);
  if(deep.length<extras)throw Error('dungeon-depth');
  const easyRoom=favorable?rooms[2]:undefined;
  if(easyRoom){easyRoom.kind='resource';easyRoom.deposits.push({id:easyRoom.id+'_easy',resource:'fuel',easy:true});}
  for(let i=0;i<extras;i++){
    const [r]=deep.splice(roll(0,deep.length-1),1);
    r!.deposits.push({id:r!.id+'_fuel',resource:'fuel',easy:false});
  }
  let ordinaryDeposits=0;
  // The safe entry is not an eligible room for the profile distribution.
  // Mandatory favorable fuel and its safe route take priority over indicative weights.
  const contentRooms=rooms.slice(1);
  for(const r of contentRooms){
    if(r===rooms[1]&&favorable||r===easyRoom)continue;
    const hit=roll(1,100),hostile=special?50:30,res=special?30:25,evt=special?15:20;
    if(hit<=hostile){
      r.kind='hostile';
      const group=roll(1,100);
      const min=special?(group<=60?3:5):group<=60?1:group<=90?3:5;
      const count=roll(min,min+1);
      for(let i=0;i<count;i++)r.foes.push({id:r.id+'_foe'+i,strength:roll(1,100)<=(special?50:75)?'weak':'normal'});
    }else if(hit<=hostile+res){
      r.kind='resource';ordinaryDeposits++;
      r.deposits.push({id:r.id+'_res',resource:roll(0,1)===0?'materials':'medical',easy:false});
    }else if(hit<=hostile+res+evt)r.kind='event';
  }
  if(ordinaryDeposits===0)rooms[1]!.deposits.push({id:rooms[1]!.id+'_res',resource:roll(0,1)===0?'materials':'medical',easy:false});

  for(const [i,r] of rooms.entries())if(r.kind==='event'){
    const other=rooms.find((q,j)=>j>=4&&q!==r&&j!==i&&!has(q.id,r.id));
    const choices:RoomEvent['type'][]=['machine','terminal','contaminated','prisoner','locker','merchant'];
    if(other&&i>=4)choices.unshift('door','teleport','signal','trap'); // Geometry-safe optional routes only.
    const weights=choices.map(q=>eventWeights[q]);
    let selected:RoomEvent['type']|null=null;
    if(policy.event){const chosen=policy.event(choices,weights,state);state=chosen.state;selected=chosen.value;}
    else {
      // DU-A02: retain relative weights within the compatible subset, in one draw.
      let hit=roll(1,weights.reduce((total,w)=>total+w,0));
      for(const [i,q] of choices.entries()){hit-=weights[i]!;if(hit<=0){selected=q;break;}}
    }
    if(selected===null)continue;
    if(!choices.includes(selected))throw Error('incompatible-dungeon-event');
    const eid=r.id+'_ev';
    if(selected==='door'||selected==='teleport'||selected==='signal'||selected==='trap'){
      const path=pathId(paths.length);
      paths.push({id:path,a:r.id,b:other!.id,...(selected==='signal'?{hidden:true}:{gate:eid})});
      r.event={id:eid,type:selected,specialty:selected==='signal'?'communications':selected==='trap'?'security':'engineer',path};
    }else if(selected==='machine'||selected==='contaminated'){
      r.event={id:eid,type:selected,specialty:selected==='machine'?'engineer':'medic'};
      const resource=selected==='machine'?'materials':'medical';
      const existing=r.deposits.findIndex(d=>d.resource===resource&&!d.easy&&!d.gate);
      if(existing<0)r.deposits.push({id:r.id+'_locked',resource,easy:false,gate:eid});
      else r.deposits[existing]={...r.deposits[existing]!,gate:eid};
    }else if(selected==='terminal'||selected==='prisoner'){
      r.event={id:eid,type:selected,specialty:selected==='terminal'?'communications':'firstOfficer'};
    }else if(selected==='locker') {
      const q=roll(1,100);
      r.event={id:eid,type:selected,item:{id:r.id+'_locker',slot:categories[roll(0,2)]!,
        rarity:q<=(special?40:70)?'common':q<=(special?80:95)?'rare':'veryRare'}};
    }else{
      const m=createMarket(r.id+'_merc',turn,port,state);state=m.state;
      r.event={id:eid,type:'merchant',market:m.market};
    }
  }
  const physical=(p:Path)=>!p.gate&&!p.hidden;
  const safe=reachable(dungeon,dungeon.entry,physical,rid=>rooms.find(r=>r.id===rid)?.foes.length===0);
  if(favorable&&(!easyRoom||!safe.has(easyRoom.id)||(safe.get(easyRoom.id)??4)>3))throw Error('dungeon-safe-fuel');
  if(!favorable&&rooms.some(r=>(safe.get(r.id)??4)<=3&&r.deposits.some(x=>x.resource==='fuel')))throw Error('dungeon-risk-profile');
  return {dungeon:frozen(dungeon),state};
}
