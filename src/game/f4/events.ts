import {append,frozen,getSlot,validId} from '../f1/model.js';
import {changeBalances} from '../f2/ship.js';
import type {Campaign,ID} from '../f1/model.js';
import type {Item} from '../f2/ship.js';
import {EVENTS,CATEGORY_WEIGHTS} from './events-catalogue.js';
import type {Category,EventId} from './events-catalogue.js';
import {automatic,canSteal,change,crew,deputy,destroy,finish,freePrisoner,grant,hp,hull,itemsOn,leader,lose,
  ok,outcome,pending,reject,reward,roller,slot,theft,timed,zero} from './events-auto.js';
import type {EventResult,Offer,Signal,SpaceContext,SpaceEvents,SpaceWorld} from './events-auto.js';
export {EVENTS,CATEGORY_WEIGHTS};
export type {EventId,SpaceContext,SpaceEvents,SpaceWorld,Signal,EventResult};
export type EventChoice=Readonly<{kind:'consult'|'choose'|'secret'|'appoint';option:string;slot?:ID;item?:ID}>;

const simple:Partial<Record<EventId,'mirror'|'dual'|'curse'>>={S02:'mirror',S06:'dual',S07:'curse'};
const hidden:readonly EventId[]=['D04','D08','S08','S09'];
const council:readonly EventId[]=['D01','D02','D03','D05','D06','D09','D11','D14','S04','S05'];
const ballots:readonly EventId[]=['D07','D10','D12','D13'];
const binary=['accept','decline'];
const itemType=(item:Item)=>({weapon:'un’arma',armor:'un’armatura',accessory:'un accessorio'}[item.slot]);
const humans=(slots:ReturnType<typeof crew>)=>[...new Set(slots.map(s=>s.controller))].sort();
const soleOperator=(c:Campaign,player:ID)=>
  leader(c)?.player===player&&humans(crew(c)).length===1;
