# POST-18 · Equipaggi ridotti e dungeon 2.5D

Candidata: `dot/POST-18`. Base applicativa POST-17: `16024004b82b28bc89a1a3e974065c6b4c562509`. Acquisita senza modifiche la revisione 3.04 di `docs/CONTINUITA.md` da `e16bea3b4602e7f1141769df6bf2812133bd2ca1`. Nessun merge, pubblicazione o intervento su Firebase operativo.

## Equipaggio e salvataggi

- Tre, quattro e cinque persone: una scheda a testa all’avvio, sei professioni coperte una volta. Default: 3 = Comandante/Medico, Primo ufficiale/Sicurezza e Ingegnere/Comunicazioni; 4 = Comandante/Medico e Ingegnere/Comunicazioni con Primo ufficiale e Sicurezza separati; 5 = solo Ingegnere/Comunicazioni accorpati. «Personalizza equipaggio» consente le combinazioni approvate e scambia i nomi senza duplicati. La demo conserva il capitano/medico umano e i due compagni virtuali; da sei in su resta il formato precedente.
- Le competenze appartengono alla stessa scheda, con un corpo, un inventario, una posizione, le due vite del posto, un voto per persona, una sola carica in combattimento e la normale azione operativa. Successione e sostituzione non assegnano le specialità del passato comandante al successore. L’ammutinamento scambia il controllo delle schede intere senza spostare i segreti personali. Il doppio comando richiede due persone distinte.
- Le nuove campagne sono marcate `reduced-v1`; i salvataggi precedenti conservano schede, ruoli e identità, anche quando una persona controllava più personaggi. Nessuna riscrittura o conversione automatica; sono conservati IndexedDB e i confini di salvataggio preesistenti. Rules, configurazione Firebase e dipendenze invariate.

## Dungeon

Stanze più ampie, mappa adattata alla sola zona conosciuta, comandi sovrapposti, inquadratura conservata durante gli aggiornamenti. Spostamento, zoom anche a due dita e centratura sulla squadra. Cinque ambienti distinti per elementi, non solo per colore: avamposto con console, relitto con condotte, laboratorio con capsule, caverne con rocce e rovine con colonne. Corridoi e porte rappresentano solo i collegamenti pubblici; le facce inesplorate restano neutre. Generazione, distribuzione delle risorse e regolamento del dungeon invariati.

### Confronti verificati

La colonna sinistra è stata ricostruita dalla **versione pubblicata 2D POST-16** (`f236e07`; `d962a523` ha lo stesso codice e cambia solo la documentazione), non da POST-17. La seconda è POST-17 (`1602400`), la terza POST-18. Le tre build mostrano lo **stesso stato pubblico della spedizione**, ottenuto dal motore, senza cambiare disposizione, squadra o avanzamento tra colonne. Le immagini non sono mockup.

| Ambiente | Seme | Stanze mostrate / esplorate | Corridoi pubblici | Confronto | POST-18 |
| --- | ---: | ---: | ---: | --- | --- |
| Relitto orbitale | 1 | 6 / 4 | 5 | [Tre versioni](prove/confronto-wreck.webp) | [Immagine](prove/dungeon-wreck.webp) |
| Avamposto | 2 | 7 / 4 | 6 | [Tre versioni](prove/confronto-base.webp) | [Immagine](prove/dungeon-base.webp) |
| Rovine | 3 | 3 / 2 | 2 | [Tre versioni](prove/confronto-ruins.webp) | [Immagine](prove/dungeon-ruins.webp) |

## Collaudo

**81 verifiche riuscite, zero fallite.** Build con Node 22.16.0. **77** verifiche Node/Chromium 131: assegnazioni (tutte e sette), personalizzazione sul tablet, regressione 6/12, caricamento dei salvataggi classici e ridotti, rifiuto di profili ridotti incoerenti, due vite, successione, cambio del secondo a votazione aperta, ammutinamento, abilità, cure, assenze, segreti e flussi locali. Mappe controllate a 1024×768 e 768×1024, verifica assenza di overflow a 360 px, nebbia, percorsi pubblici e mantenimento dello zoom. Con una stanza conosciuta in verticale, la stanza occupa il 92% della larghezza e il 76% dell’altezza dell’area mappa nel campione.

**4** verifiche tramite Chromium, SDK Firebase e Auth/Realtime Database Emulator con le Rules invariate. Demo: plancia, telefono e due compagni con quattro identità distinte; rotta dal tablet, sbarco, combattimento, raccolta, due turni e ripresa autentica del salvataggio. Ordinaria: tre telefoni, conferma riservata al comandante, esplorazione, combattimento, raccolta, rientro e checkpoint. Verificati anche invito, rientro, cambio telefono, revoca del precedente dispositivo, pausa, assenze e prosecuzione con uno o due superstiti. Nessuna richiesta applicativa fuori dai servizi locali durante le prove multiplayer.

**Prove in partita:** [plancia attiva dopo lo sbarco](prove/plancia-demo-dopo-sbarco.webp) · [plancia durante il combattimento](prove/plancia-demo-combattimento.webp) · [esito nominativo delle verifiche](COLLAUDO.txt).

## Limiti

- La resa resta 2.5D vettoriale, più dettagliata della candidata precedente ma non fotorealistica come la reference. Non sono stati verificati dispositivi fisici, prestazioni GPU reali o audio Android/iOS: la prova vocale browser usa sintesi controllata.
- Nel multiplayer ordinario il tablet può indicare la rotta, ma il comandante effettivo conferma dal telefono. In demo la plancia conferma per il capitano reale quando è operativo; se perde il comando, il compagno legittimato si può comandare aprendo il suo telefono virtuale dagli strumenti. La demo non annulla morti o limiti del regolamento.
- Rientro, cambio telefono e deleghe usano i meccanismi esistenti. Il sistema corrente non crea un nuovo posto di campagna a metà partita per un amico in più: il caso richiede il flusso di ampliamento della rosa previsto dal regolamento, non una scissione automatica delle schede. Nessuna modifica alle Rules per aggirarlo.
