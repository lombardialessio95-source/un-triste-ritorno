# POST-19 · Tabellone condiviso e terminali personali

Base: `a69422798910a01ff73229bd8a157c278a2c11e5`, memoria permanente 3.13 (ultime direttive 3.06–3.13). Candidata: `dot/POST-19`. Base Git documentale `7f36a6b`: la revisione 3.14 rinvia F01 a un mandato separato, senza modifiche applicative. Nessun merge, rilascio, costo o intervento sul Firebase operativo.

## Interazioni e privacy

- **Tablet:** selezione del settore e della rotta, lancio autorizzato nel motore, scelta dei ritratti e sbarco, rinforzi richiudibili, selezione della pedina, destinazioni raggiungibili, raccolta, interazioni ambientali pubbliche, attacco, difesa, fuga e rientro. Trascinamento e zoom non inviano comandi. Se le pedine si sovrappongono si può scegliere il personaggio dalla lista. La grafica isometrica e il generatore non sono stati sostituiti.
- **Telefono:** scheda, equipaggiamento, PV degli avversari nella propria stanza, dettagli autorizzati sulle risorse e sugli indizi, messaggi, votazioni, autorizzazioni e minigiochi. Niente mappa della rotta, invio spedizione o duplicati delle azioni aperte sul tablet. Nel Doppio comando la seconda risposta resta personale, solo per il secondo effettivo: nessun salto o consumo anticipato.
- I comandi della plancia passano dal motore autorevole con persona, pedina, fase e azione convalidate; non sono scritti a nome del telefono. Idempotenza e salvataggi seguono lo stesso flusso. Il tavolo vede soltanto dati condivisibili: nessun tipo o quantità dei depositi nella mappa, PV privati, scelte coperte, inventari altrui o dettagli degli indizi segreti.

## Ritardi e disconnessioni

Il passaggio appariva come una pausa anche quando il tablet aveva soltanto una scrittura/conferma in corso; sul telefono bastava una temporanea differenza fra foto pubblica e privata. Ora l'ultima vista valida resta montata mentre i soli comandi sono bloccati, con messaggio di aggiornamento. Un allontanamento reale, una revoca o un cambio di generazione continuano a invalidare la vista privata e richiedono un allineamento fresco. Le ricevute restano riconciliate senza reinvio cieco.

Nella proiezione privata del telefono non viene più duplicata l'intera mappa galattica: nel campione locale la parte pubblica copiata in ogni foto privata passa da circa 47 kB a 29 byte (fase e turno). È una misura del JSON, non una stima delle quote di rete o dei costi. La foto pubblica condivisa rimane separata. Il tablet non ricalcola la superficie della mappa per ogni conferma tecnica; visuale, selezione e zoom restano stabili.

## Comunicazioni e diario

Intercettazione unica per turno: soglia originale 20% invariata. Avvisi per nessun segnale, ricezione, trasmissioni in attesa, successo o errore; voce pubblica discreta senza leggere contenuti privati. Il diario comune mostra gli indizi ordinari decifrati, mentre il telefono conserva il diario personale, i non letti e il riscontro della prova. Quattro interfacce di decifrazione: memoria, numeri, simboli, ordine logico, selezionabili nelle opzioni di creazione; conto alla rovescia quando previsto dalla configurazione, senza inventare nuove durate. La mappa applica soltanto gli indizi comuni decifrati. Gli indizi speciali non condivisi non influiscono su contatore, registro né voce comuni.

## Evidenze e collaudo

**93 verifiche superate, zero fallite.** Build con Node 22.16.0. **86** test Node/Chromium 131: motore, i quattro minigiochi, notifica e diario, vincoli e proiezioni, doppi comandi, zoom, trascinamento, selezione, sovrapposizione delle pedine, equipaggi accorpati e lettura dei vecchi salvataggi.

**7** collaudi attraverso l’interfaccia, con SDK Firebase e Auth/Realtime Database Emulator e Rules di progetto invariate:

- Ordinaria con tre telefoni ed effetto Doppio comando predisposto come dato di prova: scelta della rotta sul tablet, conferma distinta dal telefono autorizzato, invio della squadra, primo movimento toccando la stanza, combattimento, raccolta, rientro e consolidamento del turno. Controllo conservato tra gli aggiornamenti. Demo con telefono controllato dal collaudatore e due compagni virtuali in Chromium: stessa sequenza, due turni e ripresa del salvataggio.
- Intercettazione effettiva nel primo turno di due partite ordinarie con esito negativo (seme 1) e positivo (seme 10), senza passaggio dei tre telefoni a stato di pausa. Decifrazione effettuata dalla scheda dell’addetto, nessuna esposizione della sequenza su altri schermi, candidato escluso nella mappa pubblicata. Sono semi di prova; nessun esito casuale è forzato nell’applicazione.
- Ritardo controllato di 750 ms sulla proiezione privata: scheda autorizzata conservata, comandi chiusi durante l’attesa, nessuna falsa pausa. Perdita reale della presenza emulata: pausa, rimozione della scheda non più autorizzabile e ripresa dopo riallineamento. Verificati anche invito, ritorno, sostituzione del terminale, revoca, assenze e ripresa con superstiti.
- Nelle prove demo concluse non è ricomparso il caso intermittente che obbliga a ricollegare i compagni. Non attribuito alla rete del proprietario, né dichiarato corretto. La causa verificata per il *falso* avviso tecnico è distinta dalla perdita di presenza.

**Schermate della build:** [stanza raggiungibile](prove/plancia-stanza-raggiungibile.webp) · [combattimento sulla plancia](prove/combattimento-sulla-plancia.webp) · [conferma del secondo ufficiale](prove/conferma-personale-doppio-comando.webp) · [decifrazione sul telefono](prove/decifrazione-sul-telefono.webp) · [indizio decifrato sulla plancia](prove/indizio-decifrato-sulla-plancia.webp).

[Risultati per test](COLLAUDO.txt). Per riprodurre le prove: `npm run build`, poi `node --test --test-concurrency=1` con i file di test indicati nel log. Per il gruppo SDK eseguire il comando all’interno di `firebase emulators:exec --project demo-un-triste-ritorno --only auth,database`, con Chromium disponibile per Playwright; le prove browser bloccano le connessioni applicative esterne al banco locale.

## Differenze residue e limiti

- Demo e ordinaria condividono stessi comandi e schermate. Nella demo restano solo i compagni virtuali (ammissione, automazione e controllo manuale), la loro fedeltà e il catalogo dei salvataggi separato. La partita singola locale continua a funzionare senza telefoni. Nessun recupero virtuali dedicato aggiunto: l'intermittenza che richiede ricollegamento manuale non va considerata risolta.
- Le abilità e le interazioni che dipendono da informazioni non pubbliche, ad esempio un terminale cifrato o un oggetto da equipaggiare, restano sul telefono autorizzato. «Interagisci con l'ambiente» non anticipa il contenuto della stanza; se non esiste un meccanismo pubblico adatto il motore non esegue nulla.
- Nessun dispositivo fisico, sospensione hardware o rete mobile reale provati. Sintesi vocale e ritardi controllati sono collaudi locali. Eventi e salvataggi sono coperti da regressioni mirate; non è stata giocata una campagna completa su tutti gli eventi.
