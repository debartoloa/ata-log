# Changelog

Tutte le modifiche rilevanti a **ATALog** sono documentate in questo file secondo il formato [Keep a Changelog](https://keepachangelog.com/it/1.1.0/).

## [v1.6.1] - 2026-11-29

### Changed
- **Restrizione RBAC per `SEGRETERIA` e `AMMINISTRATIVO`:**
  - Riservata esclusivamente a **DSGA** (e **SUPERADMIN**) la gestione di **Personale ATA & Badge QR**, **Validazioni/Approvazioni**, **Audit Log** e **Impostazioni DSGA** (sia nella UI sia nelle policy RLS di `supabase/schema.sql` e nei guard di `js/storage.js` / `js/api.js`).
  - `SEGRETERIA` e `AMMINISTRATIVO` mantengono l'accesso operativo a **Quadro Presenze** (`+ Timbratura Manuale`, `+ Giustificativo`, `+ Intensificazione`), **Consultazione Timbrature**, **Giustificativi & Assenze** e **Riepiloghi & Totali** (con Scheda Individuale, Stampa/PDF ed Export CSV), con `qr_token` mascherato nei payload.

## [v1.6.0] - 2026-11-29

### Added
- **Ruolo RBAC `AMMINISTRATIVO` (Assistente Amministrativo abilitato):**
  - Accesso limitato a **Quadro Presenze** (`+ Timbratura Manuale`, `+ Giustificativo`, `+ Intensificazione`), **Riepiloghi & Totali** (con Scheda Individuale, Stampa/PDF ed Export CSV), **Ultime Timbrature Registrate** e **Giustificativi & Assenze**.
  - Sezioni **Validazioni DSGA**, **Audit Log**, **Personale ATA & Badge QR** e **Impostazioni DSGA** nascoste nella UI e bloccate lato dati (`assertRole` in `js/storage.js`, `js/api.js`) e policy **RLS** su `supabase/schema.sql`.
  - Inserimenti manuali/intensificazioni di `AMMINISTRATIVO` tracciati con il proprio utente/ruolo e forzati in stato `Da validare` (`PENDING`) per la DSGA.
  - Gestione abilitazione/revoca degli utenti dalla DSGA in Impostazioni (`setProfileActive`), più account demo pronto `martire@scuola.edu.it` / `amm1234`.

## [v1.5.1] - 2026-11-29

### Added
- **Audit Log con navigazione giorno per giorno e `DELTA MINUTI` (`js/ui-admin.js`):**
  - Intestazione **Audit Log (Tracciamento Modifiche) (N)** con selettore data condiviso (`<`, calendario con badge `Oggi`, `>`, pulsante `Oggi` e salto rapido all'ultimo giorno con attività).
  - Colonna `Ora` (`HH:MM:SS`) e nuova colonna **`DELTA MINUTI`** con badge cromatici coerenti (`+N min` blu, `-N min` ambra, `0 min` neutro, `—` per azioni non orarie).

## [v1.5.0] - 2026-11-29

### Added
- **Modulo Intensificazioni (Piano delle Attività DSGA):**
  - Catalogo configurabile dalla DSGA (`intensification_types` in `supabase/schema.sql`, `js/storage.js`, Impostazioni DSGA) con nome mansione, minuti riconosciuti, flag collega sostituito obbligatorio e stato attivo, prepopolato con `Pulizia Palestra` (+30m) e `Sostituzione Collega Assente` (+30m, con obbligo collega).
  - Registrazione da **Quadro Presenze** (`+ Intensificazione`, anche su intervallo di date, con selezione collega obbligatoria escluso il dipendente stesso) e da schermata di uscita **Kiosk** (`Intensificazione` tra le card secondarie grigie).
  - Workflow di approvazione DSGA (`Da validare` se da Kiosk/Segreteria, `Approvato` se da DSGA) con Audit Log parlante.
  - Integrazione nel motore orario (`js/time-engine.js`), nei Riepiloghi & Totali, nella Scheda Individuale e negli export A4/CSV (`js/export.js`).

## [v1.4.2] - 2026-11-29

### Changed
- **Audit Log parlante in italiano (`js/ui-admin.js`, `js/storage.js`):**
  - Tradotti i codici azione in etichette italiane con badge semantici (*Timbratura approvata*, *Timbratura respinta*, *Inserimento manuale*, *Orario / causale rettificati*, *Timbratura eliminata*, *Giustificativo inserito*, ecc.).
  - Sostituiti gli UUID grezzi nella colonna **Oggetto / Dettaglio** con Nome e Cognome del dipendente, tipo evento, data/ora e variazioni effettuate (con ID tecnico visibile solo come tooltip al passaggio del mouse).

## [v1.4.1] - 2026-11-29

### Changed
- Sostituito il titolo "Colpo d'occhio" con l'intestazione istituzionale **`QUADRO PRESENZE — [DATA]`** (`js/ui-admin.js`, `README.md`, `js/storage.js`).
- Allineati su un'unica riga orizzontale su desktop/tablet il selettore plesso, `+ Timbratura Manuale` e `+ Giustificativo` tramite `.toolbar-row` e `.toolbar-actions` (`css/style.css`).

## [v1.4.0] - 2026-11-29

### Added
- Nominativi cliccabili nei riepiloghi e nel *Colpo d'occhio* (`.emp-link-btn` con icona scheda) per aprire il **Riepilogo Individuale Dipendente** (`js/ui-admin.js`).
- Scheda individuale completa con intestazione anagrafica, card dei totali del periodo, tabella analitica giorno per giorno (Ingresso, Uscita, Plesso, Causale, Delta Minuti, Ore Lavorate, Stato, Note) e selettore rapido periodo/data.
- Funzioni dedicate **Stampa / PDF** (prospetto formale A4 intestato con riquadro **Data, Firma del Dipendente e Visto DSGA**) ed **Esporta CSV** in `js/export.js`.

## [v1.3.0] - 2026-11-29

### Added
- Protezione motore orario contro timbrature spaiate/incomplete (`js/time-engine.js`):
  - Rilevamento automatico di `ANOMALY_MISSING_OUT` e `ANOMALY_MISSING_IN` (`isIncomplete: true`) con **zero straordinari automatici** e blocco dell'estensione al giorno successivo.
  - Regola DSGA configurabile (`open_punch_policy`) in Impostazioni e `supabase/schema.sql`: blocco fino a regolarizzazione (`block_until_fixed`), chiusura tecnica a fine turno (`tech_close_shift_end`) o chiusura tecnica a fine giornata (`tech_close_eod`).
  - Causale `FORGOT_PUNCH` (*Timbratura dimenticata*), evidenza delle timbrature incomplete nel *Colpo d'occhio* (anche per giornate passate) e pulsante rapido **Regolarizza** che apre la rettifica con stato `Da validare` per la DSGA e registrazione in Audit Log.

## [v1.2.3] - 2026-11-29

### Fixed
- Apertura immediata e affidabile del selettore calendario nativo (`.showPicker()` + fallback focus/click) al clic sul pulsante data/calendario in **Ultime Timbrature Registrate**, con indicatore di caricamento al cambio data (`js/ui-admin.js`, `css/style.css`).

## [v1.2.2] - 2026-11-29

### Added
- Navigazione giorno per giorno (`<`, date picker con giorno della settimana e badge `Oggi`, `>`, pulsante rapido `Oggi` e salto all'ultimo giorno con timbrature disponibili) nella sezione **Ultime Timbrature Registrate** (`js/ui-admin.js`, `css/style.css`).
- Nuova colonna **`DELTA MINUTI`** al netto della tolleranza DSGA (`calculatePunchDeltaMinutes` in `js/time-engine.js`) con badge semantici (`+N min`, `-N min`, `0 min`) e gestione corretta dell'**Orario Scivolato**.

## [v1.2.1] - 2026-11-29

### Changed
- Migliorata la gerarchia cromatica e l'estetica dei pulsanti nella schermata di conferma Kiosk (`css/style.css`, `js/ui-kiosk.js`):
  - Pulsante principale verde/rosso con gradiente discreto, ombra morbida e icona SVG grande.
  - Variazioni di scostamento orario (`Uscita Anticipata / Permesso`, `Ingresso Posticipato`) in ambra caldo; tutte le altre variazioni in grigio slate neutro con bordo sottile.
  - Griglia simmetrica a 2 colonne in stile card moderna con icone SVG minimaliste, effetto pressione e stato selezionato con spunta.

## [v1.2.0] - 2026-11-29

### Added
- Macchina a stati Kiosk su UI (`js/ui-kiosk.js`), LocalDemoAdapter (`js/storage.js`) e Supabase RPC (`supabase/schema.sql`):
  - **Fuori servizio:** mostra solo `CONFERMA INGRESSO`, `Ingresso Posticipato`, `Orario Scivolato`, più `Rientro da Pausa` / `Rientro da Servizio Esterno` solo se coerenti con l'ultima timbratura.
  - **In servizio:** mostra solo `CONFERMA USCITA`, `Uscita Anticipata / Permesso`, `Prolungamento / Straordinario`, `Uscita Pausa` e `Servizio Esterno / Altro Plesso`.
  - Blocco lato backend/store per qualsiasi timbratura con direzione o causale incoerente con lo stato attuale del dipendente.

## [v1.1.1] - 2026-11-29

### Changed
- Aggiornate le qualifiche del personale ATA di simulazione: Collaboratori Scolastici (`De Bartolo`, `Fittipaldi`, `Stamato`, `Buccino`, `Grosso`, `Valicenti`, `Frega`), Assistenti Tecnici (`Pittari`, `Vico`), Assistenti Amministrativi (`Martire`, `De Barti`, `Mele`).
- Impostato il regime standard di simulazione a 6 giorni × 6h (`08:00–14:00`) e popolato il mese di **Settembre 2026** con timbrature realistiche (ingressi/uscite entro tolleranza, orari scivolati, turni pomeridiani, straordinari, permessi brevi, rettifiche manuali), **Legge 104** (3 gg/mese per `Buccino` e `Stamato`) ed episodi di malattia per `Fittipaldi`.

## [v1.1.0] - 2026-11-29

### Added
- Supporto completo per il personale ATA a **Tempo Determinato** (supplenze al 30/06, 31/08 e supplenze brevi) con campi `contract_type`, `contract_start` e `contract_end` in anagrafica, motore orario (`isContractActiveOnDate`), export CSV e blocco automatico delle timbrature Kiosk fuori periodo contrattuale.
- Nuovi dati DUMMY di simulazione per **IIS Mattei-Garibaldi-Alfano e L.S. Mormanno** (4 plessi, DSGA Dott.ssa Di Buono Maria, 12 unità ATA e 4 postazioni Kiosk preconfigurate).

### Changed
- Impostato a **60 secondi** il valore di default per l'auto-conferma Kiosk (esteso il limite massimo configurabile a 120 secondi).
- Aggiornati `APP_VERSION` e cache Service Worker a `v1.1.0`.

## [v1.0.0] - 2026-11-29

### Added
- Prima release completa della PWA **ATALog** in Vanilla HTML5/CSS3/JS ES6+ (zero build step, percorsi relativi `./` per GitHub Pages).
- Vista **Kiosk Portineria** multi-plesso con scanner QR (fotocamera + HID USB/Bluetooth), pulsanti ad alto contrasto, auto-conferma configurabile, feedback sonoro/visivo, Screen Wake Lock e coda offline su IndexedDB.
- Motore orario ATA al minuto esatto (`js/time-engine.js`) con supporto regimi `5×7h12`, `6×6h00`, part-time, periodi flessibili 5/6 giorni, tolleranza DSGA configurabile, pausa obbligatoria (auto-detrazione o timbratura QR) e Anno Scolastico (1° set – 31 ago).
- Dashboard **Segreteria & DSGA** con colpo d'occhio giornaliero, riepiloghi multi-periodo, validazioni DSGA, audit log, anagrafica ATA, giustificativi, generatore/stampa badge QR opachi ed export CSV/PDF.
- Layer dati disaccoppiato con **LocalDemoAdapter (IndexedDB)** e **SupabaseAdapter (PostgreSQL UE)** completo di schema SQL, RLS e RPC (`supabase/schema.sql`).
- **Super Password Tecnica / Manutentore** con wizard una tantum, PBKDF2-SHA256 + salt isolato e protezione anti brute-force.
