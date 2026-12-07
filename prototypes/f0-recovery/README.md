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
- Auth/RTDB locale: installare, **solo in una cartella temporanea non tracciata**, pacchetti
  `firebase@10.12.2`, `firebase-tools@13.35.1` e usare Java 21. Copiare i due file JSON da
  `emulator/` in una cartella temporanea di esecuzione (così i log restano fuori dal sorgente).
  Da tale cartella:

```sh
NODE_PATH=/cartella-dipendenze/node_modules UTR_REC_DEMO=1 \
/cartella-dipendenze/node_modules/.bin/firebase emulators:exec \
  --only auth,database --project demo-utr-recovery \
  'node --test --test-force-exit /percorso/prototypes/f0-recovery/emulator/sdk.test.mjs'
```

In ambienti con proxy escludere loopback per REST/Auth/WebSocket, incluso HTTP_PROXY per
il client RTDB Node. Non autenticarsi al CLI o collegare alcun progetto remoto. Bootstrap
fixture con credenziale fittizia privilegiata **riservata all'emulatore**; non viene usata
nei controlli Rules sugli account anonimi. I log standard del pacchetto CLI sono distinti dai
report del laboratorio e eventuali warning di messaggio pubblico del CLI non rappresentano
accesso a un progetto operativo.

## Limiti da conservare

- Il bridge Auth/RTDB verifica atomicità e privacy di un *piano già autorizzato*; non è il client
  mobile integrato e non instrada online il codice o il verificatore. Le Rules sperimentali
  assumono il tablet fidato e limitano letture ai percorsi risolti, non provano il comportamento
  di un proprietario con credenziale compromessa. La barriera e i comandi appartengono al modello
  e alla UI, non alla suite RTDB.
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
