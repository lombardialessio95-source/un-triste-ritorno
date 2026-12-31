// Change only the staged APK. Web builds and stored campaigns retain their settings.
import {readFileSync,writeFileSync} from 'node:fs';
export function configureExpedition(dir){
 function patch(path,changes){
  const file=dir+path;
  let data=readFileSync(file,'utf8');
  for(const [from,to] of changes){
   const next=data.replace(from,to);
   if(next===data)throw Error('APK: verifica '+path+' '+from);
   data=next;
  }
  writeFileSync(file,data);
 }
 patch('game/f1/initial-resources.js',[['standard: Object.freeze({ fuel: 10,','standard: Object.freeze({ fuel: 30,']]);
 // Keep random draws and the original fuel placement checks before clearing encounters.
 patch('game/f3/expedition-dungeon.js',[['return { dungeon: frozen(dungeon), state };',`
    for(const room of rooms) {
      room.foes = [];
      if(room.kind === 'hostile') room.kind = 'empty';
    }
    return { dungeon: frozen(dungeon), state };`]]);
 patch('ui/f5/dungeon-iso.js',[[' · Rosso: nemici','']]);
 patch('local-game/guida/index.html',[
  [/<section id="combattimento"[^>]*>.*?<\/section>/s,'<section id="combattimento" class="panel" data-search="spedizioni, rischi, ferite"><h2 tabindex="-1">Rischi della spedizione</h2><p>Nelle nuove spedizioni non ci sono nemici. Alcune stanze sono vuote. Cercate carburante e concordate quando rientrare. Gli eventi possono ancora ferire i personaggi. Tenete da parte scorte mediche per curarli a bordo.</p></section>'],
  [/Combattimento a round e abilità/g,'Rischi della spedizione'],
  [/carburante 10,/g,'carburante 30,'],
  ['La nave parte con scafo','Con la dotazione Standard la nave parte con scafo'],
  [/Se si incontra un nemico,.*?superstiti\./,'Cercate carburante e segnalate al gruppo gli oggetti trovati.'],
  ['senza vivi a terra, combattimenti o procedure obbligatorie pendenti','quando tutti i superstiti sono a bordo e le procedure obbligatorie sono concluse'],
  ['nessun vivo a terra, combattimento o procedura obbligatoria ancora in corso','tutti i superstiti devono essere a bordo e le procedure obbligatorie concluse'],
  [' Non confondere con cure in combattimento.',''],
  [/ Le statistiche base per classi.*?finali\./,' In questa versione potete vendere armi e armature ai mercanti.'],
  [/ fuori combattimento/g,''],
  [' e non salta l&#x27;attacco di fuga',''],
  [/Su 100 pianeti,.*?Il comandante riceve/,'I pianeti ordinari hanno da 10 a 20 stanze. Quelli speciali sono circa uno su cinque, con 20–30 stanze e più ricompense possibili. Il comandante riceve'],
  ['Fuori combattimento si cura','Si cura']
 ]);
}
