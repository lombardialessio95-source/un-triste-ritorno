import assert from 'node:assert/strict';
import test from 'node:test';
import {STRATEGIES,createStrategy} from '../scripts/post23/strategies.mjs';
const a=(id,label,rest={})=>({id,label,...rest});
test('POST-23: five legal, deterministic policies without sequential navigation',()=>{
 const options=['111','112','127','321','554','885','999'].map(coordinate=>a(coordinate,coordinate,{coordinate}));
 for(const name of STRATEGIES){
  const first=createStrategy(name,{seed:123}),second=createStrategy(name,{seed:123});
  const v={kind:'route',publicView:{ship:{fuel:8}},options};
  const trace=Array.from({length:64},()=>first.choose(v));
  assert.deepEqual(trace,Array.from({length:64},()=>second.choose(v)));
  assert(trace.every(choice=>options.includes(choice)));
  assert(new Set(trace).size>3);
 }
});
test('POST-23: worlds that look alike yield identical decisions despite hidden fields',()=>{
 const real=[a('A','Attacca il nemico · 12 PV'),a('B','Torna all’ingresso',{room:'entry'}),a('C','Esplora',{room:'fog'})];
 const [one,two]=[121,996].map(target=>({
  kind:'table',seed:target,target,world:{target,nextEvent:'private-'+target},
  publicView:{target,ship:{fuel:4,medical:1,hull:55},dungeon:[{id:'fog',visibility:'unexplored',futureEnemy:target},{id:'entry',visibility:'known',title:'Stanza 1'}]},
  actorView:{messages:[],privateOfAnotherPlayer:target},options:real,
 }));
 for(const name of STRATEGIES){
  const p=createStrategy(name,{seed:28}),q=createStrategy(name,{seed:28});
  for(let i=0;i<32;i++)assert.equal(p.choose(one),q.choose(two));
 }
});
test('POST-23: strategy-specific visible decisions and controlled skill',()=>{
 const roles=[a('A','Squadra',{roles:['Sicurezza']}),a('B','Squadra',{roles:['Ingegnere']}),a('C','Squadra',{roles:['Sicurezza','Medico','Comunicazioni']})];
 assert.equal(createStrategy('prudente').choose({kind:'launch',publicView:{ship:{fuel:2}},options:roles}).id,'B');
 assert.equal(createStrategy('esplorativa').choose({kind:'launch',publicView:{ship:{fuel:12}},options:roles}).id,'C');
 const options=[a('x','Ripara lo scafo'),a('y','Intercetta trasmissione')];
 assert.equal(createStrategy('investigativa').choose({kind:'phone',publicView:{ship:{hull:95}},options}).id,'y');
 assert.equal(createStrategy('adattiva').choose({kind:'phone',publicView:{ship:{hull:25,materials:20}},options}).id,'x');
 assert.equal(createStrategy('casuale',{skill:0}).attemptKnownSolution('hard'),false);
 assert.equal(createStrategy('adattiva',{skill:1}).attemptKnownSolution('easy'),true);
});
