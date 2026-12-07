/** F4-I-PROT-C — reconstruction from obtained declarations, not the authored worlds. */
import {roster} from './validator.mjs';

const MAX_WORLDS=400_000;
const LIMIT=12;
const stable=xs=>[...xs].sort();
const validList=xs=>Array.isArray(xs)&&xs.every(x=>typeof x==='string'&&x.length>0)&&new Set(xs).size===xs.length;
// A statement asserts a location and optionally one companion. Silence about
// companions is not evidence that the speaker was alone. No fixed lie budget.
const trueIn=(e,rooms)=>rooms[e.speaker]===e.room&&(e.with===undefined||rooms[e.with]===e.room);
const claimKey=e=>JSON.stringify([e.speaker,e.kind,e.room,e.with??null]);

export function reconstruct(input,obtained=[],options={}){
  const {commander,eligible}=roster(input.people);
  const scope=input.caseId;
  const publicRooms=input.rooms;
  const suspects=stable(input.suspects);
  const base={deployable:false,eligible,commander,candidates:[],domainComplete:false};
  const stop=reason=>({...base,classification:'non-ammissibile',reason});
  if(!commander||suspects.length<2||new Set(suspects).size!==suspects.length||
    suspects.some(s=>!eligible.includes(s)))return stop('sospettati-insufficienti');
  if(typeof scope!=='string'||scope.length===0||!validList(publicRooms)||publicRooms.length<2||
    publicRooms.length>LIMIT||!Array.isArray(obtained)||obtained.length>10000)
    return stop('dominio-non-esaminabile');

  const roomList=stable(publicRooms);
  // Known site is an explicit diagnostic branch, not a feature granted by rules 53–56.
  const knownSite=options.knownSite;
  if(knownSite!==undefined&&!roomList.includes(knownSite))return stop('luogo-non-valido');
  const sites=knownSite===undefined?roomList:[knownSite];
  // This separately stresses "some innocent lies", without asserting that the
  // commander knows precisely who or how many. Use only after all initial cards.
  const requireInnocentLie=options.requireInnocentLie===true;

  const facts=new Map();
  for(const e of obtained){
    if(e?.caseId!==scope||e.recipient!==commander||e.audience!=='commander'||e.received!==true||
      !['statement','confession'].includes(e.kind))continue;
    if(!eligible.includes(e.speaker)||!roomList.includes(e.room)||
      (e.with!==undefined&&(!eligible.includes(e.with)||e.with===e.speaker)))
      return stop('enunciato-fuori-grammatica');
    facts.set(claimKey(e),{speaker:e.speaker,kind:e.kind,room:e.room,with:e.with});
  }
  const initial=[],confessions=[];
  const first=new Map();
  for(const e of facts.values()){
    if(e.kind==='confession'){confessions.push(e);continue;}
    if(first.has(e.speaker))return {...base,classification:'incoerente',
      domainComplete:true,reason:'piu-versioni-iniziali'};
    first.set(e.speaker,initial.push(e)-1);
  }
  if(requireInnocentLie&&first.size!==eligible.length)return stop('interrogatori-iniziali-incompleti');
  const strictConfessions=options.admitTruthfulConfessions===true;
  // Only rule-compliant correction received after initial. No automatic truth
  // signal in game. By default apparent corrections do not constrain location.
  if(strictConfessions&&confessions.some(e=>!first.has(e.speaker)))return stop('confessione-senza-versione-iniziale');

  const bound=suspects.length*sites.length*roomList.length**(eligible.length-1);
  if(!Number.isSafeInteger(bound)||bound>MAX_WORLDS)return stop('limite-mondi');
  // Total placements: for every (candidate, possible theft site), force only
  // that candidate at the theft site, then choose any room for each other
  // eligible person. No "alone at the site" assumption. Eligible persons are
  // identities; this is a single representative per human, not a multi-PC model.
  const count=Object.fromEntries(suspects.map(s=>[s,0]));
  const witnesses=Object.create(null);
  const rooms=Object.create(null);
  let enumerated=0;
  for(const culprit of suspects){
    const others=eligible.filter(x=>x!==culprit);
    const visit=i=>{
      if(i<others.length){
        for(const room of roomList){rooms[others[i]]=room;visit(i+1);}
        return;
      }
      enumerated++;
      if(requireInnocentLie&&!initial.some(e=>e.speaker!==culprit&&!trueIn(e,rooms)))return;
      if(strictConfessions&&confessions.some(e=>!trueIn(e,rooms)||trueIn(initial[first.get(e.speaker)],rooms)))return;
      count[culprit]++;
      if(options.privateWitnesses===true&&!(culprit in witnesses)){
        witnesses[culprit]={rooms:{...rooms},cards:initial.map(e=>({speaker:e.speaker,
          initial:{room:e.room,with:e.with},actual:{room:rooms[e.speaker]},
          mustLie:!trueIn(e,rooms)}))};
      }
    };
    for(const site of sites){rooms[culprit]=site;visit(0);}
  }
  if(enumerated!==bound)throw Error('enumeration invariant');
  const candidates=suspects.filter(s=>count[s]>0);
  return {...base,domainComplete:true,classification:['incoerente','univoca','ambigua'][Math.min(2,candidates.length)],
    candidates,enumerated,compatibleWorlds:count,observations:facts.size,
    deviations:{givenKnownSite:knownSite!==undefined,truthfulReceivedConfessions:strictConfessions,
      enforcedInnocentLie:requireInnocentLie},
    ...(options.privateWitnesses===true?{privateWitnesses:witnesses}:{})};
}

