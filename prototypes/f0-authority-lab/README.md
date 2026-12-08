# F0-AUTHORITY-LAB · Un triste ritorno

Banco indipendente con dati sintetici. Non integra F0-E o Firebase.
Richiede un browser con Web Locks, IndexedDB e contesto sicuro su localhost.

## Avvio

Dalla cartella `prototypes/f0-authority-lab`, eseguire `node server.mjs`.
Aprire `http://127.0.0.1:41673` in due schede dello stesso contesto browser.
Acquisire l'autorità in una scheda; l'altra riceve `CONTENDED`. Applicare
l'operazione, pubblicarla nel simulatore, confermarla, consolidare e
ripristinare. Dopo il rilascio o la chiusura, l'altra può acquisire.
Se c'è un esito pendente, deve prima pubblicare/confermare lo stesso ID.
Non azzerare la memoria del browser come normale procedura di recupero.

## Prove

Node 24 con WebSocket e Chromium funzionante: `node --test browser.test.mjs`.
Impostare `CHROMIUM_EXECUTABLE` se il binario non è `chromium`,
`AUTHORITY_SCREENSHOT` per salvare lo screenshot. Il test avvia soltanto
un server statico locale e Chromium effimero con debugger su loopback.
Il runner usa `--no-sandbox` per il contenitore: serve solo i file sintetici
locali; non utilizzarlo per aprire siti arbitrari.

## Modello e limiti

- Il Web Lock esclusivo dura quanto l'autorità locale e non si sottrae per
  timeout. Acquisizione non in attesa, chiusura sicura se l'API manca.
- IndexedDB incrementa una generazione (`fence`) sotto lock. I confini di
  scrittura confrontano titolare, generazione ed epoca nella transazione,
  oltre al controllo della validità del ticket in memoria.
- L'effetto e il risultato del generatore dimostrativo sono registrati una
  sola volta per epoca e ID. Un ID duplice non applica effetti una seconda
  volta. Un esito incerto impedisce la prossima operazione, il salvataggio e
  il ripristino; occorre una prova positiva coincidente nel simulatore.
- Il confine di pubblicazione è una transazione separata ma nella **stessa**
  IndexedDB: simula il predicato remoto, non ne dimostra la disponibilità,
  atomicità, autenticazione o il comportamento di RTDB. Per una pubblicazione
  reale il destinatario deve confrontare un fence autorevole al commit; un
  controllo soltanto prima dell'invio non basta.
- Il journal persistente e la coda singola fanno parte soltanto del banco:
  i record tecnici dimostrativi non aggiungono checkpoint applicativi.
  Il consolidato sintetico separato si aggiorna con l'azione esplicita di
  fine turno e ripristino/importazione. Non definisce formato o policy finali.
- La modalità transazionale `strict` è una richiesta di durabilità, non una
  garanzia dopo guasti fisici; non sono testate troncature o crash del browser
  completo, località diverse, iframe partizionati, Safari/mobile o hardware.
- Browser, profili, origini o partizioni non condivise non sono protetti da
  questo Web Lock. Non è una barriera contro codice che possa alterare la
  stessa IndexedDB. Nessun accesso a Firebase, nessun nuovo servizio.

Riferimenti: [Web Locks](https://www.w3.org/TR/web-locks/) e
[IndexedDB](https://www.w3.org/TR/IndexedDB/).
