# F5-PRE-A · Un triste ritorno

Prototipo UI isolato su dati inventati. Non esegue il motore, non salva campagne, non usa una rete di gioco e non modifica risorse, turni o regolamento. La scelta Tablet/Telefono è una dimostrazione di superficie, non un'autenticazione. I contenuti privati sintetici sono in un modulo caricato soltanto sulle viste telefono interessate; non inserire segreti reali in un file statico.

## Aprire

Dalla radice del repository:

    python3 -m http.server 8080 --bind 127.0.0.1 --directory prototypes/f5-ui

Aprire http://127.0.0.1:8080/ in un browser; non aprire direttamente index.html come file locale perché usa moduli ESM. Con una copia della sola cartella, eseguire il server al suo interno, senza l'ultimo argomento. Il server è per la macchina locale, non una pubblicazione.

- Tablet: menu, lobby, navigazione, plancia nave, esplorazione, evento e narrazione, consultivo pubblico, diario, indizi, campagna, salvataggi, conclusione.
- Telefono: accesso, riconnessione, selezione personaggi, scheda, azioni a bordo, movimento/interazioni, combattimento, armeria/commercio, decifrazione, messaggi/obiettivi, voto segreto, indagine, decisioni speciali, indisponibilità/pausa.
- A 320/360 px la nav e le mappe più larghe sono scorribili internamente, senza allargare la pagina. La griglia 9×9 mantiene celle ad area tattile. Tutti gli effetti sono anteprime e gli esiti sono dichiarati come fittizi.

## Rigenerare e collaudare

Node 24 (nessuna dipendenza di runtime):

    node build.mjs
    node build.mjs --check

Il file data.js già generato permette di aprire il prototipo senza compilatore. L'estrattore tipi Node è sperimentale; non installa o richiede pacchetti. Per il collaudo browser serve Playwright con Chromium già disponibili.

    UI_EVIDENCE=/tmp/f5-ui-evidence node tests/browser.mjs

Opzionali: PLAYWRIGHT_MODULE impostato alla cartella di un'installazione esistente di Playwright; UI_BROWSER per scegliere un binario Chromium specifico. L'output JSON riporta riusciti/falliti, metriche CDP e i nomi delle eventuali schermate PNG. Le dimensioni sono viewport emulate; l'esecuzione usa Chromium reale ma non dispositivi fisici.

Limiti: asset illustrativi astratti/segnaposti, nessuna compatibilità Safari/Firefox o prova di assistive technologies attestata, nessuna prova di batteria/GPU o sessione lunga reale.

## Consolidamento F5-PRE-A-C

La prova estesa controlla tutte le 26 viste su 12 profili, inclusi telefono verticale a 320/360/375/390/414/430 px e orizzontale a 640/800/932 px. Il JSON include la matrice con dimensioni, stato, contrasto campionato, overflow e visibilità della voce corrente. La prova visita le schermate anche attraverso i link reali, ridimensiona lo stesso terminale e passa per conclusione e ritorno al menu. I PNG sono screenshot a pagina intera. Un modulo privato demo non disponibile lascia la navigazione utilizzabile e mostra un messaggio neutro; il cambio di profilo azzera le notifiche della fixture precedente. Questo non è un controllo di sicurezza per dati reali.
