# POST-12 · Demo tablet e telefono · verifica per CONTROLLO

Base: `88d56e3d33337b9212bb174af7697f2417a58f96`, continuità 2.90.
Ramo dedicato `dot/POST-12`. Non integrare o pubblicare come sostituzione delle modalità attuali.

## Fattibilità

Il nuovo avvio ordinario richiede tre giocatori in `SessionCoordinator.begin` e nelle Rules RTDB. Le eccezioni riservate alla vera continuazione/riorganizzazione non sono usate. Non sono state create identità virtuali in Firebase né alterate presenze. Rules, configurazione e percorsi multiplayer ordinari sono invariati (nessuna chiamata alla produzione).

La candidata sperimenta un [canale diretto WebRTC](https://www.w3.org/TR/webrtc/) senza STUN, TURN o server aggiuntivi. La pagina tablet è `local-game/demo.html`: aprire in HTTPS, creare/riprendere la Demo, generare il QR/link, aprirlo sul telefono, riportare al tablet il codice di risposta. Per il rientro dopo chiusura del tablet serve un nuovo invito. Entrambi devono permettere il traffico diretto sulla stessa Wi-Fi; reti ospiti o isolate possono impedirlo. Non condividere i codici fuori dalla prova. Il pulsante di ritorno al menu non tocca la campagna normale.

Il tablet usa il motore ordinario con tre posti, senza tre persone. Assegna un posto al telefono; sul tablet si può interpretare qualsiasi compagno, rispondere manualmente, simulare le risposte mancanti nelle consultazioni/voti amministrativi e difendere nei round, oppure far avanzare il timer di decifrazione manualmente. Il telefono riceve soltanto la vista del posto scelto, non lo stato completo. Restano i vincoli del motore; non c'è una scorciatoia universale per qualunque evento o parità. Salvataggio Demo in archivio IndexedDB separato, iniziale, fine turno ed esito finale; non recupera il lavoro fatto a metà turno.

## Collaudo mirato

Build completa riuscita. Due verifiche superate: soglia ordinaria di tre giocatori; prova in due processi Chromium con trasporto simulato, due turni, scelta e conferma dal telefono, pausa, ripresa e nuovo abbinamento. Solo la Demo ha scritto in IndexedDB. Nessuna richiesta HTTP a servizi esterni.

Con WebRTC **reale**, i due processi Chromium usati nella prova non hanno fornito candidati ICE utilizzabili nel banco: invito/risposta non hanno aperto il canale. Questo non prova un guasto sulla Wi-Fi del proprietario, né dimostra che lì funzionerà. Nessuna prova fisica. Per questo **Partita singola e Modalità prova restano accessibili sia nel menu sia dai vecchi indirizzi**; non sono stati cancellati o migrati salvataggi.

Riproduzione in locale: `npm run build` poi `CHROMIUM_EXECUTABLE=/percorso/chromium node --test tests/post-12.test.mjs`. Impostare anche `POST12_REAL_RTC=1` per provare il canale WebRTC anziché il trasporto simulato. Il banco riusa due processi browser sulla stessa macchina; non è il collaudo di due dispositivi.

## Alternative

1. **Raccomandata:** collaudare la pagina sperimentale in ambiente di prova, su tablet e telefono fisici sulla stessa rete Wi-Fi non isolata. Se la connessione, un turno e il rientro riescono, decidere separatamente la sostituzione dei due accessi precedenti.
2. **Se il collegamento diretto non funziona:** piccolo relay sulla LAN, ospitato su un computer della rete, senza Firebase. Riduce i passaggi di abbinamento ma richiede accendere un terzo dispositivo; non implementato.
3. **Se si vuole solo tablet e telefono anche su reti isolate:** serve un servizio di collegamento compatibile o una nuova decisione di CONTROLLO. Non cambiare Firebase per aggirare il minimo ordinario e non rimuovere le modalità attuali.

Nessun costo, merge, pubblicazione o modifica Firebase.