function requiresAdvice<S>(w:SpaceWorld<S>,o:Offer,player:ID){
  return council.includes(o.id)&&(o.id==='D14'||!soleOperator(w.campaign,player));
}
export const emptySpaceEvents=():SpaceEvents=>frozen({encounterTurn:0,pending:null,timed:[],log:[],service:null,serviceTurn:0});
export function isSpaceEventAdmissible<S>(w:SpaceWorld<S>,id:EventId,cx:SpaceContext<S>){
  const c=w.campaign, pcs=crew(c), authority=leader(c), command=authority?.player;
  const others=pcs.filter(s=>s.controller!==command), otherCharacters=pcs.filter(s=>s.id!==authority?.slot);
  const h=humans(pcs).length, other=humans(others).length, prize=!!cx.rewardPool?.length,z=c.ship;
  const safe=(v:Partial<Pick<typeof z,'materials'|'medical'|'fuel'>>)=>!!changeBalances(z,v);
  if(c.phase!=='encounter'||c.outcome||w.events.pending||w.events.encounterTurn===c.turn||
    w.events.timed.some(e=>e.id===id)||council.includes(id)&&!command||
    id==='D14'&&!deputy(c,cx))return false;
  switch(id){
    case 'P01':return safe({fuel:5,materials:6,medical:6});
    case 'P02':return safe({fuel:4});
    case 'P03':return z.hull>0&&z.hull<100;
    case 'P04':case 'P05':return pcs.some(s=>s.hp<s.maxHp);
    case 'P06':return prize;
    case 'P07':return safe({materials:5,medical:3});
    case 'P08':return cx.canGrantHint===true;
    case 'P09':return safe({fuel:3,medical:3});
    case 'P10':return safe({materials:3});
    case 'N01':case 'N05':case 'N10':return z.hull>0;
    case 'N02':return z.fuel>1;
    case 'N03':return z.materials>0;
    case 'N04':return z.medical>0;
    case 'N06':case 'N07':return pcs.some(s=>s.hp>1);
    case 'N08':return itemsOn(w,pcs).length>0;
    case 'N09':return z.materials>0||z.medical>0;
    case 'D01':return z.fuel<2||cx.canGrantHint===true&&safe({fuel:4,materials:4,medical:4});
    case 'D02':return itemsOn(w,pcs).length>0&&safe({fuel:6});
    case 'D03':return pcs.length>=2;
    case 'D04':return !!command&&prize&&safe({materials:5});
    case 'D05':return other>=2&&prize;
    case 'D06':return safe({fuel:5});
    case 'D07':return !!command&&other>=2&&prize&&safe({materials:3,medical:3});
    case 'D08':return !!command&&prize&&safe({medical:4})&&others.some(x=>itemsOn(w,others.filter(y=>y.controller!==x.controller)).length);
    case 'D09':return z.medical>=4&&otherCharacters.length>=1;
    case 'D10':return h>=2&&z.fuel>=5&&prize;
    case 'D11':return z.materials>=4;
    case 'D12':return h>=3&&safe({materials:4}); // Social judgment.
    case 'D13': // Physical sacrifice: count affected characters, vote once per human.
      return pcs.length>=3&&safe({fuel:6});
    case 'D14':return safe({fuel:3,medical:4,materials:4});
    case 'D15':return !!command&&itemsOn(w,others).length>0&&safe({materials:3,medical:3});
    case 'S01':return !!command&&pcs.length>0&&!c.localSolo; // No substitute for an immobilized solo character.
    case 'S03':return false; // No approved investigative model proves unique resolution.
    case 'S04':return prize&&(canSteal(c)||otherCharacters.length>0);
    case 'S05':return safe({fuel:6});
    case 'S02':case 'S06':case 'S07':return !cx.activeNavigation?.includes(simple[id]!);
    case 'S08':return !!command&&other>0&&prize&&cx.canGrantPrivateHint===true;
    case 'S09':return !!command&&z.fuel>=3;
    case 'S10':return true;
  }
}
export function drawSpaceEvent<S>(w:SpaceWorld<S>,cx:SpaceContext<S>){
  const possible=EVENTS.filter(x=>isSpaceEventAdmissible(w,x.id,cx));
  const cats=(Object.keys(CATEGORY_WEIGHTS) as Category[]).filter(x=>possible.some(e=>e.category===x));
  if(!cats.length)return {id:null,random:w.random};
  const rng=roller(cx,w.random);
  let n=rng.roll(1,cats.reduce((sum,x)=>sum+CATEGORY_WEIGHTS[x],0));
  const chosen=cats.find(x=>(n-=CATEGORY_WEIGHTS[x])<=0)!;
  return {id:rng.pick(possible.filter(e=>e.category===chosen)).id,random:rng.state()};
}
export function openSpaceEvent<S>(w:SpaceWorld<S>,cx:SpaceContext<S>):EventResult<S>{
  const c=w.campaign;
  if(c.phase!=='encounter'||c.outcome||w.events.pending||w.events.encounterTurn===c.turn)return reject('encounter');
  const draw=drawSpaceEvent(w,cx),id=draw.id, e={...w.events,encounterTurn:c.turn};
  let out:SpaceWorld<S>={...w,random:draw.random,events:e};
  if(!id)return ok(out);
  if(id[0]==='P'||id[0]==='N')return automatic(out,id,cx);
  if(simple[id])return finish(out,id,'Effetto sulla navigazione attivato.',[{kind:'activate',effect:simple[id]!}]);
  if(id==='S10')return finish(timed(out,id,3),id,'Protocollo attivo per i prossimi tre turni.');
  const rng=roller(cx,out.random), pcs=crew(c), authority=leader(c), captain=authority?.player??null;
  const others=pcs.filter(s=>s.controller!==captain), otherCharacters=pcs.filter(s=>s.id!==authority?.slot);
  let options:readonly string[]=binary,candidates:readonly ID[]=[],item:Item|null=null,target:ID|null=null,
    stolen:Offer['stolen']=null,prisoner:ID|null=null;
  const signals:Signal[]=[];
  if(id==='D02'||id==='D15'){
    const q=rng.pick(itemsOn(out,id==='D02'?pcs:others));target=q.slot;item=q.item;
  }
  if(id==='D03'||id==='D05'||id==='D07'){
    const list=id==='D03'?pcs:others,a=rng.pick(list),b=rng.pick(list.filter(s=>id==='D03'?s.id!==a.id:s.controller!==a.controller));
    candidates=[a.id,b.id];options=id==='D03'?candidates:id==='D05'?[...candidates,'decline']:['cooperate','betray'];
  }
  if(['D04','D05','D07','D08','D10','S08'].includes(id))item=reward(out,cx,rng,id);
  if(id==='D01'&&c.ship.fuel<2)options=['decline'];
  if(id==='D04')options=['item','materials'];
  if(id==='D08'){target=rng.pick(others.filter(x=>itemsOn(w,others.filter(y=>y.controller!==x.controller)).length)).id;options=['item','medical'];}
  if(id==='D09'){options=['pay','detain'];candidates=otherCharacters.map(s=>s.id);}
  if(id==='D10'){options=['0','1','2','3'];candidates=humans(pcs);}
  if(id==='D12'||id==='D13'){candidates=humans(pcs);if(id==='D12')options=candidates;}
  if(id==='D14')options=['fuel','supplies'];
  if(id==='D15')options=['order','decline'];
  if(id==='S01'){candidates=pcs.map(x=>x.id);options=candidates;}
  if(id==='S04'){
    options=['chase','retreat'];stolen=zero;
    if(canSteal(c)&&(!otherCharacters.length||rng.roll(1,100)<=70)){const x=theft(out,rng);out=x.world;stolen=x.loot;}
    else {prisoner=rng.pick(otherCharacters).id;out=slot(out,prisoner,s=>({...s,unavailable:true}));}
  }
  if(id==='S08'){target=rng.pick(others).id;options=['share','keep'];
    signals.push({kind:'hint',decoded:true,recipient:getSlot(c,target)!.controller});}
  return ok(pending({...out,random:rng.state()},{id,leader:captain,deputy:deputy(out.campaign,cx),advice:null,options,
    candidates,target,item,round:0,maximum:0,votes:{},actors:{},history:[],stolen,prisoner}),signals);
}
function currentAdviser<S>(w:SpaceWorld<S>,o:Offer){
  return o.deputy&&o.deputy!==leader(w.campaign)?.player&&crew(w.campaign).some(s=>s.controller===o.deputy)
    ?o.deputy:null;
}
function substitutes<S>(w:SpaceWorld<S>,o:Offer,player:ID){
  return council.includes(o.id)&&!currentAdviser(w,o)&&leader(w.campaign)?.player===player
    ?crew(w.campaign).filter(s=>s.controller!==player).map(s=>s.id):[];
}
function actors<S>(w:SpaceWorld<S>,o:Offer):readonly ID[]{
  if(o.id==='D07')return o.candidates.flatMap(id=>getSlot(w.campaign,id)?.controller??[]);
  if(ballots.includes(o.id))return o.candidates;
  if(o.id==='D08'||o.id==='S08'||o.id==='D15'&&o.options.includes('obey')){
    const who=o.target&&getSlot(w.campaign,o.target)?.controller;return who?[who]:[];
  }
  const who=o.id==='D14'?currentAdviser(w,o):leader(w.campaign)?.player;
  return who?[who]:[];
}
function adviceOptions(o:Offer){return o.id==='D05'?o.candidates:o.options;}
function ballotChoice<S>(w:SpaceWorld<S>,o:Offer,player:ID,a:EventChoice):EventResult<S>{
  if(a.kind!=='secret'||Object.hasOwn(o.votes,player)||o.id==='D12'&&a.option===player)return reject('vote');
  const eligible=actors(w,o), votes={...o.votes,[player]:a.option};let associated=o.actors;
  if(o.id==='D10'&&o.round===0||o.id==='D12'){
    const owned=crew(w.campaign).filter(p=>p.controller===player);
    const selected=a.slot?owned.find(p=>p.id===a.slot):owned.length===1?owned[0]:undefined;
    if(!selected)return reject('character-required');
    associated={...associated,[player]:selected.id};
  }
  if(eligible.some(p=>!Object.hasOwn(votes,p)))return ok(pending(w,{...o,votes,actors:associated}));
  const values=Object.values(votes),c=w.campaign,official=(p:ID)=>c.players.find(x=>x.id===p)?.name??p;
  if(o.id==='D07'){
    const betrayed=eligible.filter(x=>votes[x]==='betray');
    const out=betrayed.length===0?change(w,{medical:3,materials:3}):betrayed.length===2?w:
      grant(w,o.item!,o.candidates.find(s=>getSlot(c,s)?.controller===betrayed[0])!);
    return finish(out,o.id,eligible.map(x=>official(x)+': '+(votes[x]==='betray'?'tradisce':'coopera')).join('; '));
  }
  if(o.id==='D10'){
    const max=o.round===0?Math.max(...values.map(Number)):o.maximum+1;
    const best=eligible.filter(x=>o.round===0?max>0&&Number(votes[x])===max:votes[x]==='raise');
    const history=[...o.history,votes], summary=history.map(v=>Object.entries(v).map(([p,a])=>official(p)+': '+(a==='raise'?'rilancia':a==='withdraw'?'si ritira':a+' carburante')).join(', ')).join(' / ');
    if(!best.length||max>=c.ship.fuel)return finish(w,o.id,'Asta annullata. '+summary);
    if(best.length===1)return finish(grant(change(w,{fuel:-max}),o.item!,associated[best[0]!]!),o.id,'Asta assegnata a '+official(best[0]!)+': '+max+' unità di carburante spese. '+summary);
    return ok(pending(w,{...o,candidates:best,options:['withdraw','raise'],votes:{},actors:associated,history,maximum:max,round:o.round+1}));
  }
  if(o.id==='D12'){
    const total=eligible.map(p=>({p,n:values.filter(x=>x===p).length}));
    const maximum=Math.max(...total.map(x=>x.n)), best=total.filter(x=>x.n===maximum);
    const target=best.length===1?getSlot(c,associated[best[0]!.p]!):null;
    const out=target?hp(change(w,{materials:4}),[target],-Math.floor(target.hp/4)):w;
    return finish(out,o.id,(target?'Designato: '+target.label+'. '+outcome(c,out.campaign):'Parità: nessuno è stato designato.')+' Voti: '+total.map(x=>official(x.p)+': '+x.n).join(', '));
  }
  const yes=values.filter(x=>x==='accept').length;
  return finish(yes===values.length?hp(change(w,{fuel:6}),crew(c),-10):w,o.id,
    'Favorevoli: '+yes+'; contrari: '+(values.length-yes)+'.');
}
function pirates<S>(w:SpaceWorld<S>,o:Offer,a:EventChoice,cx:SpaceContext<S>):EventResult<S>{
  const verdict=o.advice&&currentAdviser(w,o)?'Il comandante '+(a.option===o.advice?'segue':'contraddice')+' il suggerimento. ':'';
  if(a.option==='retreat')return finish(o.prisoner?timed(w,'S04',5,o.prisoner):w,'S04',verdict+'Inseguimento abbandonato.');
  if(w.campaign.ship.fuel<1)return reject('fuel');
  const r=roller(cx,w.random),p=r.roll(1,100),x=change(w,{fuel:-1});let out=x;
  if(p<=30||p>85){
    out=change(out,o.stolen!);
    if(o.prisoner)out=freePrisoner(out,o.prisoner,false);
    if(p>85)out=grant(change(out,{fuel:r.roll(3,5),materials:r.roll(1,3),medical:r.roll(1,3)}),reward(out,cx,r,'S04'),null);
    return finish({...out,random:r.state()},o.id,verdict+'Maltolto recuperato. '+outcome(w.campaign,out.campaign));
  }
  let stolen=o.stolen!;
  if(p<=60){const lost=theft(out,r,stolen);out=lost.world;stolen=lost.loot;}
  else out=hull(out,-Math.ceil(out.campaign.ship.hull*r.roll(5,20)/100));
  out={...out,random:r.state()};
  if(!out.campaign.ship.hull)return finish(out,o.id,verdict+'Scafo distrutto.');
  return ok(pending({...out,events:{...out.events,log:[...out.events.log,
    {id:'S04',turn:out.campaign.turn,summary:verdict+
      (p<=60?'Nuovo furto. ':'Scafo danneggiato. ')+outcome(w.campaign,out.campaign)}]}},
    {...o,stolen,advice:null,round:o.round+1}));
}
export function resolveSpaceEvent<S>(w:SpaceWorld<S>,player:ID,a:EventChoice,cx:SpaceContext<S>):EventResult<S>{
  const c=w.campaign,o=w.events.pending;
  if(!o||c.phase!=='encounter'||c.outcome||!validId(player)||!a||!crew(c).some(s=>s.controller===player))return reject('encounter');
  if(a.kind==='appoint'){
    const selected=substitutes(w,o,player).includes(a.option)?getSlot(c,a.option):null;
    return selected?ok(pending(w,{...o,deputy:selected.controller,advice:null})):reject('deputy');
  }
  if(a.kind==='consult')return council.includes(o.id)&&currentAdviser(w,o)===player&&!o.advice&&adviceOptions(o).includes(a.option)
    ?ok(pending(w,{...o,advice:a.option})):reject('consultation');
  if(!actors(w,o).includes(player)||!o.options.includes(a.option))return reject('authority-or-choice');
  if(ballots.includes(o.id))return ballotChoice(w,o,player,a);
  if(a.kind!=='choose'||requiresAdvice(w,o,player)&&(!o.advice||!currentAdviser(w,o)))return reject('consultation');
  const r=roller(cx,w.random),d=r.roll,opt=a.option, declined=opt==='decline',signals:Signal[]=[];
  let out=w, summary='';
  const damage=()=>hull(out,-Math.ceil(c.ship.hull*d(5,20)/100));
  switch(o.id){
    case 'D01':if(!declined){
      if(c.ship.fuel<2)return reject('fuel');
      out=change(w,{fuel:-2});const q=d(1,100);
      if(q<=30)out=change(out,{fuel:d(4,6),materials:d(2,4),medical:d(2,4)});
      else if(q>60&&q<=85)out=damage();
      else if(q>85)signals.push({kind:'hint',decoded:false});
    }break;
    case 'D02':if(!declined)out=change(destroy(w,o.target!,o.item!),{fuel:6});break;
    case 'D03':{const who=o.candidates.find(s=>s!==opt)!;out=timed(w,o.id,2,who);
      summary='Isolato: '+getSlot(c,who)!.label+'.';break;}
    case 'D04':out=opt==='materials'?change(w,{materials:5}):grant(w,o.item!,leader(c)!.slot);
      summary='Offerta: '+itemType(o.item!)+' oppure cinque materiali. Scelta: '+(opt==='item'?'equipaggiamento.':'materiali.');break;
    case 'D05':if(!declined){out=grant(w,o.item!,opt);summary='Premio a '+getSlot(c,opt)!.label+'.';}break;
    case 'D06':if(!declined){
      const q=d(1,100);
      if(q<=25)out=hull(w,20);else if(q<=50)out=change(w,{fuel:d(3,5)});
      else if(q<=75){const options=(['materials','medical'] as const).filter(x=>c.ship[x]>0);if(options.length)out=lose(w,r.pick(options),d(2,4));}
      else out=damage();
    }break;
    case 'D08':
      if(opt==='medical')out=change(w,{medical:4});
      else {const all=itemsOn(w,crew(c).filter(s=>s.controller!==player&&s.controller!==leader(c)?.player));
        const selected=all.find(x=>x.slot===a.slot&&x.item.id===a.item);if(!selected)return reject('item');
        out=grant(destroy(w,selected.slot,selected.item),o.item!,o.target);
        summary=getSlot(c,selected.slot)!.label+' ha perso '+itemType(selected.item)+'.';}
      break;
    case 'D09':if(opt==='pay'){if(c.ship.medical<4)return reject('medical');out=change(w,{medical:-4});}
      else {if(!a.slot||!o.candidates.includes(a.slot))return reject('character');out=timed(w,o.id,3,a.slot);
        summary='Detenuto: '+getSlot(c,a.slot)!.label+'.';}break;
    case 'D11':{
      if(!declined){if(c.ship.materials<4)return reject('materials');out=change(w,{materials:-4});}
      const authentic=d(1,2)===1;
      if(authentic&&declined)out=hull(out,-Math.ceil(c.ship.hull/5));
      summary=authentic?'Messaggio autentico.':'Messaggio falso.';break;
    }
    case 'D14':out=change(w,opt==='fuel'?{fuel:3}:{medical:4,materials:4});break;
    case 'D15':if(opt==='order')return ok(pending(w,{...o,options:['obey','disobey']}));
      if(opt==='obey')out=change(destroy(w,o.target!,o.item!),{materials:3,medical:3});
      if(opt==='obey'||opt==='disobey')summary=getSlot(c,o.target!)!.label+(opt==='obey'?' ha obbedito.':' ha disobbedito.');
      break;
    case 'S01':out=timed(w,o.id,d(3,10)*(opt===leader(c)?.slot?2:1),opt);summary=getSlot(c,opt)!.label+' indisponibile.';break;
    case 'S04':return pirates(w,o,a,cx);
    case 'S05':if(!declined)out=timed(change(w,{fuel:6}),o.id,5);
      summary=declined?'Offerta rifiutata. Nessun debito contratto.':'Debito contratto: nove unità di carburante da restituire fra cinque turni.';break;
    case 'S08':if(opt==='share')signals.push({kind:'hint',decoded:true,shareFrom:player});
      else out=grant(w,o.item!,o.target);
      summary=opt==='share'?'Indizio condiviso.':'Un membro custodisce un indizio.';break;
    case 'S09':if(!declined){if(c.ship.fuel<3)return reject('fuel');out=timed(change(w,{fuel:-3}),o.id,3);}break;
    default:return reject('choice');
  }
  // The declined private proposal never becomes a public event result.
  if(o.id==='S09'&&declined)return ok({...out,events:{...out.events,pending:null}});
  const detail=[o.advice&&currentAdviser(w,o)?'Suggerimento '+(o.advice===opt?'seguito.':'non seguito.'):'',summary,outcome(c,out.campaign)].filter(Boolean).join(' ');
  return finish({...out,random:r.state()},o.id,detail||'Nessun altro effetto.',signals);
}
export type EventStep='opening'|'emergency'|'alienDebt'|'expiry'|'terminal';
export function suppressesMutiny(events:SpaceEvents,turn:number){
  return events.timed.some(e=>e.id==='S09'&&turn>e.until-3&&turn<=e.until);
}
export function permitsBoardService(events:SpaceEvents,turn:number,service:'repair'|'heal'){
  return !events.timed.some(e=>e.id==='S10'&&turn>e.until-3&&turn<=e.until)||events.serviceTurn===turn&&events.service===service;
}
export function chooseBoardService<S>(w:SpaceWorld<S>,player:ID,service:'repair'|'heal',
  official:ID|null,advice:'repair'|'heal'|null,cx:SpaceContext<S>):EventResult<S>{
  const c=w.campaign, solo=soleOperator(c,player);
  if(c.phase!=='emergency'||c.outcome||leader(c)?.player!==player||w.events.serviceTurn===c.turn||
    !['repair','heal'].includes(service)||(solo?official!==null||advice!==null:
      !official||deputy(c,cx)!==official||advice!=='repair'&&advice!=='heal')||
    !w.events.timed.some(e=>e.id==='S10'&&c.turn>e.until-3&&c.turn<=e.until))return reject('service');
  return ok({...w,events:{...w.events,service,serviceTurn:c.turn,log:[...w.events.log,
    {id:'S10',turn:c.turn,summary:'Servizio '+(service==='heal'?'infermeria':'riparazione')+'.'+(solo?'':' Suggerimento '+(service===advice?'seguito.':'non seguito.'))}] }});
}
export function advanceSpaceEvents<S>(w:SpaceWorld<S>,step:EventStep,cx:SpaceContext<S>):EventResult<S>{
  const c=w.campaign;
  if(c.phase!==step||w.events.pending)return reject('phase');
  if(step==='terminal')return ok({...w,events:{...w.events,timed:[],pending:null,service:null}});
  if(step==='emergency'&&!permitsBoardService(w.events,c.turn,'repair')&&!permitsBoardService(w.events,c.turn,'heal'))
    return reject('service-required');
  if(step==='alienDebt'){
    const debt=w.events.timed.find(x=>x.id==='S05'&&c.turn>=x.until);
    if(!debt)return ok(w);
    if(c.ship.fuel<9&&cx.canSettleHiddenFuel===true)return reject('hidden-fuel-required');
    const insufficient=c.ship.fuel<9;
    const out=insufficient?{...w,campaign:append({...c,phase:'terminal',outcome:'defeat'},'defeat')}:change(w,{fuel:-9});
    return ok({...out,events:{...out.events,timed:insufficient?[]:out.events.timed.filter(x=>x!==debt),
      log:[...out.events.log,{id:'S05',turn:c.turn,summary:insufficient?'Debito insoluto.':'Debito saldato: nove carburante.'}]}});
  }
  if(step!=='opening'&&step!=='expiry')return ok(w);
  const edge=step==='opening'?c.turn-1:c.turn;
  const expired=w.events.timed.filter(t=>t.id!=='S05'&&t.until<=edge);
  const retained=w.events.timed.filter(t=>!expired.includes(t));let out=w;
  for(const x of expired){
    if(!x.slot||retained.some(t=>t.slot===x.slot))continue;
    out=x.id==='S04'?freePrisoner(out,x.slot,true):slot(out,x.slot,s=>s.life==='active'?{...s,unavailable:false}:s);
  }
  return ok({...out,events:{...out.events,timed:retained}});
}
const info=(id:EventId)=>EVENTS.find(x=>x.id===id)!;
export function publicSpaceEvent<S>(w:SpaceWorld<S>){
  const o=w.events.pending, last=w.events.log.at(-1);
  const result=last?{...last,title:info(last.id).title}:null;
  if(!o||hidden.includes(o.id))return {pending:null,result};
  return {pending:{...info(o.id),options:ballots.includes(o.id)||o.id==='D15'&&o.options.includes('obey')?[]:
    o.id==='S04'&&w.campaign.ship.fuel===0?o.options.filter(x=>x!=='chase'):o.options,suggestion:currentAdviser(w,o)?o.advice:null,
    ...(o.id==='D01'&&w.campaign.ship.fuel<2?{unavailable:'Carburante insufficiente per intervenire.'}:{}),
    target:o.id==='D02'||o.id==='D15'?o.target:null,
    candidates:o.id==='D03'||o.id==='D05'?o.candidates:[],
    item:['D02','D05','D10','D15'].includes(o.id)?o.item:null,
    ...(o.id==='D15'&&o.options.includes('obey')?{ordered:true}:{}),
    pirate:o.stolen?{stolen:o.stolen,prisoner:o.prisoner,round:o.round}:null},result};
}
export function privateSpaceEvent<S>(w:SpaceWorld<S>,player:ID){
  const o=w.events.pending,pcs=crew(w.campaign);
  if(!o||!pcs.some(s=>s.controller===player))return null;
  const allowed=actors(w,o).includes(player),adviser=currentAdviser(w,o)===player&&council.includes(o.id);
  if(!allowed&&(!adviser||hidden.includes(o.id)))return null;
  return {id:o.id,title:info(o.id).title,
    substitutes:substitutes(w,o,player),
    consult:adviser&&!o.advice?adviceOptions(o):[],
    choice:allowed&&(!requiresAdvice(w,o,player)||o.advice&&currentAdviser(w,o))&&!Object.hasOwn(o.votes,player)
      ?o.options.filter(x=>(o.id!=='D12'||x!==player)&&(o.id!=='S04'||x!=='chase'||w.campaign.ship.fuel>0)):[],
    kind:ballots.includes(o.id)?'secret' as const:'choose' as const,
    ownSlots:pcs.filter(s=>s.controller===player).map(s=>s.id),
    item:allowed?o.item:null,target:allowed?o.target:null,
    targets:allowed&&o.id==='D08'?itemsOn(w,pcs.filter(s=>s.controller!==player&&s.controller!==leader(w.campaign)?.player)):[]};
}

