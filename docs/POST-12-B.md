# POST-12-B · Demo multiplayer con due compagni virtuali

Base: `50d58da14970c8c26dc976ad181f549adcbe3e53`, continuità 2.91. Ramo `dot/POST-12-B`. L'esperimento WebRTC rimane senza modifiche in `dot/POST-12`.

## Come provarla

1. Compilare con `npm ci` e `npm run build`. Sul banco aprire `/game-tablet.html?demo=1`; l'app su localhost usa esclusivamente gli emulatori Auth e Realtime Database del progetto sintetico.
2. Creare una demo, dare un nome alla campagna e al proprio giocatore. Aprire il QR o il link sul secondo browser, scegliere il proprio nome e premere **Entra**. Sul tablet confermare solo il telefono reale. I due compagni fanno la richiesta e sono confermati automaticamente, attraverso le ammissioni ordinarie.
3. Iniziare la partita. **Rispondi con i compagni** applica una scelta disponibile per compagno: per esempio niente ammutinamento, assenso alla rotta o difesa. Non decide al posto del telefono reale. Se non c'è una scelta predefinita adatta, aprire **Comanda Compagno 1/2** sul tablet: sono le interfacce personali complete, azionate a mano. In caso di connessione persa seguire i normali messaggi di pausa e riallineamento.
4. Si salva all'apertura e a fine turno, non a metà turno. Per riprendere tornare al medesimo browser tablet, scegliere la demo salvata, riaprire lo stesso link sul telefono e riprendere dall'ultimo checkpoint. Usare il profilo originale: una cancellazione dei dati locali rimuove anche questo archivio.

## Separazione

Quattro identità anonime ordinarie, con istanze Firebase nominate e persistenti per ruolo. I due telefoni virtuali sono incorporati nella pagina, non finestre o schede extra. La plancia ammette automaticamente solo gli UID comunicati dai propri frame, corrispondenti ai rispettivi posti e all'invito corrente; nessuna ammissione per semplice nome. Ogni telefono esegue presenza, scelta e ricevuta con le proprie credenziali. Il motore e i vincoli multiplayer non sono modificati. La demo genera campagne e inviti propri e salva in un IndexedDB distinto. Importazione ed esportazione manuali demo non esposte; nessun dato esistente viene cancellato.

La demo richiede rete e accesso anonimo per tutti i dispositivi nella futura prova reale. Il banco locale non prova funzionamento della rete, del browser o del QR su hardware reale. Nessuna modifica alle Rules, alla configurazione operativa, a main o al deploy. Zero servizi a pagamento attivati.

## Collaudo conclusivo

**2/2 gruppi superati**, exit 0. Due processi Chromium 131, Node 24.24 e SDK Firebase con Auth/RTDB Emulator; dati sintetici e traffico di gioco limitato al banco locale. Non è stato simulato il trasporto Firebase.

- Demo: quattro UID distinti verificati, due richieste automatiche dalla plancia e una conferma per il telefono, QR generato, consultazione manuale e rapida dei compagni, rotta scelta dal telefono, due turni consolidati, chiusura e riapertura dal checkpoint con gli stessi UID, nuova stanza e stesso invito. Il catalogo ordinario non mostra la demo.
- Regressione ordinaria: apertura e nuovo tentativo, tre telefoni, invito riutilizzato, sostituzione del telefono e rotazione dell'invito.
- Non collaudati: scansione su dispositivi fisici, partita completa con tutti gli eventi, bilanciamento e comportamento del servizio operativo. La risposta rapida non sceglie in tutte le situazioni; resta il controllo manuale. Le due modalità precedenti sono conservate in attesa della prova con tablet e telefono reali.

Riproduzione dopo la compilazione:

```sh
npx --no-install firebase emulators:exec --project demo-un-triste-ritorno --only auth,database 'node --test --test-concurrency=1 tests/post-12-b.test.mjs tests/post-b-lobby.test.mjs'
```

Usare il Chromium di Playwright o impostare `CHROMIUM_EXECUTABLE` al proprio Chromium. `database.rules.json` è byte per byte uguale alla base: SHA-256 `6bbdc3ec19597df8d0b5e842153f0e677bc39c467a180630096dc28c0657ffd3`.
