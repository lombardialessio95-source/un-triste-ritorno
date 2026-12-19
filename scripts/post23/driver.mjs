import {performance} from 'node:perf_hooks';
import {SessionMotor} from '../../dist/game/f5/session-port.js';
import {startLocal} from '../../dist/game/f5/local-session.js';
import {reducedSetup, setup, suggest} from '../../dist/game/f5/local-config.js';
import {createStrategy} from './strategies.mjs';

const rkeys=['fuel','materials','medical'];
const labelAction=id=>id.split(':')[0];
export function seededMotor({seed,crew,resources,puzzle='memory',pairs}){
 if(!Number.isInteger(crew)||crew<3||crew>6||!Number.isInteger(seed)||seed<=0||seed>0xffffffff)throw Error('fixture: crew/seed');
 const names=Array.from({length:crew},(_,i)=>'Giocatore '+(i+1));
 const setupData=crew<=5?reducedSetup(names,pairs):setup(crew,names,suggest(crew),[]);
 const epoch='post23-model';
 const game=startLocal({...setupData,initialResources:resources},puzzle,{seed,epoch});
 const initial=game.checkpoint();
 if(initial?.kind!=='initial')throw Error('initial checkpoint unavailable');
 const motor=new SessionMotor(initial.snapshot,epoch);motor.setPaused(false);
 return {motor,epoch,ids:setupData.players.map(p=>p.id)};
}
const copy=value=>structuredClone(value);
function solve(q,memory){
 const p=q.puzzle;
 if(p.kind==='number'&&p.prefix?.length>1)return 2*p.prefix.at(-1)-p.prefix.at(-2);
 if((p.kind==='symbols'||p.kind==='memory')&&memory.has(q.clue))return memory.get(q.clue);
 if(p.kind==='logic'&&p.tokens&&p.before){
  const remaining=new Set(p.tokens),answer=[];
  while(remaining.size){
   const next=[...remaining].find(t=>!p.before.some(([a,b])=>b===t&&remaining.has(a)));
   if(!next)return;
   remaining.delete(next);answer.push(next);
  }
  return answer;
 }
}
export async function runCampaign({seed,crew,players=crew,resources,strategy='adaptive',policySeed=1,skill=.75,puzzle='memory',pairs,condition='ordinary',maxTurns=730,maxActions=24000}){
 crew??=players;
 skill=typeof skill==='string'?({low:.45,medium:.75,high:.92}[skill]??.75):Math.max(0,Math.min(1,skill));
 const start=performance.now(),metrics={resources:Object.fromEntries(rkeys.map(k=>[k,{gained:0,spent:0}])),battles:0,dungeons:0,events:0,cluesDecoded:0,cluesAcquired:0,excludedCoordinates:0,candidateCount:null,hullDamage:0,hullRepaired:0,mutinies:0,replacements:0,traitor:null};
 let actions=0,turns=0,phase=null;const stats=Object.create(null);
 const finish=(outcome,cause)=>({seed,crew,players:crew,resources,strategy,policySeed,skill,puzzle,condition,outcome,cause,turns,actions,elapsedMs:performance.now()-start,phase,metrics,commands:stats});
 try{
  const {motor,epoch,ids}=seededMotor({seed,crew,resources,puzzle,pairs});
  const tablePolicy=createStrategy(strategy,{seed:policySeed,skill});
  const people=new Map(ids.map((id,i)=>[id,{policy:createStrategy(strategy,{seed:(policySeed+Math.imul(i+1,0x9e3779b9))>>>0,skill}),memory:new Map(),history:[]}]));
  const optionalCounts=new Map();
  const optionalKey=(a,p)=>{const verb=a.o.action;
   const category=/^(equip|unequip)$/.test(verb)?'armeria':/^(buy|sell|lot|planetBuy|planetSell|planetLot)$/.test(verb)?'mercato':/^(contestEquip|environment-public)$/.test(verb)?verb:null;
   return category?JSON.stringify([p.turn,a.actor??a.command.actor??null,category,category==='environment-public'?a.o.from:null]):null;
  };
  const history=[],roomVisits={},seenDungeons=new Set(),seenEvents=new Set(),seenBattles=new Set(),failed=new Set();let serial=0,cursor=0,expeditionMoves=0,expeditionTurn=-1,entrance=null;
  let previous=motor.publicView(), stagnation=0, random=(policySeed^0xe137fd19)>>>0||1;
  const chance=()=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return random/4294967296;};
  const action=(tag,option,command,actor=null)=>({o:{tag,...option},command,actor});
  const choose=(kind,p,group,actor=null)=>{
   if(!group.length)return;
   const opts=group.map((a,i)=>Object.freeze({id:String(i),...copy(a.o)}));
   const person=actor?people.get(actor):null;
   const selection=(person?.policy??tablePolicy).choose({kind,publicView:copy(p),actorView:actor?copy(motor.personalView(actor)):null,options:opts,history:copy(person?{decisions:person.history,expeditionMoves,roomVisits,entrance,allowHostile:condition==='hostile'}:{decisions:history,expeditionMoves,roomVisits,entrance,...(tablePolicy.name==='esperta'?{sharedTeamHealth:group.flatMap(a=>a.o.health===undefined?[]:[a.o.health])}:{})})});
   const i=opts.indexOf(selection);
   if(i<0)throw Error('strategy returned unavailable option for '+kind);
   return group[i];
  };
  const submit=(pick,p)=>{
   const key=JSON.stringify([pick.actor,pick.command]);
   const old=motor.revision(), request={epoch,id:'sim'+(++serial),revision:old,action:pick.command};
   const receipt=pick.actor?motor.submit(pick.actor,request):motor.host(request);
   actions++;
   if(receipt.status!=='accepted'||motor.revision()===old){failed.add(key);stagnation++;return;}
   failed.clear();stagnation=0;
   const budgetKey=optionalKey(pick,p);if(budgetKey)optionalCounts.set(budgetKey,(optionalCounts.get(budgetKey)??0)+1);
   const actionName=pick.o.action??pick.o.tag;
   if(['move','flee'].includes(actionName)&&pick.o.room){expeditionMoves++;roomVisits[pick.o.room]=(roomVisits[pick.o.room]??0)+1;}
   stats[actionName]=(stats[actionName]??0)+1;
   if(actionName==='replacement')metrics.replacements++;
   if(actionName==='mutiny-apply')metrics.mutinies++;
   const item={turn:p.turn,phase:p.phase,...copy(pick.o)};
   const journal=pick.actor?people.get(pick.actor).history:history;
   journal.push(item);if(journal.length>80)journal.shift();
  };
  // Cooperative participants may verbally share health at the table.
  // Simulate this by sharing coarse bands only, never raw phone views.
  const expert=tablePolicy.name==='esperta';
  const health=new Map(), professions=new Map();
  function reportHealth(){
   health.clear();professions.clear();
   for(const id of ids)for(const c of motor.personalView(id)?.characters??[]){
    professions.set(c.id,c.role);
    const str=c.stats?.find(x=>x.label==='PV')?.value;
    const [hp,max]=String(str??'').split('/').map(Number);
    if(Number.isFinite(hp)&&max>0){const r=hp/max;health.set(c.id,r<=.24?.24:r<=.40?.40:r>=.65?.75:.55);}
   }
  }
  for(;actions<maxActions;){
   const p=motor.publicView(), host=motor.hostView(), tc=host.publicControls;
   turns=p.turn;phase=p.phase;
   if(expeditionTurn!==turns){optionalCounts.clear();expeditionTurn=turns;expeditionMoves=0;entrance=null;for(const k of Object.keys(roomVisits))delete roomVisits[k];}
   if(!entrance&&tc.units.length){entrance=tc.units[0].room;roomVisits[entrance]=1;}
   for(const k of rkeys){const d=p.ship[k]-previous.ship[k];if(d>0)metrics.resources[k].gained+=d;else metrics.resources[k].spent-=d;}
   metrics.hullDamage+=Math.max(0,previous.ship.hull-p.ship.hull);metrics.hullRepaired+=Math.max(0,p.ship.hull-previous.ship.hull);previous=p;
   const cells=p.sectors.flatMap(s=>s.cells);
   metrics.candidateCount=cells.filter(c=>c.kind==='candidate').length;
   metrics.excludedCoordinates=cells.filter(c=>c.kind==='excluded').length;
   if(p.dungeon.length)seenDungeons.add(p.turn);metrics.dungeons=seenDungeons.size;
   if(p.encounter?.title)seenEvents.add(p.turn);metrics.events=seenEvents.size;
   for(const u of tc.units){if(u.actions.some(a=>a.id.startsWith('attack:')))seenBattles.add(p.turn+':'+u.room);}
   metrics.battles=seenBattles.size;metrics.cluesDecoded=p.publicSignals?.journal?.length??metrics.cluesDecoded;
   metrics.cluesAcquired=Math.max(metrics.cluesAcquired,metrics.cluesDecoded+(p.publicSignals?.pending??0));
   if(p.outcome){metrics.traitor=p.terminal?.traitor?{objective:p.terminal.traitor.objective,achieved:p.terminal.traitor.achieved}:null;return finish(p.outcome==='victory'?'win':'loss',p.terminal?.ending??p.outcome);}
   if(turns>maxTurns)return finish('incomplete','turn-limit');
   const usable=a=>{const key=optionalKey(a,p),limit=/^(equip|unequip|buy|sell|lot|planetBuy|planetSell|planetLot)$/.test(a.o.action)?2:1;return !failed.has(JSON.stringify([a.actor,a.command]))&&(!key||(optionalCounts.get(key)??0)<limit);};
   const boards=p.choices.filter(c=>!c.disabled).map(c=>action('board',{label:c.label,action:c.id},{id:c.id})).filter(usable);
   let pick;
   if(expert&&(tc.units.length||tc.launch))reportHealth();
   if(boards.some(b=>['begin','planet','event','round','journal','survival','replacement','succession','unstaffed','passive','mutiny-open','mutiny-apply'].includes(b.command.id)))
    pick=boards.find(b=>['begin','planet','event','round','journal','survival','replacement','succession','unstaffed','passive','mutiny-open','mutiny-apply'].includes(b.command.id));
   if(!pick&&tc.route){
    const limit=cells.filter(c=>c.kind==='candidate');
    const routes=limit.map(c=>action('route',{label:c.label,coordinate:c.id,action:'navigate'},{kind:'public-route',player:tc.route.player,coordinate:c.id})).filter(usable);
    pick=choose('route',p,routes);
   }
   if(!pick){
    const order=ids.map((_,i)=>ids[(cursor+i)%ids.length]);
    for(const id of order){
     const pv=motor.personalView(id); if(!pv)continue;
     const person=people.get(id);
     const ch=pv.challenges?.[0];
     if(ch){
      const label=ch.stage==='reveal'?'Memorizza la sequenza':'Conferma risposta';
      if(ch.stage==='reveal'&&ch.puzzle.sequence)person.memory.set(ch.clue,[...ch.puzzle.sequence]);
      let answer=ch.stage==='answer'?solve(ch,person.memory):undefined;
      if(answer!==undefined&&!(person.policy.attemptKnownSolution?.(ch.puzzle.difficulty)??(chance()<=skill)))answer=Array.isArray(answer)?answer.map((x,i)=>i===0?x+'?':x):answer+1;
      const a=ch.stage==='reveal'?action('challenge',{label,action:'hide'},{kind:'hide',clue:ch.clue},id):
       answer!==undefined?action('challenge',{label,action:'answer'},{kind:'answer',clue:ch.clue,answer},id):null;
      if(a&&usable(a)){pick=a;cursor=(ids.indexOf(id)+1)%ids.length;break;}
     }
     const options=[...pv.general.map(a=>[a,undefined]),...pv.choices.flatMap(c=>c.actions.map(a=>[a,c.slot]))];
     const legal=options.filter(([a])=>!a.disabled).map(([a,slot])=>action('phone',{label:a.label,action:labelAction(a.id),role:pv.characters.find(x=>x.id===slot)?.role,...(expert&&slot?{health:(()=>{const v=pv.characters.find(x=>x.id===slot)?.stats.find(s=>s.label==='PV')?.value;const [hp,max]=String(v??'').split('/').map(Number);return max>0?hp/max:undefined})()}: {})},{kind:'choice',id:a.id,...(slot?{slot}:{})},id)).filter(usable);
     if(legal.length){pick=choose('phone',p,legal,id);cursor=(ids.indexOf(id)+1)%ids.length;break;}
    }
   }
   if(!pick&&tc.launch&&!tc.units.length){
    const l=tc.launch, opts=l.slots, group=[];
    function sets(from,x){
     if(x.length)for(const medical of [...new Set([0,Math.min(l.medical,2),Math.min(l.medical,4)])])group.push(action('launch',{label:x.map(s=>s.label).join(', ')+' · scorte '+medical,roles:x.map(s=>expert?professions.get(s.id)??s.label:s.label),medical,...(expert?{teamHealth:x.flatMap(s=>health.has(s.id)?[health.get(s.id)]:[])}:{}),action:'dispatch'},{kind:'public-launch',player:l.player,slots:x.map(s=>s.id),medical}));
     if(x.length<l.capacity)for(let i=from;i<opts.length;i++)sets(i+1,[...x,opts[i]]);
    }sets(0,[]);
    if(l.canDecline)group.push(action('launch',{label:'Non scendere sul pianeta',roles:[],action:'decline'},{kind:'public-action',actor:l.player,id:'decline'}));
    pick=choose('launch',p,group.filter(usable));
   }
   if(!pick){
    const group=[...tc.units,...tc.groups].flatMap(u=>u.actions.map(a=>action('table',{label:a.label,action:labelAction(a.id),room:a.room,from:u.room,role:u.name,...(expert&&u.room===entrance&&health.has(u.slot)?{health:health.get(u.slot)}:{})},{kind:'public-action',actor:u.player,id:a.id,...(u.slot?{slot:u.slot}:{})}))).filter(usable);
    if(group.length)pick=expeditionMoves>=24?group.find(x=>x.o.action==='retreat')??choose('table',p,group):choose('table',p,group);
   }
   if(!pick&&boards.length)pick=choose('board',p,boards);
   if(!pick&&host.clockActive){
    const timing=ids.flatMap(id=>motor.personalView(id)?.challenges??[]).find(c=>c.remainingMs>0);
    if(timing){const a=action('challenge',{label:'Tempo trascorso',action:'tick'},{kind:'tick',elapsedMs:timing.remainingMs});if(usable(a))pick=a;}
   }
   if(!pick||stagnation>100)return finish('incomplete','no-progress:'+phase);
   submit(pick,p);
  }
  return finish('incomplete','action-limit');
 }catch(e){return finish('error',e?.message??String(e));}
}
