# Un triste ritorno · POST-17

Candidata per CONTROLLO: `dot/POST-17`, base `d962a523a6e026d0245c3d861ea24e28238b438a`, continuità 3.03.

## Consegna

- **Dungeon isometrici 2.5D.** Pavimenti in piastre, pareti in rilievo, porte, corridoi fisici, piccole figure, casse e luci, assemblati da moduli grafici vettoriali. Cinque palette seguono il tema del dungeon. La prospettiva e i materiali riprendono il relitto della reference; la resa è stilizzata, non un'illustrazione fotorealistica. Il gioco proietta soltanto stanze e collegamenti pubblici: niente passaggi per semplice vicinanza o dettagli delle stanze ignote. Zoom, spostamento e centratura non cambiano la partita e la camera si conserva tra i ridisegni e durante lo scontro.
- **Plancia.** Una scena attiva con titolo e guida contestuale. Allo sbarco la mappa prende l'area centrale e la galassia scompare. Risorse e registro dello sbarco, elenco delle stanze, inviti, QR, equipaggio, voce e amministrazione sono in pannelli richiudibili. Pausa e ripristino rimangono indicati senza aprire prima gli strumenti. Le fasi private, per esempio un minigioco individuale, restano sul terminale autorizzato; non vengono rese pubbliche per aggiornare la plancia.
- **Rotta.** Nella demo e in singola si sceglie e si conferma dalla plancia. In demo la plancia propone solo per il posto autenticato del capitano effettivo e riconosciuto nell'epoca corrente. Nel multiplayer ordinario la plancia condivisa permette una preselezione visiva locale; la conferma personale resta sul telefono del comandante effettivo. Il tablet non presume chi lo stia toccando. Doppio comando e altre autorizzazioni non sono aggirati.
- **Lingua e identità.** Azioni, stanze, bersagli, equipaggiamento e risorse hanno diciture italiane al posto dei codici in gioco. Gli ID interni restano invariati. Logo ufficiale, anello orbitale come icona, manifest compatibile con il percorso di GitHub Pages, pulsanti di ritorno e indicatore legato agli stati effettivi. Schermo intero dal menu e ripristino con un tocco quando il browser lo interrompe tra due pagine; nessuna attesa artificiale.

## Prove visive

| Dungeon generato dal gioco | Semenza | Evidenza |
|---|---:|---|
| Relitto orbitale | 1 | [Isometria](prove/dungeon-wreck.webp) · [Prima/dopo](prove/confronto-wreck.webp) |
| Base | 2 | [Isometria](prove/dungeon-base.webp) · [Prima/dopo](prove/confronto-base.webp) |
| Rovine, tablet verticale | 3 | [Isometria](prove/dungeon-ruins.webp) · [Prima/dopo](prove/confronto-ruins.webp) |

I confronti usano gli stessi semi e la stessa progressione della spedizione nella build 2D e nella build 2.5D. Relitto e base mostrano squadre in due stanze diverse. Catture aggiuntive dall'interfaccia giocata: [demo](prove/plancia-demo.webp), [multiplayer](prove/plancia-multiplayer.webp), [singola](prove/partita-singola.webp).

## Collaudo mirato: 16/16

Build riuscita. Chromium 131, Node 24, emulatori Firebase Auth/RTDB con dati sintetici. Verificati: demo con due compagni virtuali e salto da plancia, sbarco e due turni con movimento, combattimento, raccolta, rientro e ripresa; tre turni in singola, isolamento dell'archivio e ripresa offline; multiplayer con tre telefoni, mappa pubblica e conferma autorizzata, sbarco, rientro, pausa, rientro con lo stesso invito e sostituzione. Verificati anche i tre dungeon procedurali, quantità dei corridoi pubblici, stanze ignote, gruppi separati, camera, assenza di scorrimento della pagina nella vista di sbarco negli orientamenti tablet, schermo intero e asset PWA al sottopercorso. Voce verificata con sintesi simulata e fallback.

Non verificati: installazione e audio su hardware reale, fluidità CPU/GPU su specifici tablet, resa fotorealistica della reference e tutte le singole combinazioni di eventi. Il controllo approfondito della riservatezza usa le proiezioni pubbliche, non un ambiente Firebase operativo.

Generatore, salvataggi, Rules e configurazione Firebase intatti. Nessun costo aggiuntivo, merge, pubblicazione o intervento su Firebase operativo.
