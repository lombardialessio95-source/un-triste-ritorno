# POST-A · Rapporto per CONTROLLO

Riferimento: memoria 2.78; ramo `dot/POST-A`, base esatta `e896167138d20ddfec2d359e89b5200a5e2efaf8`.

- **POST-01.** Nella plancia, “Schermo intero” cambia in “Esci dallo schermo intero”. L'interfaccia segue anche le uscite gestite dal browser. Se la funzione è bloccata o non supportata, il gioco resta disponibile.
- **POST-02.** “Condividi invito” apre la condivisione del dispositivo, prova a copiare il link in alternativa, oppure permette di selezionarlo a mano. Il link contiene il solo codice della stanza nel frammento: il telefono deve inviare una richiesta e il tablet continua a verificare il codice personale.
- **POST-03.** La plancia chiede al browser di tenere acceso lo schermo durante la partita, anche in pausa; riprende la richiesta al ritorno in primo piano e la rilascia quando si termina o si lascia la partita. Un avviso spiega cosa fare se non è disponibile. Non può impedire il blocco manuale, l'intervento del sistema o lo spegnimento.
- **POST-04.** Home con “Nuova campagna”, “Riprendi campagna” e “Carica una copia”. Quattro passi: nome, numero, nomi, riepilogo. I codici si mostrano uno alla volta solo su richiesta; a fine consegna si apre la stanza automaticamente. L’elenco indica chi è collegato e chi manca; il pulsante di avvio aspetta i giocatori previsti. La ripresa avviene dal catalogo locale e non chiede identificativi. Le copie si possono scaricare o caricare con conferma per la sostituzione. Gli errori ordinari non mostrano dati tecnici.

Il nome e la data sono metadati facoltativi nel salvataggio schema 4, coperti dal controllo d'integrità e mantenuti ai consolidamenti. Non modificano l'identificativo della campagna e non vengono inviati nelle viste multiplayer. Un vecchio salvataggio senza etichetta resta leggibile e appare come “Campagna senza nome”. Il catalogo legge le copie locali senza ripararle o cancellarle; la ripresa continua a passare per la verifica di autorità già esistente. Rules, motore di gioco, configurazione di rilascio e servizi operativi invariati.

## Collaudo mirato

```sh
npm run build
npx playwright install chromium
npx firebase emulators:exec --project demo-un-triste-ritorno --only auth,database 'node --test --test-concurrency=1 tests/post-a-device.test.mjs tests/post-a-invite.test.mjs tests/post-a-lobby.test.mjs tests/f0-f5-int.test.mjs'
```

**Esito: build positiva e 8/8 gruppi superati** (Node 22.16.0, Chromium 131 headless, IndexedDB reale nel browser, Firebase Auth/RTDB Emulator con Rules di partenza, nessuna richiesta al Firebase operativo). Avvio da plancia con tre e dodici telefoni in contesti distinti. Nel percorso a tre: fine turno, salvataggio, ripresa per nome, riconciliazione dopo perdita simulata della conferma e sostituzione telefono. Nel percorso a dodici: ingresso dal link, rifiuto del codice personale errato, partenza soltanto dopo i collegamenti, copia senza metadati importata e riaperta dal catalogo, larghezza 320 px e pulsanti di almeno 48 px nel menu. Schermo intero Chromium provato in entrata e uscita; condivisione/copia/annullamento e Wake Lock verificati anche con API controllate. 27,08 s di suite, escluso l’avvio degli emulatori.

Nessun costo, merge o deploy. La condivisione nativa e l’effettiva durata dello schermo non sono state misurate su dispositivi fisici.
