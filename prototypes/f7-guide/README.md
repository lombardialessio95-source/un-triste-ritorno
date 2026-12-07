# Un triste ritorno · F7-PRE-A · Manuale di bordo

Estrai tutta la cartella dallo ZIP e apri **`index.html`** in un browser. È un file autonomo: indice, testo, ricerca e stampa funzionano via `file://` senza server, rete o installazione. `matrice.html` (appendice separata per CONTROLLO) rimanda alle sezioni della guida; il suo registro è disponibile anche come `matrice.csv`. Se JavaScript è disattivato, i documenti e i rinvii restano leggibili; usa la funzione «Trova» o «Stampa» del browser. Dopo una ricerca, la stampa comprende comunque il documento intero.

La guida è descrittiva, non è un gioco, non importa o legge sessioni, non usa salvataggi, account, rete, risorse esterne, servizi a pagamento o dati segreti di partita. Descrive funzioni previste e parametri indicativi senza presentarli come collaudati. L'appendice è separata per pubblico e scopo; non è un controllo di accesso e non include alcun segreto di giocatore.

## Provenienza e riproduzione

- Base 2.26: `03d9f8af229c6780c571682f3c26807056768927`, blob `6a8d15e504e13daac1f3c2b24eaf5a59bde80a0e` in `docs/CONTINUITA.md`.
- Checkpoint documentale: `c7ec4352c4d48d93d6038ade9f903b98d8ada70d` (rev. 2.25).
- `guida.txt` integra il nucleo approvato. `catalogo.json` parte dalle schede F4-PRE-A ricevute in 2.20 e tracciate alla candidata F6-PRE `feeaac75dd546556b30e7cf76352e653344942db`; sono stati esclusi fixture, prove, soluzioni e note non pertinenti al giocatore. `questioni.json` distingue decisioni da norme. I testi narrativi 1.82 non vengono riprodotti o riscritti.
- `stile.css` / `guida.js` vengono incorporati nei due HTML da `build.py`. I due HTML e il CSV già compilati sono inclusi nella candidata. Per ricostruire serve il documento di continuità esatto, non la punta mobile di main.

```sh
# Nel checkout Git del progetto:
git show 03d9f8af229c6780c571682f3c26807056768927:docs/CONTINUITA.md > /tmp/utr-guida-rev226.md
cd prototypes/f7-guide
python3 build.py /tmp/utr-guida-rev226.md --check
python3 test_static.py
# Con Playwright e Chromium locali già disponibili:
PLAYWRIGHT_MODULE=/percorso/playwright CHROMIUM_PATH=/percorso/chromium GUIDE_EVIDENCE=/tmp/f7-guida-prove node browser-test.cjs
```

Per rigenerare omettere `--check`. Con lo ZIP senza Git è possibile reperire il file al commit sopra e passarlo al comando; il build controlla l'hash del blob. Il banco opzionale browser non è dipendenza della guida. Nessuna pubblicazione, configurazione PWA o integrazione è richiesta. Safari/Firefox/hardware fisico e una revisione editoriale indipendente non sono certificati da questi test.
