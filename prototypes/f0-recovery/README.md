# F0-REC-PROT — Laboratorio isolato, non applicativo

Solo dati sintetici e una singola autorità fidata per il gioco. Non è integrato in F0-D-C2,
non modifica le Rules operative e non contiene URL o credenziali operative.
Non installa dipendenze nell'albero del progetto. Non pubblicare né usare dati reali.

## Avvio

Con Python 3, da questa cartella:

```sh
python3 -m http.server 8760 --bind 127.0.0.1
```

Aprire `http://127.0.0.1:8760/` (origine loopback sicura per Web Crypto).
Consolidare il comando fittizio, simulare la caduta del telefono, abbinare il sostituto e
usare il pulsante che consegna un codice sintetico senza visualizzarlo. Verificare che il
vecchio telefono perda accesso e che il nuovo mantenga il posto; allineare i partecipanti
prima di riprendere. In alternativa provare un codice errato nel campo riservato. La plancia
non ha accesso alle proiezioni personali. Il pulsante della ricevuta ritardata consente di
completare una lettura iniziata prima della revoca: il risultato non ricompare. Nel riavvio a
freddo tutta la RAM tardo-turno è sostituita dal checkpoint locale dimostrativo; recuperare i
posti uno alla volta prima di riallineare. I codici sono random sintetici, esclusivamente
nella fixture locale e non appaiono in testo, URL, log o rete.

## Prove

- Node moderno con Web Crypto: `node --test model.test.mjs`.
- Dopo avere installato Playwright e Chromium in un percorso separato: `NODE_PATH=/percorso/node_modules CHROMIUM=/percorso/chromium node --test browser.test.mjs`. Impostare anche `UTR_REC_EVIDENCE` a una cartella separata per salvare screenshot.
- **Auth/RTDB collegati e verifica del ciclo di vita**, con `firebase@10.12.2`, modulo Auth di
  `firebase-tools@13.35.1` e Java 21 + JAR ufficiale `firebase-database-emulator-v4.11.2.jar`.
  Preparare queste dipendenze in una cartella separata; niente login al CLI, niente progetto
  remoto, niente installazione nel repository. Verificare che siano libere 19159–19162.

```sh
NODE_PATH=/cartella-dipendenze/node_modules \
UTR_REC_DB_JAR=/cartella-emulatore/firebase-database-emulator-v4.11.2.jar \
UTR_REC_FORCE_NODE_EXIT=1 node emulator/run-local.mjs
```

Questo runner avvia Auth e RTDB separatamente riconoscendo le sole destinazioni loopback,
carica le sole Rules sperimentali e propaga la riuscita/fallimento del processo Node. Riporta
exit e residui dei gruppi di processi e verifica che le quattro porte siano di nuovo libere.
Il log può contenere i dinieghi attesi dei controlli; i frammenti di credenziale demo sono
oscurati. Il runner non esegue né modifica il wrapper `emulators:exec`.
`UTR_REC_FORCE_NODE_EXIT=1` abilita l'opzione nativa Node **dopo** il risultato dei test:
la modalità senza questa opzione è diagnostica, può non terminare entro la soglia per
risorse interne del SDK/test runner e non è considerata positiva se scatta il timeout.
Il registro distingue i listener esplicitamente sottoscritti e rimossi dal banco dalle
risorse interne non attribuite del processo SDK.

`connected.test.mjs` aziona il flusso collegato, senza riprodurre le istruzioni della UI:
il modello tablet verifica il codice Web Crypto locale, emette un permesso effimero e
passa solo il piano sanificato al trasporto SDK. Il tablet verifica il commit da RTDB;
i client Auth anonimi rileggono ciascuno la propria proiezione e la revisione pubblica,
poi il modello raccoglie conferme e riprende soltanto alla barriera attuale. Le due
vetrine (browser autonoma, scenario SDK collegato) restano ingressi distinti. La perdita
della risposta è iniettata nel bridge dopo commit osservato, non da una rete reale.
Il seed con credenziale fittizia privilegiata è riservato all'emulatore, non è usato
nei controlli Rules sugli account anonimi.

## Limiti da conservare

- Il bridge Auth/RTDB riceve il piano soltanto dopo autorizzazione locale; non è il client
  mobile integrato e non instrada online il codice o il verificatore. Le Rules sperimentali
  assumono il tablet fidato e limitano letture ai percorsi risolti, non provano il comportamento
  di un proprietario con credenziale compromessa. La barriera collegata usa letture RTDB reali,
  ma non un protocollo applicativo di presenza o comandi di gioco su rete reale.
- L'hash SHA-256 del checkpoint rileva corruzione accidentale, non autenticità o cifratura.
  Il prototipo B non salva su disco. Le verifiche di storage/IndexedDB sono un incarico separato.
  Una nuova stanza ed epoca non revocano da sole una stanza vecchia non controllabile.
- Non è possibile cancellare dati già arrivati su un terminale prima della revoca. Non si può
  dedurre la revoca da un listener RTDB: servono evidenza credibile, invalidazione locale e guardia
  post-asinc., non risoluzione basata sulla cache o su un evento da solo.
- Modalità definitiva di consegna privata, smarrimento/rotazione del codice, limiti dei tentativi,
  persistenza, retention dei registri e cleanup della stanza vecchia richiedono un mandato separato.
- Riferimenti: [Web Cryptography API](https://www.w3.org/TR/WebCryptoAPI/),
  [Transazioni RTDB](https://firebase.google.com/docs/database/web/read-and-write#save_data_as_transactions),
  [Rules RTDB](https://firebase.google.com/docs/database/security),
  [emulatore RTDB](https://firebase.google.com/docs/emulator-suite/connect_rtdb).