/** Rule 102. The caller commits the returned campaign and clears its F2 curse
 * marker in the same authoritative transaction when clear is true. */
export function decideCurseRepair<S>(w:SpaceWorld<S>,player:ID,choice:'repair'|'decline',
  official:ID|null,suggestion:'repair'|'decline'|null,cx:SpaceContext<S>):
    Readonly<{ok:true;world:SpaceWorld<S>;clear:boolean}>|Readonly<{ok:false;reason:string}>{
  const c=w.campaign, solo=soleOperator(c,player);
  if(c.phase!=='emergency'||c.outcome||!cx.activeNavigation?.includes('curse')||c.ship.materials<5||
    leader(c)?.player!==player||!['repair','decline'].includes(choice)||
    (solo?official!==null||suggestion!==null:!official||deputy(c,cx)!==official||
      suggestion!=='repair'&&suggestion!=='decline')||w.events.log.some(x=>x.id==='S07'&&x.turn===c.turn))
    return reject('extraordinary-repair');
  const clear=choice==='repair',out=clear?change(w,{materials:-5}):w;
  const summary=(clear?'Riparazione straordinaria: cinque materiali; PV dello scafo invariati.':'Riparazione straordinaria rifiutata.')
    +(solo?'':' Suggerimento '+(choice===suggestion?'seguito.':'non seguito.'));
  return frozen({ok:true,clear,world:{...out,events:{...out.events,log:[...out.events.log,{id:'S07',turn:c.turn,summary}]}}});
}
