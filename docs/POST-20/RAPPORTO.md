# POST-20 · Correzione eventi e verifica di giocabilità

**Aggiornamento:** le verifiche residue sono documentate in [POST-20-C](COLLAUDO-20-C.md). Il seguito qui riportato è il resoconto storico della candidata intermedia.

**Stato: candidata per revisione, non pronta per il rilascio.** Mancano le partite complete di 10 turni in demo con compagni virtuali e multiplayer ordinario con quattro telefoni. Non sono sostituite dai test automatici o dalle partite in singola.

Base pubblicata: `ee643927b004cc9cd5e486c1264681a8e40d6481`, merge POST-19 (#23), [Pages eseguito con successo](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50426403425). Direttiva F01: revisione 3.14 di CONTINUITÀ. Rules, Firebase operativo, salvataggi esistenti, grafica dei dungeon e main invariati. Nessun deploy o costo.

## Perché non si vedeva l’evento

Riprodotto su POST-19, sia con evento automatico sia con evento che richiede risposte. La plancia scambiava «evento estratto» per «evento concluso»: offriva «Concludi evento verificato» anche durante una decisione, quando il motore respingeva il comando. Se l'evento era già risolto, lo stesso comando poteva partire automaticamente e togliere la schermata prima che fosse letta. Inoltre la scheda dipendeva dal diario (che poteva tagliare il messaggio più vecchio) e dall'illustrazione della voce, anziché mostrare titolo, narrazione ed esito come elementi propri. Non servono una disconnessione o i compagni virtuali per riprodurre questo difetto.

Ora la scheda resta visibile fino al tocco su **Prosegui**, che compare solo dopo la risoluzione. Le scelte personali restano sui telefoni, comprese quelle coperte o riservate. Quando è lecito, la plancia riepiloga le alternative in italiano. Testi pubblici e voce riusano il contenuto approvato dove disponibile; le prove non certificano la sintesi su dispositivi fisici. Corrette anche le etichette delle due scelte di S08, l'ambiguità di D08/D09 e le offerte/voti senza personaggio valido di D10/D12. Dal primo turno della campagna si passa direttamente alle procedure successive; le consultazioni ordinarie tornano al secondo turno anche dopo il ripristino.

## Prove attraverso l'interfaccia

- **Eventi, multiplayer ordinario controllato:** Chromium, plancia 1250×850 e tre telefoni 390×844, Auth e Realtime Database locali. Riprodotti dal primo salto **Il debito alieno** (consiglio del primo ufficiale, decisione del capitano, poi esito) e **Un carico alla deriva** (esito automatico). Nessun Prosegui prima delle risposte; entrambi gli esiti visibili per almeno 1,4 secondi e lasciati solo dopo la scelta esplicita. [Log e immagini](prove/). Le immagini documentano la prima versione della nuova scheda, prima dello spostamento del pulsante dentro la scheda stessa.
- **Singola offline:** browser vero, partita dalla creazione alla vittoria al turno 10, con sbarco, combattimento, raccolta, due eventi, scali e ripresa dopo interruzione. Rotta finale deterministica per collaudo; raggiunta con i normali pulsanti. Stato mai scritto da scorciatoie di prova. Seconda campagna separata: sconfitta al turno 10 senza rifornimento, tablet in verticale 768×1024. In quella prova il messaggio di stato vuoto copriva i tocchi sulla mappa: riprodotto e corretto, poi riprovato senza forzare i clic.
- **Catalogo:** [matrice individuale](MATRICE-EVENTI.md): 44 eventi giocabili verificati in scenari controllati del motore; S03 resta disabilitato come previsto. Non equivale a 44 prove browser né a tutte le diramazioni. Il test copre attivazione, almeno una sequenza legale di decisioni per evento ed esito, rifiuto del doppio tiro e delle risposte tardive.
- **Conferme del telefono:** riprodotto a livello del componente un percorso in cui una conferma persa lasciava la scheda in attesa. Ora il telefono controlla la conferma sul server e, se necessario, ripete una volta soltanto per la stessa scheda corrente. Casi simulati con funzioni iniettate: perdita prima/dopo la scrittura, cambio scheda, revoca e diniego. Non certifica la riconnessione di telefoni fisici né dimostra che questo fosse il problema dei virtuali.

## Bloccanti prima del via libera

- **Demo e multiplayer ordinario, partite lunghe:** il controllo di rete ha fermato ulteriori avvii del banco quando la CLI Firebase ha tentato una richiesta esterna. Non è stato aggirato. Non ci sono evidenze di 10 turni consecutivi con compagni virtuali e con quattro telefoni; i due scenari brevi sopra non li sostituiscono.
- Da verificare nelle partite lunghe: continuità con ritardi, disconnessione e rientro, il problema intermittente dei compagni virtuali, e il percorso di interfaccia combinato di successioni, assenze, tradimenti e professioni accorpate. Restano da provare anche hardware, voce effettiva e rete del proprietario. Nessuna causa definitiva attribuita ai compagni virtuali.

## Riproduzione

Node 22.16, Chromium 131. Dopo `npm run build`, usare `node --test tests/post-b-solo.test.mjs tests/post20-phone-ack.test.mjs tests/post20-event-catalogue.test.mjs tests/f4-events.test.mjs`. Per `tests/post20-event-tablet.ui.test.mjs` serve un ambiente Auth/RTDB di test isolato, su localhost, con configurazione demo e nessun accesso ai servizi pubblici. Non usare il Firebase operativo.
