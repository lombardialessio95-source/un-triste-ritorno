export function synthetic(turn=1,entries=1) {
  return {
    campaignId:'demo-utr',turn,
    players:[{id:'p1',name:'Ada demo',absent:false},{id:'p2',name:'Bruno demo',absent:false},{id:'p3',name:'Clara demo',absent:false}],
    crew:[{id:'c1',owner:'p1',controller:'p1',role:'comandante',hp:80,maxHp:100},
      {id:'c2',owner:'p2',controller:'p2',role:'medico',hp:61,maxHp:90},
      {id:'c3',owner:'p3',controller:'p3',role:'guardiamarina',hp:52,maxHp:80}],
    resources:{hull:100,fuel:10,repairs:10,medicine:10},
    equipment:[{id:'o1',type:'strumento-demo',location:'c2'},{id:'o2',type:'accessorio-demo',location:'armeria'}],
    events:[{id:'effetto-demo',activation:1,expires:turn+2}],
    privateState:{destination:'847',personal:[{id:'p2',objective:'SENTINELLA_PRIVATA_DIMOSTRATIVA',clues:['esempio privato'],cards:['carta sintetica']}]},
    randomness:{algorithm:'demo-v1',words:[17,4851,32682,74221],cursor:turn-1},
    journal:Array.from({length:entries},(_,i)=>({id:'j-'+i,turn:i?turn:1,event:i?'fine-turno':'inizio'})),
    galaxy:{current:'111',visited:['111']},
  };
}
