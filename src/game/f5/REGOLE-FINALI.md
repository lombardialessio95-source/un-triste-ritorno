# Regole finali · rev. 2.67

Candidata DOT di partenza: `97fd4d4ddde44707bb084234c5a4282215138996`.
Nessun cambiamento a F0, Firebase, Rules o al ramo di ORDINARIA. S03 resta
non estraibile; questo non riapre le altre decisioni approvate.

| N. | Applicazione |
|---|---|
| 1–2 | Parità militari e contese per lo stesso ruolo risolte con voto dei giocatori idonei. Prima restano valide le precedenze di sostituzione; ogni interessato sceglie nel proprio terminale. |
| 3–6 | Eliminazione sui posti definitivi, restituzione delle deleghe; trasferimento definitivo aggiorna il titolare, non i segreti. Pratiche amministrative contestate a maggioranza dei presenti. Promozione definitiva con oggetti legittimi e morti preservati, PV proporzionali se il massimo cambia, incarico precedente vacante. |
| 7–10 | Decisione diretta dove un solo umano può legittimamente decidere; nessun voto fittizio o surrogato per due parti. Soglie sociali per persone, fisiche per personaggi. S03 escluso. Usurpatore solo con comando definitivo all'arrivo vincente. |
| 11–13 | Ritirata cancella il round aperto, non il round sigillato; ultimo attacco di fuga conservato, niente percorso inventato. Cure contese al PV percentuale più basso; abilità non applicata non consumata, statistiche effettive e rinforzi dal round dopo. |
| 14–16 | Nuove campagne: 473 pianeti, 219 eventi, 36 mercanti sulle 728 celle non Terra, mescolate globalmente. Precisione indizio inutilizzabile: nuova estrazione sui livelli utili con i pesi esistenti; nessun indizio se il pool è vuoto. Abbandono dopo apertura consuma il tentativo. Timer distinti per tipo/difficoltà quando il profilo li fornisce: conteggio solo di tempo attivo; il gate nega tick durante pausa. |
| 17–19 | Cure e riparazioni a pieno valore respinte senza consumo; contese degli oggetti assegnati nel turno richiedono decisione del comandante. Ingresso fuori denominatore, sorteggio solo fra contenuti compatibili, depositi condivisi monouso. La rinuncia non annulla l'arrivo; proiezioni pubbliche generiche, dettagli nuovi riservati al telefono avente diritto. |
| 20–21 | Tabelle di riferimento già elaborate, senza pilotare il 40/60. Asset e narrazione già disponibili riutilizzati nella candidata; nessuna rifinitura artistica imposta per la prova. |

## Limiti concretamente residui

Tempi esatti dei minigiochi non approvati: il profilo locale rimane senza
numeri predefiniti e non avvia un timer arbitrario. I test forniscono profili
sintetici distinti per esercitare pausa, transizione, timeout e consumo.
La porta `advancePuzzleClock(elapsedMs)` è del tablet e va alimentata
esclusivamente dal suo orologio monotono attivo; mai dal client telefono.
Nessun esito dato d'ufficio quando la votazione resta in parità, quando un
assente non ha espresso una scelta valida o quando manca una via di fuga
già nota. Restano le condizioni e soglie specifiche dei singoli eventi.

## Raccordo

Delta da acquisire sulla candidata ORDINARIA `4fca0327`, previa verifica di
CONTROLLO. Le chiamate F0 e i metodi già usati da `SessionMotor` restano
compatibili. Nuove scelte per telefoni sono ID di `phoneChoices` con
revisioni già controllate; non si trasmettono voti o decisioni private alla
plancia. Le pratiche amministrative strutturate e l'orologio, se configurato,
sono nuove porte del tablet da abilitare nell'adattatore di ORDINARIA; non
sono comandi telefonici. Il formato di campagna conserva campi aggiuntivi
opzionali, senza riassegnare id o destinazione di un checkpoint esistente.
Una campagna già salvata mantiene la sua galassia, anche se precedente alle quote.

`npm run build`, poi `node --test tests/f1-core.test.mjs tests/f2-app.test.mjs tests/f3-*.test.mjs tests/f4-*.test.mjs tests/f5-local.test.mjs tests/rules-final.test.mjs`.
Nessun costo, merge o pubblicazione.

### Esito verificato

Node 22.16.0, build completa e **59/59 gruppi** superati, incluso il
percorso locale reale in Chromium. Provata anche, in una copia temporanea
senza merge o cambio di ref, la sovrapposizione del delta alla candidata
ORDINARIA `4fca0327`: nessun conflitto nel file condiviso e verifica
TypeScript riuscita. Non è una nuova prova multiplayer a tre dispositivi.
