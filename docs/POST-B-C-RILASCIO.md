# Un Triste Ritorno · POST-B-C
## Aggiornamento coordinato e ripristino

Da eseguire **solo dopo il via libera di CONTROLLO**. Il ramo candidato è
`dot/POST-B`. L'app attuale e Firebase operativo non sono stati modificati
durante la preparazione. Nessuna copia cloud automatica.

### Prima di iniziare

1. Scegli un momento in cui non si gioca. Sul solito tablet e nello stesso
   browser, arriva alla fine del turno e controlla che il salvataggio sia
   disponibile. In **Opzioni della campagna → Salva una copia** scarica il
   JSON e controlla che sia nei Download. Il file può contenere segreti della
   partita: tienilo privato. Non cancellare i dati del browser e non cambiare
   profilo: il JSON non trasferisce l'identità Firebase del tablet.
2. Annota l'ultimo commit che GitHub Pages ha pubblicato con successo e il
   commit attuale di `main`. Salva in un file anche il testo **effettivamente
   attivo** nella console Firebase, senza presumere che coincida con Git.
3. Controlla che il progetto Firebase sia quello di **Un Triste Ritorno**
   (`un-triste-ritorno-c18a8`), non UNIVERSUM. Deve usare **Realtime
   Database** nella regione Europa occidentale e, in **Authentication →
   Metodi di accesso**, l'accesso **Anonimo** deve essere abilitato. Non
   cambiare piano, progetto, posizione del database o credenziali.

### Quando CONTROLLO dà il via

1. Chiudi la partita sul tablet. Nella console apri **Realtime Database →
   Regole**. Sostituisci tutto con il contenuto del TXT consegnato, non
   aggiungerlo sotto le regole esistenti. Usa **Pubblica** in Firebase e
   verifica che il salvataggio delle regole riesca. Se fallisce, fermati:
   non aggiornare l'app.
2. Integra su `main` soltanto la candidata approvata. Il workflow
   **F7 - Pubblicazione di prova** costruisce la versione e la pubblica su
   Pages; attendi il successo di build e deploy. Fra i due passaggi non
   aprire stanze con una versione mista. Non modificare la configurazione
   Firebase salvata nel codice e non pubblicare l'archivio a mano in parallelo.
3. Chiudi le vecchie schede e riapri dal sito. Riprendi la campagna nel
   browser originale del tablet. Crea e condividi **il nuovo link o QR**
   (i vecchi link di stanza non sono il nuovo invito). Fai entrare un
   telefono, poi gli altri due prima di iniziare. Prova una scelta, porta
   a termine almeno un turno e controlla salvataggio, chiusura e rientro
   con lo stesso link. In **Voce e narrazione → Prova voce** verifica che
   si senta davvero una voce italiana. Prova la singola separatamente.
   Se il tablet segnala un problema, conserva il messaggio esatto; non
   cancellare la campagna per ritentare.

### Se serve tornare indietro

1. Ferma la prova e chiudi le partite; non usare contemporaneamente app e
   Rules di due versioni. Conserva il backup precedente e un'eventuale
   copia privata dei checkpoint più recenti separatamente.
2. Ripristina la versione precedente dell'app con un commit di revert
   su GitHub, senza riscrivere la cronologia. Ripristina in **Realtime
   Database → Regole** la copia presa dalla console prima
   dell'aggiornamento. Tieni chiuse le partite fino a entrambe le conferme,
   incluse build e pubblicazione Pages. Non eliminare dati Firebase,
   database, utenti anonimi o salvataggi locali.
3. Riapri sul browser originale e riprendi dal checkpoint valido. Usa i
   link della versione ripristinata: i nuovi QR/inviti non sono compatibili
   con la vecchia app. Se l'archivio recente non si apre, usa il backup
   già verificato della vecchia versione senza sovrascrivere l'unica copia
   disponibile. Verifica una connessione e la ripresa locale prima di
   riprendere la partita.

Questa procedura è predisposta, non eseguita sul servizio pubblico.

Riferimenti ufficiali: [accesso anonimo Firebase](https://firebase.google.com/docs/auth/web/anonymous-auth)
e [pubblicazione GitHub Pages tramite Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
