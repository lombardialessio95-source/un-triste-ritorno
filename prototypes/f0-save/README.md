# Un triste ritorno · F0-SAV-PROT

Prototipo separato, non motore di gioco. Un solo archivio dimostrativo sintetico, nessuna dipendenza runtime, nessun servizio, Firebase o build. Non caricare salvataggi reali. Con Node:

```sh
cd prototypes/f0-save
node server.mjs
```

Aprire **http://127.0.0.1:41670/** sempre nello stesso profilo e sulla stessa porta per ritrovare IndexedDB. Browser recente con JavaScript, IndexedDB e Web Crypto, localhost è un contesto sicuro. I file possono funzionare senza Internet usando il server locale; non sono una PWA e non è previsto l’avvio con doppio clic su `file://`. Per una porta alternativa: `node server.mjs 41671` (archivio distinto). Non esporre il server a Internet; ascolta solo in loopback.

1. **Crea campagna sintetica**: ingresso nel turno 1 solo dopo completamento IDB e rilettura.
2. **Simula azione in RAM**: decremento dimostrativo, nessuna scrittura. Esportando ora si riceve il consolidato precedente.
3. **Perdita di rete / riallineamento**: mantengono lo stato in RAM, la stessa epoca e non avanzano il turno durante la pausa.
4. **Concludi turno dimostrativo**: costruzione unica del candidato, con stato, effetti e diario già chiusi; il nuovo turno si apre dopo conferma. Non è un'implementazione dell’ordine completo delle procedure del gioco.
5. **Chiudi sessione** / chiudi scheda: al ritorno **Riparti dal consolidato**; nuova epoca, niente replay dei vecchi comandi.
6. **Importa** soltanto a sessione chiusa: verifica e anteprima priva di segreti, poi conferma. Se due copie sono invalide, non si entra in partita; serve il backup esterno. Se una copia leggibile appartiene a versione futura, non si sovrascrive. In alternativa conserva il file originale e usa un profilo separato per i backup compatibili.
7. I file JSON sono **privati e in chiaro**, non autenticati né cifrati. Dopo l’esportazione conservali fuori dallo storage del browser. Un checksum non rende autorevole un backup alterato intenzionalmente.

## Come funziona

- Stati sintetici completi secondo lo schema di prova, separati dai dati di rete: campagna/turno, identità stabili, titolarità e controllo, equipaggio, risorse, inventari e oggetti unici, eventi, diario pubblico tipizzato, mappa minima, segreti personali, stato/algoritmo dimostrativo della casualità. Nessun UID Firebase, token, codice personale, coda/replay o ricevuta.
- Busta JSON con versione, generazione, tipo di confine e identificativo candidato; SHA-256 sui byte UTF-8 del corpo, anche su metadati. Verifica di limiti, campi, riferimenti, salute, scafo, quantità e unicità. Non è la migrazione dello schema reale.
- Due slot (corpo serializzato JSON UTF-8) e cursore. Prima della transazione, calcola l’hash del candidato. Una transazione readwrite breve confronta entrambi i record e il cursore osservati; cambia slot non attivo e puntatore atomicamente. La precedente valida resta intatta. `durability:'strict'` dove supportata; non prova resistenza a spegnimenti. Non ci sono scritture in `pagehide`.
- Ritenta lo stesso candidato. Se già consolidato e ancora corrente, lo riconosce prima di riscrivere. Se un altro candidato è passato, il confronto fallisce e quella scheda non continua una traiettoria obsoleta. L’esito di vecchie generazioni fuori dalla finestra conservata non è ricostruito.
- Una copia corrotta o cursore errato produce ripresa esplicita dalla migliore generazione valida; un successivo salvataggio sovrascrive l'altro slot conservando la copia sana. Fallback non equivale a backup fisico. Controllo futuro/downgrade prima di scrivere. Nessuna rimozione automatica.
- Il lettore `examine(...,{allowLegacy:true})` può anteporre una migrazione v1→v2 del solo campo dimostrativo `idCampagna` su copia, previa validazione del digest e nuova validazione in v2. L’originale non cambia. Per generare dati isolati vedere il relativo test.
- Le modifiche amministrative del gioco non sono implementate. I soli ingressi demo sono iniziale, fine turno e import confermato. Nessuna policy di persistenza modello REC, cifratura, slot multipli, retenzione definitiva o migrazione reale.

### Consolidamento F0-SAV-PROT-C

- Il commit e la verifica crittografica del consolidato hanno confini distinti: mentre Web Crypto verifica le copie, un’altra scheda può scrivere. Prima di mostrare/attivare un consolidato riletto, una nuova lettura verifica le due copie e il cursore. Se lo snapshot non è più attuale, la sessione locale non avanza; il banco chiede di rientrare dal consolidato. Le scritture conservano il CAS esistente; una nuova azione o ripresa controlla prima il suo riferimento persistente.
- Il risultato è circoscritto alle interruzioni testate. Non è un'esclusione permanente di due autorità contemporanee: una nuova scheda può scrivere dopo l'ultima lettura e due RAM possono divergere. La transazione protegge la persistenza, non due resolver di gioco arbitrari; resta da decidere un coordinamento prima di un'eventuale integrazione.
- Un upgrade effettivo IndexedDB invalida la UI, elimina i riferimenti di sessione e chiude la connessione; una risposta tardiva non può riattivarla. Se l'apertura ha già segnalato un blocco, un eventuale successo successivo chiude la connessione senza promuoverla. `pagehide` non salva nulla; un ritorno da pagina conservata nel browser riapre da archivio con nuova sessione, senza riutilizzare i comandi precedenti. Nessuna garanzia su spegnimento o lifecycle di tablet fisici.
- Le regressioni mantengono dieci gruppi precedenti, aggiungendo contesa reale di due schede attorno alla conferma, gara di import, upgrade/blocco tardivo vero e chiusura nel ripristino. Le attese sono barriere controllate per ottenere un ordine deterministico, non guasti di disco o rete.

## Riproduzione delle prove

Test automatici con browser reale e IDB reale. Playwright e Chromium devono già essere disponibili; non entrano fra i file o nelle dipendenze condivise.

```sh
PLAYWRIGHT_MODULE=/percorso/a/playwright \
CHROMIUM_EXECUTABLE=/percorso/a/chromium \
DEMO_EVIDENCE=/tmp/f0-sav-prove \
node --test browser.test.mjs
```

Usare `PLAYWRIGHT_MODULE` solo se il modulo non è risolvibile dal progetto; `CHROMIUM_EXECUTABLE` serve per un Chromium esterno. La suite usa CDP per quota controllata e pulizia dell’origine isolata. Non scrive nell’archivio normale: server su porta effimera e profili browser isolati. Gli errori e i valori privati non sono esportati nei log. Le immagini mostrano solo l’interfaccia dimostrativa, non un tablet/telefono fisico.
