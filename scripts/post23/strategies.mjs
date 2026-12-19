/** POST-23 policies: receives only the table/acting phone's released view and
 * the adapter's options. No engine import; no access to campaign seed/state.
 * RNG stream is supplied by the experiment separately from world generation. */
export const STRATEGIES=Object.freeze(['casuale','prudente','esplorativa','investigativa','adattiva','esperta']);
const aliases={expert:'esperta',random:'casuale',cautious:'prudente',prudent:'prudente',exploratory:'esplorativa',investigative:'investigativa',balanced:'adattiva',adaptive:'adattiva'};
export function policyRng(seed=0){
 let state=Number(seed)>>>0;
 return ()=>{state=(state+0x6d2b79f5)>>>0;let x=Math.imul(state^(state>>>15),1|state);
 x^=x+Math.imul(x^(x>>>7),61|x);return ((x^(x>>>14))>>>0)/4294967296;};
}
const lower=x=>String(x??'').toLowerCase();
const has=(x,rx)=>rx.test(lower(x));
const hp=o=>Number(o.enemyHp??String(o.label??'').match(/(\d+) PV/)?.[1]??999);
const role=(o,rx)=>(o.roles??[]).some(x=>has(typeof x==='string'?x:x.label??x.role,rx));
const kindOf=o=>lower(o.tag??o.kind);
const labelOf=o=>lower(o.label??o.id);
const supplies=(ship)=>({fuel:Number(ship?.fuel??10),medical:Number(ship?.medical??10),materials:Number(ship?.materials??10),hull:Number(ship?.hull??100)});
/** Options need not expose deck IDs. A published already-deciphered clue can
 * prune only the illustrative legacy fallback, never add coordinates. */
