# F6-C – Rapporto per CONTROLLO

Base: `28ae94bf9839b4f4674592d45ab73b85e53041d5`, tree `d60cc092b0a1be1877225834454d3c955d00e322`.
Ramo: `dot/F6-C`. Perimetro: revisioni 2.71–2.72.

- **F6-E01 (154/174).** Il motore fornisce gli identificativi dei partecipanti attesi; le identità di campagna non cambiano. Dichiarazioni di assenza, rientri ed eliminazioni riconfigurano la barriera sotto una sospensione confermata, con nuova generazione e nuove conferme. Le proiezioni private dei terminali rimossi dalla barriera sono cancellate e non ripubblicate; un telefono sostituito perde l'accesso tramite la revoca. Un terminale ancora atteso che si disconnette ferma la partita. Al rientro in una nuova stanza si possono dichiarare le assenze non contestate prima di avviare la sessione; la modifica viene salvata dopo la prima proiezione verificata. Minimo di tre al primo avvio e con assenze; la ripresa con uno o due è ammessa quando sono tutti i superstiti.
- **F6-E02.** Il tablet ferma nuove azioni e timer di gioco quando l'esito non è verificabile. Conserva l'intenzione, verifica sul server proiezioni e ricevuta, e ripubblica soltanto il risultato già calcolato se necessario, dopo aver accertato il predecessore e la generazione valida. Le Rules vincolano ogni nuovo timbro al predecessore: una scrittura tardiva non sovrascrive una proiezione più recente. Il checkpoint riutilizza lo stesso identificativo in caso di incertezza; il ripristino esplicito avvisa della possibile perdita dei progressi non consolidati e riapre solo l'ultimo salvataggio verificato.

## Collaudo mirato

```sh
npm ci
npm run build
npx playwright install chromium
npx firebase emulators:exec --project demo-un-triste-ritorno --only auth,database 'node --test --test-concurrency=1 tests/f0-f5-int.test.mjs tests/f6-roster.test.mjs'
```

**Esito: 2/2 gruppi superati, build e collaudo con uscita 0 (33,6 s per i gruppi).**
- E01: minimo alla creazione, assenza alla ripresa con solo tre telefoni, uscita e rientro nella stessa stanza, stesso telefono e sostituzione con revoca, pausa per disconnessione accidentale, 4→3→2→1 e ripresa da consolidati con uno o due superstiti. Identità persistenti e isolamento delle viste verificati.
- E02: interruzione SDK e perdita dell'esito prima del commit, conferma persa dopo il commit di un comando con ricevuta e di una chiusura di turno. Riallineamento, un solo consumo di carburante e un consolidato per confine. Provato il recupero esplicito, con backup verificato identico all'ultimo consolidato.

Ambiente di prova: Node 22.16.0, Chromium 131 headless, emulatore RTDB 4.11.2 e Auth locale. Le interruzioni di trasporto e gli esiti mancanti sono iniettati nei test; le letture, le scritture, le Rules e IndexedDB non sono simulati. Le seconde morti nei test sono prodotte dal motore con stati di prova deterministici: non costituiscono un collaudo completo dei combattimenti.

Le Rules e il client F6-C vanno valutati insieme. Per una prova usare il tablet e i telefoni della stessa build e aprire una stanza nuova dal consolidato se si riprende una campagna. Nessun test su telefoni fisici o Firebase operativo. Nessuna modifica alle regole di gioco, merge, pubblicazione o costo.
