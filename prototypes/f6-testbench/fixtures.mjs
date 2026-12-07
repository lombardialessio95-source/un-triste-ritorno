export const STRATEGIES = Object.freeze({
  prudente: Object.freeze({id:'prudente', intent:'Minimizzare rischio e mantenere riserve'}),
  equilibrata: Object.freeze({id:'equilibrata', intent:'Bilanciare riserve, progressione e rischio'}),
  rischiosa: Object.freeze({id:'rischiosa', intent:'Accettare maggiore esposizione per progredire'})
});
export function createRng(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('seed-uint32');
  let s=seed;
  return () => {
    s=(Math.imul(s,1664525)+1013904223)>>>0;
    return s/4294967296;
  };
}
export function makeFixture({seed=42, players=6, survivors=players, profile='equilibrata'}={}) {
  if (!Number.isInteger(players)||players<3||players>12||!Number.isInteger(survivors)||survivors<1||survivors>players||!Object.hasOwn(STRATEGIES,profile)) throw new RangeError('fixture-config');
  const rng=createRng(seed);
  const humans=Array.from({length:players},(_,i)=>({id:'P'+(i+1),status:i<survivors?'active':'eliminated'}));
  const canonical=[1,2,3,4,5,6];
  const distribution={3:[1,2,2,3,3,3],4:[1,2,2,3,3,4],5:[1,2,2,3,4,5]};
  const seats=Array.from({length:Math.max(players,6)},(_,i)=>({
    id:'S'+(i+1),
    titular:'P'+((distribution[players]??canonical)[i]??i+1),
    role:['command','first','engineering','comms','security','medical'][i]??'cadet'
  })).map(s=>({...s,controller:humans.find(h=>h.id===s.titular).status==='active'?s.titular:null}));
  return {provenance:'synthetic-fixture',rngVersion:'lcg32-v1',seed,profile,players:humans,seats,
    sessions:[{id:'demo-1',epoch:1},{id:'demo-2',epoch:2}],
    variations:{voluntaryAbsence:survivors>2?'P3':null,temporaryController:{seat:'S2',next:'P1',stimulusOnly:true},
      effects:['specchio','debito','legge-marziale'].filter((_,i)=>i===0||rng()>=0.25),
      disconnection:{terminal:'phone-2',kind:'lost-ack'},replacement:{from:'phone-2',to:'phone-new'},
      checkpoint:{previous:1,current:2},migration:{from:1,to:2}}
  };
}
export function fixtureGrid({seed=42, profile='equilibrata'}={}) {
  const full=Array.from({length:10},(_,i)=>makeFixture({players:i+3,seed,profile}));
  return full.concat([1,2].map(survivors=>makeFixture({players:6,survivors,seed,profile})));
}