function eliminated(publicView,coordinate){
 const notes=publicView?.publicSignals?.journal??[];
 return notes.some(line=>{
  if(typeof line!=='string')return false;
  const exact=line.match(/non è la coordinata ([1-9]{3})/i);
  if(exact)return coordinate===exact[1];
  const prefix=line.match(/non è un prefisso ([1-9]{2})/i);
  if(prefix)return coordinate.startsWith(prefix[1]);
  const digit=line.match(/la cifra ([1-3]) non è ([1-9])/i);
  return digit?coordinate[Number(digit[1])-1]===digit[2]:false;
 });
}
export function createStrategy(name,{seed=0,skill=.7}={}){
 name=aliases[name]??name;
 if(!STRATEGIES.includes(name))throw new RangeError('Strategia POST-23 sconosciuta: '+name);
 if(!Number.isFinite(skill)||skill<0||skill>1)throw new RangeError('Abilità minigiochi: intervallo 0–1');
 const rnd=policyRng(seed),pick=options=>options[Math.floor(rnd()*options.length)];
 const goals={
  prudente:{depth:3,risk:1,launch:1,comm:2},
  esplorativa:{depth:11,risk:7,launch:3,comm:1},
  investigativa:{depth:4,risk:2,launch:2,comm:8},
  adattiva:{depth:7,risk:4,launch:2,comm:4},
  esperta:{depth:7,risk:3,launch:4,comm:9}
 };
 return {
   name,
   /** A modelling parameter for a player who sees a challenge: test bench
    * must still submit a real answer and let the actual engine settle it. */
   attemptKnownSolution(difficulty='medium'){
    const modifier={easy:.12,medium:0,hard:-.16}[difficulty]??0;
    return rnd()<Math.max(0,Math.min(1,skill+modifier));
   },
   choose({kind, publicView, actorView, options, history}){
    if(!Array.isArray(options)||!options.length)return undefined;
    if(name==='casuale')return pick(options);
    const p=goals[name], s=supplies(publicView?.ship), crisis=s.fuel<=4;
    const h=history??{}, moves=Number(h.expeditionMoves??h.moves??0);
    const rooms=Array.isArray(publicView?.dungeon)?publicView.dungeon:[];
    const visible=new Map(rooms.map(room=>[room.id,room]));
    const paths=Array.isArray(publicView?.dungeonPaths)?publicView.dungeonPaths:[];
    const entry=h.entrance??rooms.find(room=>room.title==='Stanza 1')?.id;
    const distance=new Map();
    if(entry&&visible.has(entry)){
     const q=[entry];distance.set(entry,0);
     for(const from of q)for(const e of paths){
      const to=e.a===from?e.b:e.b===from?e.a:null;
      if(to&&visible.get(to)?.visibility==='known'&&!distance.has(to)){distance.set(to,distance.get(from)+1);q.push(to);}
     }
    }
    const depth=name==='adattiva'?(crisis?9:s.hull<35||s.medical<2?3:p.depth):p.depth;
    const objective=actorView?.messages?.find(x=>has(x.title,/obiettivo riservato/));
    const hostile=h.allowHostile===true&&!!objective&&has(objective.text,/sabotatore|disertore/);
    const expert=name==='esperta';
    const teamHealth=Array.isArray(h.sharedTeamHealth)?h.sharedTeamHealth:[];
    const wounded=teamHealth.some(x=>x<=.40);
    const critical=teamHealth.some(x=>x<=.24);
    const score=o=>{
     const x=labelOf(o),tag=kindOf(o);
     if(kind==='route'||tag==='route'){
      const c=String(o.coordinate??o.coord??x.match(/[1-9]{3}/)?.[0]??'');
      if(c&&eliminated(publicView,c))return -100;
      if(name==='investigativa'||name==='adattiva'||expert){
       // With uniform hidden geography there is no justified preferential
       // ordering among still-possible cells. Optional prior weights are
       // deliberately NOT accepted from the adapter.
       return has(x,/esclusa|visitata/)?-100:5;
      }
      return 0;
     }
     if(kind==='launch'||tag==='launch'){
      if(has(x,/non scendere|rinuncia/))return s.hull<20&&!crisis?60:-40;
      const n=(o.roles??[]).length||1;
      const engineer=role(o,/ingegnere|engineer/),security=role(o,/sicurezza|security/),medic=role(o,/medic/),comm=role(o,/comunicaz|communications/);
      if(expert){
       const health=o.teamHealth??[];
       const weak=health.filter(v=>v<=.40).length;
       const healthy=health.filter(v=>v>=.65).length;
       const med=Math.min(o.medical??0,4);
       const desired=Math.min(s.medical,weak?4:2);
       return 26+n*4+healthy*2-weak*20+(engineer?(crisis?24:12):0)
        +(security?12:0)+(medic?10:0)+(comm?4:0)
        +8*Math.min(med,desired)-4*Math.max(0,med-desired);
      }
      return 25-Math.abs(n-p.launch)*4+(engineer?(crisis?28:12):0)+(security?p.risk:0)+(medic?(s.medical>0?4:0):0)+(comm?p.comm:0);
     }
     if(expert){
      const verb=o.action;
      const low=o.health!==undefined&&o.health<=.35;
      const retreat=critical||wounded&&moves>=2||moves>=(crisis?9:6);
      if(verb==='gather-public')return critical?88:115;
      if(verb==='return')return retreat?120:32;
      if(verb==='retreat')return critical?108:wounded?76:12;
      if(verb==='flee')return low||critical?105:12;
      if(verb==='defend')return low?98:22;
      if(verb==='move'&&retreat&&distance.has(o.room)&&distance.get(o.room)<(distance.get(o.from)??Infinity))
       return 99-distance.get(o.room);
      if(verb==='move'&&critical)return 8;
      if(has(x,/ripara lo scafo/))return s.hull<=80&&s.materials>0?93:7;
      if(has(x,/cura l.equipaggio|cura .+/))return s.medical>0&&(low||wounded)?103:39;
      if(has(x,/condividi l.indizio|decifra|intercetta trasmissione/))return hostile&&has(x,/condividi/)?-6:98;
      if(has(x,/compra .*carburante/))return s.fuel<15?95:38;
     }
     if(has(x,/raccogli.*carburante/))return 100;
     if(has(x,/raccogli|recupera l.equipaggiamento/))return 78;
     if(has(x,/rientra sulla nave|ritorno all.ingresso/))return moves>=depth||s.hull<26&&!crisis?88:18;
     if(has(x,/fuggi|ritirati/))return (s.hull<35||s.medical<2)&&p.risk<4?85:14;
     if(has(x,/interagisci|esamina|apri la porta|segui il segnale/))return (crisis?64:49)+p.comm;
     if(o.action==='move'||has(x,/entra|sposta|movimento|esplora|torna all.ingresso/)){
      const dest=visible.get(o.room),returning=moves>=depth||s.hull<26&&!crisis;
      if(returning&&Number.isFinite(distance.get(o.room))&&distance.get(o.room)<(distance.get(o.from)??Infinity))
       return 72-distance.get(o.room);
      const visits=h.roomVisits?.[o.room]??0;
      const resources=dest?.visibility==='known'&&dest.hint;
      const opponents=dest?.visibility==='known'?dest.enemies?.length??0:0;
      return (returning?16:56)+(dest?.visibility==='unexplored'?9:0)+(resources?20:0)
        -Math.min(18,visits*6)-opponents*(name==='prudente'?12:p.risk>=6?1:6);
     }
     if(has(x,/abilità|supporto/))return 75;
     if(has(x,/attacca/))return 70-Math.min(60,hp(o))/6;
     if(has(x,/difenditi/))return s.medical<2&&p.risk<4?69:22;
     if(has(x,/ripara lo scafo/))return s.hull<60&&s.materials>1?84:5;
     if(has(x,/cura l.equipaggio|cura .+/))return s.medical>2?51:3;
     if(has(x,/decifra|intercetta trasmissione|condividi l.indizio/))return hostile&&has(x,/condividi/)?-6:68+p.comm;
     if(has(x,/conserva l.indizio/))return hostile?82:0;
     if(has(x,/compra /))return s.fuel>8&&p.risk>=4?42:-10;
     if(has(x,/vendi /))return crisis?61:8;
     if(has(x,/non chiedere ammutinamento/))return 76;
     if(has(x,/chiedi ammutinamento/))return hostile?80:-15;
     if(has(x,/collabora/))return 68;
     if(has(x,/tradisci|disobbedisci/))return hostile?92:-28;
     if(has(x,/offri 0|ritira l.offerta/))return s.fuel<8?71:40;
     if(has(x,/prendi il carburante|ricevi.*carburante/))return 85;
     if(has(x,/prendi i materiali/))return s.materials<5?76:60;
     if(has(x,/prendi le scorte|ricevi le scorte/))return s.medical<5?79:55;
     if(has(x,/accetta|insegui/))return crisis&&has(publicView?.encounter?.title,/pirat|debito/)?-15:p.risk>=5?56:33;
     if(has(x,/rinuncia|non scendere/))return p.risk<=2||crisis?47:20;
     if(has(x,/termina attività/))return 31;
     return 32;
    };
    let best=-Infinity, tied=[];
    for(const option of options){const value=score(option);if(value>best){best=value;tied=[option];}else if(value===best)tied.push(option);}
    return pick(tied);
   }
 };
}
