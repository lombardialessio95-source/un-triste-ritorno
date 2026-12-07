# F7-PRE-B · Verifica preventiva di rilascio
**Prototipo separato, non una pipeline di pubblicazione.** Non esegue build, deploy, push, rollback, accessi Firebase, upload, download, installazioni o rotazione di chiavi. Nessuna dipendenza npm nuova. Richiede Node 22+; Git locale necessario soltanto per identità e accettazioni. Usa un checkout fidato o una copia montata in sola lettura. Non puntare a backup reali o all'archivio privato; i salvataggi sintetici sono creati soltanto nel banco.

## Avvio riproducibile, senza servizio
Da questa cartella:

```sh
node --test test.mjs
SCRATCH="$(mktemp -d)"
node fixture.mjs "$SCRATCH/demo" bad
node release-check.mjs --target "$SCRATCH/demo/target" --config "$SCRATCH/demo/config.json" \
  --synthetic --inventory "$SCRATCH/demo/inventory.json" --evidence "$SCRATCH/demo/evidence" \
  --json "$SCRATCH/diagnosi.json" --markdown "$SCRATCH/diagnosi.md"
```

Uso: `node release-check.mjs --target /checkout --config /config/f7.json [--inventory /evidenze/inventory.json] [--evidence /evidenze] [--acceptance-commit SHA] [--json /tmp/report.json] [--markdown /tmp/report.md]`. Senza Markdown su file, emette Markdown su stdout. Gli output devono stare fuori dal target e non sovrascrivono file esistenti. Exit **0** = pronto per revisione; **1** = non pronto, report valido (anche sintetico); **2** = input/opzioni/destinazione non utilizzabili. `--compute-digest` come alternativa produce l'hash del manifest ordinato del deployment locale. Non usare il checkpoint di continuità come proof di release.

## Contratti
La configurazione JSON indica `deploymentDir` (es. directory **di build effettiva**, non i soli sorgenti), `requiredFiles`, `manifestPath` per il manifest previsto, `assetRoots`, `sourceRoots`, `allowedExternalOrigins` (solo origini HTTPS esatte), `dynamicAssets`, `dynamicDependencies`, `maxFileBytes` e `maxTextBytes`. Tutti i percorsi sono relativi al target salvo le opzioni CLI che indicano input esterni. `config.example.json` è illustrativo: adattare i nomi ai veri file risultanti dalla build. Non ignorare una segnalazione dinamica senza una prova di carico o di import.

L'inventario (`inventory.example.json`) ha schema 1: `version`, `commit`, `tree`, `versionMarker`, `deploymentDir`, `deploymentTree` (SHA-256 del manifest ordinato dei file di distribuzione), `artifacts:[{path,bytes,sha256}]` e, per confronto, `rebuild:{directoryA,directoryB}` (due sottocartelle immediate diverse dell'area evidenze). Verificare hash e dimensione non certifica il contenuto interno dello ZIP né l'indipendenza dei due build. Per il rilascio usare precisamente il candidato approvato; controllare manualmente l'espansione dell'archivio contro `deploymentTree`.

### Gate senza autocertificazione
Un file di inventario non può dichiarare un test passato. **F0–F6 non si deducono da branch, rapporti preliminari, presenza di file o conteggio test.** Quando verrà autorizzata la fase effettiva, introdurre un registro ufficiale tracciato `docs/release-acceptances.json` nel progetto, con `schemaVersion:1`. Il prototipo non lo crea e non modifica la memoria. L'operatore sceglie, dopo verifica ufficiale separata, `--acceptance-commit`: deve essere successivo al checkpoint base noto della 2.26, contenuto sia nella linea locale di `origin/main` sia nel checkout candidato pulito. `origin` deve essere l'HTTPS canonico del repository. Nessun aggiornamento Git remoto viene tentato; l'indipendenza/autenticità della scelta del pin dev'essere verificata da CONTROLLO prima di usarlo. Un ref locale non è una firma e non è una conclusione autonoma di controllo.

- `entries`: una sola riga per fase F0–F6, con `phase`, `authority:"CONTROLLO"`, `decision:"accepted"`, `scope:"integrated"`, `acceptedCommit` antenato, `evidencePath` in `docs/release-evidence/`, `evidenceSha256`. Tutte le evidenze devono essere nei blob del commit scelto, non in file della working copy.
- `releaseChecks`: una sola riga per prova `pwa-device`, `offline-recovery`, `spark-budget`, `rules-review`, `restore-rehearsal`, `rollback-rehearsal`, con `id`, `authority:"CONTROLLO"`, `result:"passed"`, `executed:true`, `scope:"real-candidate"`, `candidateCommit` nella storia, `candidateTree` = impronta di distribuzione dell'inventario e stessa coppia di evidenza. Evidenze e decisioni da acquisire davvero; l'analizzatore ne controlla coerenza e presenza, non riesegue prove fisiche/operative.
- Una storia ignota, registro mancante, `SALTATO`, `NON ANCORA VERIFICABILE`, `FALLITO` o modo sintetico impediscono la prontezza. `publishAuthorized` è sempre false: anche esito positivo significa solo «pronto per revisione CONTROLLO».

## Copertura e privacy
Si analizzano riferimenti letterali HTML/CSS/JS/manifest (incluse ancore HTML e precache semplici), percorsi case-sensitive, loopback soltanto nei collaudi esterni, liste d'eccezione esatte, pesi grezzi, asset senza riferimento apparente, dipendenze runtime e coerenza lockfile, footprint del deployment, segreti per indicatori e probabili salvataggi tramite forma. Nessuna lettura della cronologia alla ricerca di segreti, estrazione di binari o archivi, DLP, analisi dinamica, accesso a servizi registrati, CVE o prova di compatibilità runtime. Ignora `.git/`, `node_modules/`, non segue symlink; limite 25.000 file, 4 MB/file testo default e 64 MiB/artefatto per hash. Regex e forma dati possono avere falsi positivi e negativi: rivedere dinamici, alias/import map, CSS complessi, contenuti localizzati, formati e schema salvataggi futuri. Sono distinti i comuni parametri Firebase client e gli indicatori di segreti server. I risultati contengono codici, conteggi, hash Git e riferimenti `file#` non reversibili direttamente, non nomi/file/URL/valori sospetti. Un operatore locale può ottenere un ID candidato con `node --input-type=module -e 'import {pathId} from "./paths.mjs"; console.log(pathId(process.argv[1]))' path/relativo`, senza condividere il valore sospetto. Se emerge un possibile segreto, fermare il rilascio e gestire la verifica e l'eventuale rotazione tramite il proprietario: non incollare il dato nel rapporto.

Consultare [Piano PWA](PWA.md), [Runbook backup e rollback](BACKUP.md) e [Checklist Spark](SPARK.md). Nessuna fase del gioco è stata promossa dal prototipo.