export function dictionary(caseId,people,suspects=['Ada','Bruno']){
  return {caseId,people,suspects,rooms:['Sala motori','Ponte','Infermeria']};
}
export function deliveredClaim(input,speaker,room,{with:companion,kind='statement'}={}){
  return {caseId:input.caseId,speaker,room,with:companion,kind,recipient:roster(input.people).commander,
    audience:'commander',received:true};
}
export function example(n,{mode='regular',family=0}={}){
  if(!Number.isInteger(n)||n<3||n>LIMIT)throw RangeError('player count');
  const people=Array.from({length:n},(_,i)=>({id:['Lea','Ada','Bruno'][i]??'T'+(i-2),
    present:true,posts:[{id:'p'+i,available:true,command:i===0}]}));
  if(mode==='multi')people[1].posts.push({id:'extraA',available:true},{id:'extraB',available:true});
  if(mode==='regent'){
    people[0].posts[0].available=false;
    people[n-1].posts.push({id:'reggenza',available:true,command:true});
  }
  if(['unavailable','unavailable-alt'].includes(mode))people[2].posts[0].available=false;
  if(['absent','absent-alt'].includes(mode))people[2].present=false;
  const suspectB=mode.endsWith('-alt')?'T1':'Bruno';
  const input=dictionary('S03-'+n+'-'+mode+'-'+family,people,['Ada',suspectB]);
  const {eligible}=roster(people);
  const a=family%3,b=Math.floor(family/3)%3;
  const evidence=eligible.map((p,i)=>{
    const claim=p==='Ada'?[a,suspectB]:p===suspectB?[b,'Ada']:[i%3,undefined];
    return deliveredClaim(input,p,input.rooms[claim[0]],{with:claim[1]&&eligible.includes(claim[1])?claim[1]:undefined});
  });
  return {input,evidence};
}

export function campaign(){
  const examples=[];
  for(let n=3;n<=12;n++){
    for(const mode of ['regular','multi','regent','unavailable','absent','unavailable-alt','absent-alt']){
      for(let f=0;f<9;f++){
        const {input,evidence}=example(n,{mode,family:f});
        const r=reconstruct(input,evidence,{requireInnocentLie:true,knownSite:input.rooms[0]});
        examples.push({n,mode,family:f,classification:r.classification,enumerated:r.enumerated??0,
          compatible:r.compatibleWorlds??null});
      }
    }
  }
  const totals={ambigua:0,univoca:0,incoerente:0,'non-ammissibile':0};
  for(const x of examples)totals[x.classification]++;
  return {grammar:'one initial room ± companion, three possible rooms, no recognized veracity markers',
    assumptions:'given site of theft and at least one initial lie by an innocent (stronger test); no confessions',
    totals,worldsEnumerated:examples.reduce((a,x)=>a+x.enumerated,0),deployable:false,examples};
}
