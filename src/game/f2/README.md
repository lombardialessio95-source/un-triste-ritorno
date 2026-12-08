# F2-APP · Un triste ritorno

Moduli applicativi TypeScript dalla candidata F1
`68d6301feee9e0fe3ebc457787a86e5294d746b7`. Perimetro memoria rev. 2.58,
blob `09da537744df527873d06e1172c2c6e079fd229b`. Nessuna UI, rete,
storage, nuova dipendenza, nuova fase applicativa in main o prototipo.

## Uso e regole applicate

- `newVoyage` costruisce tutte le 729 coordinate, nove settori e un'unica
  destinazione vincente casuale, privata, immutabile. La disposizione delle
  altre 728 è fornita dal contratto `Layout`: non viene adottata una
  distribuzione finale, perché arrotondamento/campionamento 65/30/5 è aperto.
  Solo visite e indizi comuni decifrati raggiungono la mappa. Un'esclusione
  non impedisce il viaggio; una visita sì (2–4, 46, 136–139).
- `submit` propone e conferma rotte con l'autorità F1. Con Doppio comando
  il rifiuto non spende carburante, né decide automaticamente; se rimane un
  solo umano operativo l'obbligo è sospeso. Uno e un solo carburante per
  salto. Specchio devia su una coordinata ammissibile diversa dalla
  destinazione vincente, marca solo l'arrivo effettivo, programma la penalità
  dopo il quinto salto non palindromo. Maledizione applica prima dell'arrivo
  il danno del 5–10% arrotondato per eccesso. Coordina la vittoria con F1:
  arrivo vincente a scafo integro anche con zero carburante; nessun
  proseguimento di effetti/turni; fine turno dopo recuperi ammessi
  (6, 8, 52, 76, 101–102, 149, 163, 171–172).
- Dopo la prima morte dell'ultimo superstite, la conferma senza aventi
  diritto viene saltata **solo** quando il motore riceve il completamento
  del rientro e tutte le fasi anteriori sono risolte. Prima del checkpoint
  passano gli effetti, le verifiche di sconfitta e le scadenze ordinarie.
  Il sostituto entra al turno seguente con una sola vita rimanente. Pausa,
  seconda morte e assenza di risoluzioni obbligatorie non sono aggirate
  (122, 163, 170, 174–175; decisione rev. 2.58).
- F1 conserva cura, riparazione e limite per slot. F2 aggiunge consumo
  per decifrazione, armeria atomica, bonus per slot e PV proporzionali.
  Mercante spaziale: due lotti per risorsa, un oggetto per slot e rarità
  60/30/10, prezzi e vendite 110–111; armeria comune, scorte finite,
  saldo aggiornato con il trasferimento, autorizzazione del comandante.
  `planetTrade` riceve il registro di spedizione autorevole F3: scelta
  dell'autorità secondo comunicazioni/grado/ordine di ingresso, acquisto e
  vendita per singolo oggetto, lotti nel bottino o nella riserva medica,
  equipaggiamento indossabile e vendibile solo nei casi autorizzati.
  F3 dovrà fornire la sessione e proiettarne i dettagli in modo riservato.
  Rendimento dei depositi 3/2/1 salvo giacimento facile di carburante
  2/1/1 (10–11, 32–36, 107–115, 128, 148, 162, 165, 183).
- Una intercettazione per turno, baseline 20% e peso 50/35/15 tra livelli;
  pool 1/9/81 solo veritieri e utili, registro condiviso a decifrazione.
  Una combinazione cifrata persiste dopo errore o morte; un tentativo per
  indizio/turno e stessa azione operativa di cura/riparazione. I quattro
  generatori/verificatori sono memoria, numeri a differenza costante,
  simboli e ordine logico univoco. Le difficoltà dipendono dalla
  specializzazione; profili numerici e passaggio da visione a risposta
  sono input, senza timer o pesi artificiali per il successo (5, 136–140, 165).
- `checkpoint`, `resumeVoyage` e `setPaused` rispettano il confine
  durevole/tecnico F1. `apply` e `applyF1` sono porte fidate, non API
  telefoniche. Il coordinatore usa lo stesso contatore e la stessa chiave di
  retry delle azioni F1 e applica l'esito della transazione insieme a mappa,
  RNG, denaro, oggetti o indizi. Il chiamante deve già aver autenticato
  la persona e non deve esporre snapshot, semi, risposte o registro
  di spedizione. La pausa blocca le azioni; nessun timer reale in F2.

## Limiti deliberati

Q01–Q06 non risolte. Nessun default per layout o profili/tempi definitivi dei
minigiochi; non si inventano consumo in abbandono o trattamento di un'azione
inutile. Se il livello estratto non possiede indizi utilizzabili ma altri
livelli sì, il motore conserva l'esito e attende la politica autorizzata a
monte, senza riestrarre la stessa intercettazione. Nessuna decisione
sostanziale sostituita dall'automatismo sull'ultimo superstite.

F3/F4 forniscono popolamento dei pianeti e interazioni, esiti vincolanti di
spedizioni ed eventi, decisioni di riparazione straordinaria/protocollo,
debito, recupero del carburante nascosto ed esiti personali. Non sono
simulati o dichiarati funzionanti in gioco. Gli eventuali conflitti di
assegnazione dell'armeria vanno risolti a monte: non si introduce un voto
o una precedenza ludica ulteriore. Il primo ufficiale e il suo sostituto
non acquisiscono nuovi ruoli. Nessun bilanciamento 40/60 attestato.

## Unico collaudo finale

```sh
npm run build
node --test tests/f1-core.test.mjs tests/f2-app.test.mjs
```

Prove sui veri moduli Node con RNG e cataloghi iniettati riproducibili; non
prove di UI, browser, Firebase, durate o partite complete.
