# Un triste ritorno · Candidata locale cumulativa F3–F5

Base F2 `95ea9b8769bf9528e4579ad738a9a7fb9cab2f1b`, memoria rev. 2.60
(blob `878a287ffb57f49859b387b228e2ee3613b75f1a`). Nessuna modifica a F0,
Rules, workflow, dipendenze o pagine operative esistenti.

## Avvio

Usare la toolchain esistente del repository (Node 22, dipendenze dal lockfile):

```sh
npm ci
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Aprire `http://127.0.0.1:8080/local-game/index.html`. Assegnare i posti e
avviare la partita. La plancia procede tra le fasi tecniche; le scelte di
comando, i voti, la composizione della spedizione e le azioni dei personaggi
si eseguono dal terminale corrispondente. La scelta del terminale è locale e
non costituisce autenticazione. Non usare questo percorso in presenza di
segreti reali condividendo browser, cronologia, DevTools o profilo; non è
multiplayer tra dispositivi. Per una prova riproducibile, la configurazione
locale usa RNG e layout di test espliciti, statistiche indicative e profili
minigioco iniettati, non decisioni sul bilanciamento.

## Contenuto e limiti

- **F3:** pianeti, mappe ordinarie/speciali, cinque temi, passaggi sicuri,
  giacimenti, movimento, raccolta, squadra fino a quattro, mercanti a
  terra, bottino, riserva medica, ritorni e equipaggiamenti. Combattimenti
  indipendenti per stanza con abilità, rinforzi, fuga, ritirata, danni
  persistenti, morte collegata al posto del personaggio e recupero oggetti.
  I casi DU/CB non definiti restano guardati: per esempio la ritirata non
  presume un passaggio sicuro da una stanza ostile e cure concorrenti senza
  criterio approvato non assegnano priorità.
- **F4:** catalogo nominale dei 45 eventi approvati, riduttori per effetti
  automatici, decisioni e durata, procedure di voto e ammutinamento, ruoli
  e obiettivi riservati, accusa unica, riserva e recupero del carburante
  nascosto. **S03 non estraibile**: manca un modello investigativo con
  soluzione unica dimostrabile dagli indizi davvero ottenibili. Le procedure
  dipendenti da Q01–Q06 (es. parte della successione militare definitiva),
  da attori/attestazioni mancanti o da effetti non risolti non vengono
  surrogate. Le 45 voci non equivalgono a 45 scenari integrati collaudati.
- **F5:** un solo coordinatore applicativo per turno, RNG e ricevute.
  Componenti visivi dal commit `b6d3ffd758e0837a4a1e9bca490ce893873ce970`.
  Narratore e catalogo originali e 51 illustrazioni provvisorie da
  `6297a34aea66d95bc3082c76e463ad48d8484979`, guida HTML/JS/CSS e matrice da
  `c6d7e77915c4fb6dec481495c283551005172266`. Immagini/eventi e
  guida sono locali. La voce italiana locale è facoltativa, solo plancia,
  con gesto dell'utente e testo alternativo. Non si narrano argomenti
  riservati. Il browser headless non certifica la voce su un dispositivo.
  La demo guidata dal browser è un ingresso nei moduli stessi, non un
  motore alternativo; qui non ci sono salvataggio su disco, sessione F0,
  autenticazione o test su dispositivi fisici.

## Collaudo cumulativo

```sh
npm run build
node --test tests/f1-core.test.mjs tests/f2-app.test.mjs tests/f3-*.test.mjs tests/f4-*.test.mjs tests/f5-local.test.mjs
```

32/32 gruppi in Node 22.16, incluso Chromium reale (headless):
creazione, passaggio fra plancia e telefoni, voti, rotta, spedizione,
pausa, rientro e conferma, fine turno, successiva estrazione evento
e risorse locali. Le prove F3 verificano 85 semi e quelle F4 sono
mirate ai contratti, non a ogni combinazione dei 45 eventi. Nessun merge,
deploy, modifica Firebase operativo o costo aggiuntivo.

### Delta di completamento · revisione 2.63

Il ramo `dot/F3-F5-completamento` parte da `d0792f8`. L'avvio resta
`/local-game/index.html`. La mappa galattica non occupa più la plancia
durante spedizione, combattimento o voto. Il tablet può accorpare solo i
passaggi tecnici senza scelta; resta fermo sulle conferme e procedure
effettive. Collegati cura mirata, deposito in armeria, commercio a terra
dalla plancia del comandante quando le comunicazioni lo permettono e
vendite per oggetto/bottino espliciti. L'interfaccia conserva le guardie
dei riduttori.

Usati gli asset già inventariati (78 asset complessivi, provvisori):
ritratti, introduzione, immagini conclusive, temi, icone e illustrazioni
degli eventi. Il narratore riusa i testi approvati quando i campi reali
sono disponibili; legge anche i riepiloghi già pubblici del motore senza
dati fittizi. Solo plancia, voce locale attivata da gesto, volume,
velocità, salto, arresto e ripetizione. La funzione è facoltativa:
Chromium headless verifica l'accesso ai file e il fallback testuale,
non una voce fisica.

`DECISIONI-PROPRIETARIO.md` è l'unico elenco prioritario di decisioni.
Il raccordo multiplayer non è nel perimetro. S03 continua a non essere
estraibile; nessuna alternativa è stata approvata automaticamente.
