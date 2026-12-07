# F4-I-PROT · validatore d'indagine isolato

Candidata per CONTROLLO, non integrazione F4. Con Node.js 24, senza installare nulla, da questa cartella:

    node cli.mjs demo 3
    node cli.mjs demo 12 --ipotesi
    node --test validator.test.mjs
    node benchmark.mjs

In alternativa, `node cli.mjs audit modello.json` per enumerare un insieme finito di mondi dichiarati o `node cli.mjs osserva modello.json` per trovare le identità compatibili col transcript ottenuto. L'output è diagnostico privato: non è una schermata di gioco, non va proiettato al comandante in partita. Non accede a rete, Firebase o dati reali. Costi aggiuntivi: zero.

## Modello e limiti

`audit({people,suspects,worlds})` filtra i sospettati per umano presente con almeno un posto disponibile, escludendo chi è effettivamente al comando anche se controlla più posti. `people`: oggetti con `id`, `present`, `posts` con `id`, `available`, `command` (indicatore del posto al comando effettivo, fornito dalla composizione; non decide la gerarchia). `suspects`: ID umani da confrontare. `worlds`: ciascuno definisce `culprit` e `cards` con `speaker,initial,actual,mustLie,canConfess`. `initial` è ciò che l'interrogato dichiara obbligatoriamente, non ciò che è vero; il prototipo controlla che una carta etichettata come falsa abbia valore effettivo diverso. L'input dei mondi resta diagnostico privato.

Per audit, si assume completamento degli interrogatori iniziali dei partecipanti indicati senza rifiuti contrari all'obbligo, e che l'unica ulteriore informazione ottenibile nel dominio finito dichiarato sia la correzione facoltativa delle menzogne previste. Per ogni mondo si enumerano tutti i sottoinsiemi di confessioni ammesse (compreso zero), ignorando ordine e ripetizioni, quindi si raggruppano le trascrizioni uguali e si proiettano le identità colpevoli compatibili. Basta una trascrizione comune a due colpevoli per respingere l'univocità del modello. Per un transcript parziale, `observe` confronta le dichiarazioni effettivamente ottenute, senza assumere come assenti dichiarazioni o confessioni non ancora sentite. `received` contiene solo osservazioni normalizzate dal confine fidato del prototipo: ID `JSON.stringify([speaker,kind,value])`, `recipient`, `audience`, `received`, `kind`. Osservazioni fuori destinatario/visibilità, non ricevute, logiche del motore e altri canali non contano come prova. Non c'è un'autorizzazione di rete nel prototipo: mai accettare tali metadati come attestazione da un telefono ostile. La proiezione e l'output non emettono carte o verità nascoste.

La lista dei mondi è il dominio esplicito, non una generazione completa di qualunque partita. Non c'è un modello semantico libero del parlato né verificatore della completezza delle ipotesi di partenza. Quando la composizione reale riduce gli interrogabili, bisogna costruire e verificare un modello per quella composizione; non riassegnare carte di un'indagine attiva. Caveat: bugie ulteriori, confessioni naturali più articolate e verità il cui accesso non è regolato non sono modellate. Limiti: 4.096 mondi, 12 confessioni opzionali per mondo e 200.000 espansioni; superamento = non esaminabile, mai promozione parziale.

Il caso simmetrico F4-PRE-B produce una trascrizione senza confessioni comune ad A e B per ciascuna dimensione 3…12. Una confessione utile può disambiguare ma non è obbligatoria. L'esempio positivo con testimoni X/Y usa `--ipotesi` per attivare un vincolo **non approvato**: il comandante dovrebbe poter escludere che le due attestazioni specifiche siano entrambe false. Senza il vincolo resta ambiguo, con il vincolo si esclude B esclusivamente nel modello finito; il flag `deployable` resta sempre false, anche nell'esempio positivo. La simulazione non dimostra l'impossibilità di tutti i futuri modelli conformi.

## Decisione per il proprietario (nessuna adozione)

Prima provare a formalizzare, senza nuove regole, quali enunciati iniziali sono sempre ottenibili e per quali il comandante possa dedurre l'affidabilità da dichiarazioni già legittime. Se il futuro catalogo non ha neppure un caso non simmetrico sotto tale contratto, lasciare S03 non estraibile secondo 166. Solo se si desidera sbloccarlo, minima modifica da scegliere: rendere garantita all'interrogatorio una testimonianza iniziale pertinente e riconoscibilmente vincolata al vero; oppure rendere esplicito un limite affidabile e deducibile sulle false attestazioni della stessa compresenza in un modello. Non imporre confessioni, non mostrare carte private e non adottare nessuna opzione qui. Nessuna modifica alle regole 53–56, 166 e 169.H.

Fonti: memoria 2.21 commit 9984e1bbc99afb880ba805a3f284266fad79cdb5; checkpoint 22da2c5b06737d34e219a8519dad941363ed51c4; rapporto F4-PRE-B §5 e regole 53–56, 121, 164, 166, 169.H. Niente F0-D-T, workflow, dipendenze condivise, main o pubblicazione.

## Consolidamento F4-I-PROT-C · ricostruzione esaustiva

L'audit precedente verifica **solo** mondi dichiarati dal chiamante. Il nuovo
`alibis.mjs` li ricostruisce da una grammatica finita e da ciò che è
effettivamente arrivato al comandante. Non consulta carte del motore né
preferisce il colpevole della fixture. La documentazione completa, la prova
dell'ambiguità, i risultati e le decisioni aperte sono in
[`RAPPORTO-C.md`](RAPPORTO-C.md).

    node --test validator.test.mjs alibis.test.mjs
    node cli.mjs ricostruisci
    node cli.mjs ricostruisci --ipotesi
    node cli.mjs campagna
    node benchmark.mjs

`ricostruisci file.json` accetta `{input,evidence}`: `input` contiene
`caseId, people, rooms, suspects` e `evidence` contiene testimonianze
normalizzate `{caseId,speaker,room,with?,kind,recipient,audience,received}`.
Non chiamare il prototipo direttamente con payload di telefono. L'opzione
`--ipotesi` è diagnostica, include carte **sintetiche private** e separa
esplicitamente le interpretazioni condizionali. Nessun input o output integra
una nuova regola o autorizza l'estrazione di S03.
