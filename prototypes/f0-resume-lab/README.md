# F0-RESUME-LAB · Un triste ritorno

Laboratorio offline e isolato, non integrazione applicativa. Solo fixture sintetiche.
Da ZIP estratto, dalla cartella prototypes/f0-resume-lab, avviare: node server.mjs

Aprire http://127.0.0.1:41672 nel browser. Creare e salvare l'inizio, scaricare il file
separato dei telefoni sintetici, associare tutti, simulare tutte le conferme e riprendere.
Eseguire un'azione, concludere il turno (scrittura IndexedDB), eseguire un'altra azione e
chiudere la scheda. Riaprire stesso indirizzo/profilo, ripristinare, selezionare il file
dei telefoni, associare e riallineare. L'azione successiva al consolidamento non ricompare.
La pausa di rete intenzionale, senza chiudere la scheda, non carica il checkpoint e congela
il timer dimostrativo. La plancia pubblica non mostra dati personali né credenziali.

Il file dei telefoni è un ausilio sintetico del banco, **non** proposta di UX reale; contiene
codici casuali e serve a simulare dispositivi esterni alla RAM del tablet. Il backup della
campagna, diverso e altrettanto privato, è in chiaro e contiene segreti e **verificatori**,
non i codici personali, UID tecnici, epoca, code, ricevute o ticket. Non pubblicare né usare dati reali.
Il checksum è per integrità accidentale, non autenticità/cifratura.

## Provenienza e separazione

Il manifesto provenienza.json riporta commit, tree, blob, percorso originale, hash sorgente
e hash locale. Le due copie immutate (store/fixture) preservano il percorso IndexedDB
originario. Il nuovo schema utr-resume-lab ammette il record REC privato nella stessa
scrittura locale; l'adattatore lab.mjs valida corrispondenza tra campagna, roster,
titolari, controllanti, segreti e verificatori. La copia REC gestisce il solo caso
174 sintetico (eliminazioni definitive già avvenute, partenza con almeno tre);
non implementa morte, successioni o gameplay. Nessun merge degli originali.
L'applicazione resta indipendente da Firebase e non espone endpoint di upload.

## Riproduzione delle prove

Impostare PLAYWRIGHT_MODULE e CHROMIUM_EXECUTABLE con i rispettivi percorsi (se non
disponibili già nel progetto) e DEMO_EVIDENCE con una cartella per le immagini.
Eseguire: node --test browser.test.mjs

I primi gruppi misurano IDB effettivo e il browser reale, con trasporto, timer, comandi,
dispositivi e conferme sintetici. Le iniezioni scrivono solo su archivi effimeri.
Nessuna prova pretende atomicità distribuita, quote Spark, persistenza dopo spegnimento o
cancellazione retroattiva di informazioni già viste su un terminale.

### Banco combinato Auth/RTDB (opzionale)

Con Java 21, Node 24, Playwright/Chromium, Firebase SDK 10.12.2, firebase-tools
13.35.1 (solo modulo Auth) installati **fuori** dal repository e JAR Database
Emulator 4.11.2 già disponibile localmente, impostare NODE_PATH, PLAYWRIGHT_MODULE,
CHROMIUM_EXECUTABLE e UTR_RESUME_DB_JAR (percorso al JAR). Avviare da questa cartella:

    node --require ./emulator/loopback-only.cjs emulator/run-local.mjs

Non usa firebase-tools CLI né accesso in cloud. Si avvia e spegne un progetto
demo separato su 127.0.0.1:19259/19260, con test e Rules propri. I servizi vengono
terminati e si verifica il rilascio delle porte. Il test Node usa --test-force-exit
**dopo** il risultato dei gruppi; non altera failure/timeout. Il primo tentativo
senza questa opzione ha completato le asserzioni e poi mancato la chiusura del worker.
Non condividere output grezzo Java: può mostrare frammenti di token sintetici.
Le prove consegnate sostituiscono i frammenti con un segnaposto.

La UI da sola non usa SDK. Il banco automatico collega il browser a client SDK
distinti in Node e conta soltanto operazioni logiche e listener espliciti, non
i pacchetti di rete. Il vecchio contesto rimane effimero: il banco non dimostra
revoca retroattiva né rimozione globale delle stanze abbandonate. Non distribuire
le Rules del laboratorio. Avvio/chiusura locale adattano lo strumento di banco
del parallelo F0-REC-PROT-C, con progetto, porte e suite indipendenti; non dipendono
dal branch B a runtime.

Gli helper del runner, Auth e guardia loopback provengono dal commit verificato
0687a276fadf0b320894f234a3bbb7ab8f3c9fd8; hash e adattamenti sono nel manifesto.
Il launcher sanifica i propri log. È possibile riprovare l'uscita spontanea del
worker Node impostando UTR_RESUME_FORCE_NODE_EXIT=0; in caso di timeout la run fallisce.

## Consolidamento RESUME-LAB-C

Le copie sorgenti SAV-C e REC-C sono fissate nel manifesto. Lo schema conserva il
formato del laboratorio precedente. Primo salvataggio e import fissano la fotografia
prima delle verifiche asincrone: una fotografia sostituita non autorizza la scrittura.
Dopo validazione/restore e dopo la rilettura di un commit, viene riconfrontata l’intera
fotografia IndexedDB, non la sola generazione. Non espone i codici sintetici in caso
di errore di inizializzazione. Su invalidazione nativa il laboratorio scarta RAM, UID
dimostrativi e accesso alla UI; non tenta di riaprire in automatico. Per la ripresa
operativa, riaprire la pagina e leggere il consolidato. Il controllo non esclude una
seconda autorità viva dopo l’ultima verifica e non rende atomici browser e RTDB.

Le prove browser aggiungono due schede, import concorrente, obsolescenza dopo digest
o rilettura, open nativa bloccata/tardiva, upgrade durante restore, chiusura scheda
durante scrittura e guasti controllati. Nessuna prova di perdita fisica di corrente.

Il ponte REC-C viene esercitato solamente nel banco emulato: il browser valida il
codice usando il verificatore locale, il trasporto scambia il piano sans codice e
verificatore, la sala tecnica nuova riceve la sola proiezione personale. La prima
risposta persa è iniettata; un retry osserva il medesimo esito remoto prima di attivare
la barriera. I due casi di riferimento 3/12 restano distinti dai due nuovi casi del
ponte. Le Rules del nuovo namespace sono sperimentali, non distribuire. I timer
diagnostici non mantengono in vita il processo. In modalità naturale il runner
segnala un timeout come fallimento, anche quando le asserzioni sono verdi.

Il cleanup dei client SDK usa `goOffline`, uscita esplicita dall’account Auth demo
e cancellazione dell’app, anche lungo i percorsi di errore. Non cambia le scadenze
o le procedure di accesso all’applicazione.
