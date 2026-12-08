# F5 UI applicativa

Componenti DOM TypeScript per plancia e telefono. Provenienza: prototipo
`dot/F5-PRE-A-ui` a `419dcc2f75291ad0b9a17fd671aa5f6d804a531e`.
Ripresi da `main.js` pannelli, mappa a nove settori, griglia scorribile e
indicatori, scheda, stati di sessione e comandi a scelta. Tavolozza, griglie,
illustrazione astratta e stile delle stanze derivano da `ui.css`: CSS confinato a
`.utr-f5`, esportato in TS così la build esistente lo compila senza nuove copie.

Come usare, solo dopo aver collegato i propri adattatori:

```ts
import { mountTablet, type TabletScreen } from './ui/f5/index.js';
const view = mountTablet(element);
view.update(proiezionePubblica, { onSector: selezionaSettore });
view.dispose();
```

`mountPhone` usa un contratto separato `PhoneScreen` con la sola proiezione
autorizzata del destinatario. Entrambe le superfici ricevono dati già
selezionati (campi espliciti; contenuti inseriti come testo) e generano richieste
mediante callback. Non usare cast per passare l'intera campagna. Non mandare
mai al tablet dati riservati, neppure nei campi di testo pubblici. L'interfaccia
non autentica né autorizza accessi, salvataggi o comandi. Nessuna fixture o
segreto è incluso negli artefatti di runtime. L'elenco di stanze conosciute deve
essere costruito a monte: una stanza inesplorata mostra solo un segnaposto.

- **Tablet:** menu, lobby, risorse, mappa pubblica, scelte, messaggi, dungeon
  conosciuto, diario ed eventi pubblici.
- **Telefono:** accesso, scelta e scheda personaggio, equipaggiamento, azioni
  e messaggi destinati all'utente.
- **Entrambi:** pausa, disconnessione, riallineamento. Durante la sospensione le
  azioni del terminale e le scelte di gioco della plancia sono disabilitate. La
  selezione del settore resta consultazione. Riprendere e convalidare compete
  a chi fornisce gli stati, non alla UI.

`update` sostituisce il contenuto della superficie e disattiva i precedenti
listener. Chiamarlo quando cambiano le proiezioni, non a ogni frame; durante la
digitazione evitare aggiornamenti ridondanti del form. `dispose` rimuove solo
la propria superficie. Nessun timer, polling, Firebase, accesso di rete,
stato autorevole, dipendenza o collegamento alle route. Gli stili sono
interamente nei moduli compilati; se il futuro host impone una CSP senza stili
inline, dovrà estrarre/autorizzare lo stylesheet prima dell'integrazione.

```sh
npm run build:core
node --test tests/f5-ui.test.mjs
```

Opzioni del test browser: `PLAYWRIGHT_MODULE` e `CHROMIUM_EXECUTABLE`.
I dati sintetici stanno solo nei test. Il ramo non dichiara F5 integrata, né
copre le schermate di gameplay avanzato non ancora collegate al motore.
