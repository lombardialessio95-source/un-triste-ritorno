# POST-23 — Diagnosi dei non conclusi

Nell'esplorazione di 8.000 campagne, le fasi dei blocchi senza progresso comprendono Conferma comandante (1.237), Incontro (497), Procedure di bordo (184), Ammutinamento (64). Sono conteggi di fase, **non** conteggi attribuibili alle singole cause sotto. Il campionamento diagnostico è mirato e non rappresentativo; nessuna correzione al motore e nessun esito forzato.

Riproduzione: build del motore della candidata e invocazione di `runCampaign` da `scripts/post23/driver.mjs`, con `skill:'medium', maxTurns:500, maxActions:18000` e parametri in tabella (dotazioni nell'ordine carburante/materiali/scorte). Il driver normale usa solo proiezioni. A fine riproduzione, in una copia diagnostica usa il comando già respinto attraverso l'adattatore locale per osservare la motivazione nativa non riportata nella ricevuta pubblica. Nessuna osservazione interna alimenta decisioni o statistiche.

| Fase | Seed gioco / politica | Giocatori; strategia; dotazione | Turno | Evidenza |
|---|---|---|---:|---|
| Conferma comandante | 1999410858 / 2399498000 | 4; exploratory; 15/15/15 | 17 | Il comando unico **Verifica assenza di conferme** è respinto; nessun controllante disponibile. Rimangono comandante indisponibile e Sicurezza in attesa di sostituzione. La via `continueUnstaffed` accetta solo condizioni più strette, non presenti in questo caso. |
| Incontro | 55061610 / 2104034358 | 3; random; 15/15/15 | 1 | Ritirata generale accettata; un personaggio operativo isolato non riceve spostamento o ritorno. I soli due comandi proiettati (cura/raccolta) sono respinti nativamente come `retreat`. |
| Incontro | 582153611 / 3538664690 | 4; random; 30/15/15 | 2 | Stessa famiglia: ritirata accettata, superstite sulla superficie; raccolta/cura respinte `retreat`. |
| Incontro | 1673470521 / 4099014000 | 4; exploratory; 20/10/20 | 7 | Il round sigillato non offre nuove scelte; «Risolvi i round pronti» è respinto nativamente con `CB-B03` (pool bersagli dipendente dall'ordine; già elencato come questione aperta). |
| Ammutinamento | 985423212 / 3669552479 | 6; random; 15/10/10 | 7 | Dopo l'elezione, titolare indisponibile e supplente operativo; unico comando «Consolida esito» respinto `mutiny-provisional-incumbent-unresolved`. |
| Ammutinamento | 1854299146 / 108156502 | 4; random; 20/10/0 | 14 | Stessa famiglia anche con ruoli accorpati: rifiuto identico. |
| Procedure di bordo | 108492881 / 3260803564 | 6; investigative; 15/15/15 | 10 | «Prosegui: Procedure di bordo» respinto `service-required`; primo ufficiale indisponibile, nessuna scelta sui telefoni. Il percorso della nomina di un supplente per la procedura risulta proiettato solo per equipaggi ridotti in `phoneChoices`. |

Per la ritirata, il motore può registrare la ritirata quando il percorso di ritorno non si risolve, poi negare ulteriori movimenti mentre la proiezione lascia azioni di cura o raccolta che vengono respinte. È una famiglia riprodotta, non una diagnosi di tutti i 497 casi. Anche il rifiuto di un round sigillato è verificato; determinare la policy regolamentare è fuori dallo studio. I casi documentati sono blocchi tra proiezione applicativa e autorità del motore; non si risolvono selezionando altri comandi già proiettati. Le altre istanze e la loro distribuzione di cause restano da accertare.
