# POST-B · candidata per CONTROLLO

Base applicativa `004e43fa`; genitore documentale rev. 2.88 `a2117e9` (solo `docs/CONTINUITA.md` rispetto alla base). Lavoro isolato su `dot/POST-B`. Nessun merge, rilascio, costo o accesso a Firebase operativo.

| Punto | Modifica |
|---|---|
| POST-09 | L’apertura separa accesso al servizio, controllo locale, conferma remota della campagna, stanza e invito. Le indicazioni non mostrano credenziali. Il link non viene mostrato prima del riscontro dal server; in caso di errore si può riprovare dalla campagna salvata. Il guasto della versione pubblicata sui dispositivi del proprietario non è stato identificato con certezza. |
| POST-07 | Link stabile per campagna, QR calcolato sul tablet senza servizi esterni, selezione del nome sul telefono e conferma esplicita sul tablet. Alla riapertura, il tablet ricorda l'abbinamento fra l'identità anonima del browser e il posto già confermato. I telefoni diversi richiedono conferma; il subentro revoca il membro precedente. Il link è un invito, non un'autorizzazione a giocare. Prima della conferma il telefono vede solo elenco dell'equipaggio necessario a scegliere, identificativi tecnici della stanza e la propria richiesta. |
| POST-08 | Pulsante **Prova voce** e comando separato di attivazione. Pubblica solo la narrazione già confermata; nessuna vista privata. Caricamento asincrono delle voci con fallback testuale; preferisce italiano locale, eventuale voce italiana online solo su esplicito consenso. |
| POST-10 | Rifiuti senza effetto non fanno ripubblicare la vista a tutti. Restano controllo su epoca, generazione, revisione, scelta, ricevute, partecipanti e salvataggi. La copia cloud automatica non è attivata: verifiche sul recupero del proprietario, isolamento e Spark ancora necessarie. Dettagli in [POST-B-SINCRO](POST-B-SINCRO.md). |
| POST-11 | **Partita singola** separata da **Modalità prova**. Un solo personaggio selezionabile, nessuna IA, codice o Firebase. Motore ordinario con adattamenti locali per i passaggi che richiedono più persone. Un salvataggio per profilo browser, iniziale, a fine turno e finale; nessun recupero delle mosse a metà turno. Per l'avvio offline dopo la prima apertura online, riaprire o salvare nei preferiti la pagina Partita singola. Non è stato collaudato il bilanciamento di una campagna completa. |

## Rilascio da coordinare, non eseguito

1. Conservare una copia privata del salvataggio e delle Rules attuali. Controllare le Rules **Realtime Database**, non Firestore.
2. Le nuove Rules di questo ramo aggiungono `campaignInvites` e la richiesta associata al posto; non vanno applicate da sole come tentativo di correggere la versione pubblica. App e Rules sono da coordinare dopo l'approvazione di CONTROLLO. I link precedenti di stanza vanno sostituiti una volta con il nuovo link di campagna.
3. Provare su un tablet e tre telefoni reali: aprire o riprendere una campagna, condividere il link, verificare conferma, chiusura e rientro con lo stesso link; verificare anche una voce italiana udibile. I test Chromium in emulazione non dimostrano che Auth, Rules o voci del dispositivo reale siano configurati.
4. Per il rollback, ripristinare insieme versione app e Rules precedenti. Il vecchio client non riconosce il nuovo formato degli inviti. Conservare il browser/profilo del tablet originale: il backup JSON resta compatibile, ma non trasferisce l'identità Firebase del proprietario né gli abbinamenti locali. Non condividere il backup come invito.
5. Il QR usa qrcode-generator 1.4.4 (MIT), incluso localmente, senza CDN. Il QR contiene il link, non il salvataggio, i codici precedenti o altri segreti.

## Collaudo eseguito

`npm run build` con Node 22.16.0. Un giro cumulativo finale: **17/17**, exit 0, con Chromium 131 e Firebase Auth/Realtime Database Emulator dove necessario. Guasto di rete iniettato durante la prima apertura: nessun invito prematuro, stessa campagna conservata e poi aperta. Provati secondo host nello stesso profilo, tre telefoni simulati, riconoscimento su nuova epoca con lo stesso link, sostituzione/revoca, rotazione del link e QR presente. Regressione con dodici telefoni e importazione/riapertura backup legacy. Provati pausa, voto, perdita di conferma prima e dopo scrittura, salvataggio e ripristino (anche trasferimento amministrativo). Narratore provato con sintesi simulata e testo confermato, non con audio di un tablet reale. Solo: battaglia, raccolta, quattro minigiochi e riapertura a rete disattivata. Il giro precedente ha fatto emergere problemi nel test di navigazione e nel messaggio di revoca; il giro finale verifica anche la chiusura della vista del dispositivo revocato.

Riproduzione, con emulatore demo e browser installato:

```sh
npm run build
npx --no-install firebase emulators:exec --project demo-un-triste-ritorno --only auth,database 'node --test --test-concurrency=1 tests/post-b-lobby.test.mjs tests/f0-f5-int.test.mjs tests/post-a-lobby.test.mjs tests/phone-fullscreen.test.mjs tests/post-b-sync.test.mjs tests/post-b-solo.test.mjs tests/post-b-voice.test.mjs tests/post-a-invite.test.mjs tests/f5-local.test.mjs'
```
