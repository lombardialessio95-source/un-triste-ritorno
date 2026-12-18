# Un triste ritorno · POST-16

Candidata per CONTROLLO: `dot/POST-16`, base main `6c40e3330dbe3bba74ff5ec807d136a64d0bb128` (continuità 2.97).

## Cosa cambia

- **Sbarco.** Prima servivano un comando separato sulla plancia per preparare il pianeta e una conferma poco visibile sul telefono. Ora il dungeon viene preparato all’arrivo; il capitano seleziona i ritratti e conferma **Invia e sbarca**. La mappa compare dopo lo sbarco effettivo, non alla sola generazione. Il selettore rispetta capacità e disponibilità. Il generatore e i permessi ordinari non cambiano.
- **Demo.** Il proprietario parte comandante. I virtuali non possono chiedere ammutinamento, destituirlo o votare contro di lui; rispondono automaticamente dove c’è una scelta supportata, con controllo manuale facoltativo. Non votano al posto del proprietario. La protezione non rende il capitano invulnerabile: la successione per morte o indisponibilità e le vecchie demo con capitano già sostituito restano casi non risolti.
- **Turno e mappa.** La plancia avanza sulle procedure senza scelta (apertura, preparazione del pianeta, round con azioni complete, chiusura), una procedura alla volta, tramite conferme e salvataggi ordinari. Restano manuali le decisioni effettive, compresa la conferma di fine turno. La rotta si sceglie sulla mappa, con conferma esplicita sul dispositivo autorizzato; nessun campo coordinate.
- **Interfaccia.** Plancia in orizzontale entro lo schermo con area centrale e pannello laterale. In verticale rimane lo scorrimento normale dove necessario. Un’indicazione pubblica dice chi deve usare quale dispositivo.
- **Voce.** L’attivazione legge anche la frase pubblica corrente, non solo il prossimo evento. Aggiunti Riascolta e guida per le fasi. Nessun dato privato letto. Il testo resta disponibile; il suono fisico su Chrome Android non è stato verificato.

## Collaudo mirato cumulativo: 14/14

Build riuscita. Chromium 131, Node 24 e Firebase Auth/RTDB Emulator con dati sintetici.

- **Demo:** quattro identità, due compagni automatici, consultazione favorevole, rotta dalla mappa del telefono; selezione del ritratto, sbarco, movimento, raccolta, due round di combattimento, rientro, consolidamento, riapertura dello stesso invito e secondo turno.
- **Singola:** tre turni da interfaccia, spedizione e mappa visibile, combattimento, raccolta, rientro, eventi e ripresa offline. Verificata anche la Modalità prova.
- **Multiplayer ordinario:** tablet e tre telefoni, voti manuali, rotta, sbarco e mappa con il capitano, movimento, rientro e pausa alla disconnessione. Coperti anche invito, rientro e sostituzione in regressione.
- **Voce e privacy:** Chromium con sintesi simulata e test delle callback; nessuna prova udibile su hardware reale. Verificata anche la rappresentazione della sola mappa pubblica.

[Rotta sul telefono](mappa-telefono.webp) · [Dungeon demo allo sbarco](sbarco-demo.webp) · [Dungeon singola](dungeon-singola.webp) · [Dungeon multiplayer](sbarco-multiplayer.webp)

Rules, configurazione Firebase, memoria permanente e main invariati. Nessun merge, pubblicazione o costo aggiuntivo. Resta la prova fisica del proprietario.
