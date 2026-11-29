# ATALog — Presenze Personale ATA

Progressive Web App (PWA) Open Source in **Vanilla HTML5 / CSS3 / JS ES6+ (zero build step)** per la gestione digitale delle presenze, timbrature QR, variazioni d'orario, giustificativi e validazioni DSGA del personale ATA scolastico.

## Funzionalità Principali

- **Postazione Kiosk Portineria (Multi-Plesso):**
  - Scansione badge QR tramite fotocamera tablet (`BarcodeDetector`) o lettore USB/Bluetooth HID.
  - Flusso rapido: scansione QR → schermata dipendente con pulsante grande pre-selezionato (**INGRESSO** / **USCITA**) e timer di auto-conferma configurabile.
  - Pulsanti ad alto contrasto per *Orario Scivolato*, *Prolungamento / Straordinario*, *Ingresso Posticipato*, *Uscita Anticipata / Permesso*, *Pausa*, *Servizio Esterno / Altro Plesso* + nota rapida.
  - Coda offline resiliente su **IndexedDB** + **Service Worker** (zero duplicati tramite `client_event_id` UUID).
- **Dashboard Segreteria & DSGA (RBAC):**
  - **Quadro Presenze giornaliero:** distinzione immediata tra Presenti, Assenti giustificati, Non ancora entrati/Anomalie e Straordinari.
  - **Motore Orario al minuto esatto:** supporto regimi `5×7h12`, `6×6h00`, part-time, periodi calendario flessibili 5/6 giorni, tolleranza DSGA configurabile (default 5 min), pausa obbligatoria automatica o via QR.
  - **Riepiloghi & Export:** aggregazioni su Giorno, Settimana, Mese e Anno Scolastico (1° set – 31 ago), export CSV Excel (UTF-8 BOM) e stampa/PDF.
  - **Validazioni DSGA & Audit Log:** approvazione/respingimento richieste, rettifiche manuali tracciate, gestione anagrafica, giustificativi, revoca/stampa badge QR opachi.
- **Sicurezza & Manutenzione:**
  - Modalità **Demo Locale (IndexedDB)** pronta all'uso + **Supabase PostgreSQL (Regione UE)** con Row Level Security (RLS).
  - **Super Password Tecnica / Manutentore** (hash PBKDF2-SHA256 + salt in area isolata, anti brute-force, esclusa dagli export).

## Struttura del Progetto

```text
ata-log/
├── index.html                  # Entry point PWA (percorsi relativi ./)
├── manifest.json               # Manifest PWABuilder store-ready
├── sw.js                       # Service Worker Network-First offline
├── icon-192.png                # Icona PWA 192x192
├── icon-512.png                # Icona PWA 512x512
├── .well-known/
│   └── assetlinks.json         # Template Android TWA
├── assets/img/                 # Screenshot PWA mobile & desktop
├── css/style.css               # Stili responsive & print
├── js/
│   ├── config.js               # Versione, costanti semantiche e formattazione
│   ├── time-engine.js          # Motore calcolo orario al minuto esatto
│   ├── qr-gen.js               # Generatore QR Code puro JS (offline)
│   ├── qr-scanner.js           # Scanner Fotocamera + HID USB/Bluetooth
│   ├── offline-queue.js        # Coda timbrature offline su IndexedDB
│   ├── super-auth.js           # Super Password PBKDF2-SHA256 + anti brute-force
│   ├── storage.js              # LocalDemoAdapter (IndexedDB con seed demo)
│   ├── api.js                  # SupabaseAdapter + DataRepository
│   ├── export.js               # Export CSV Excel IT, Stampa PDF e Badge QR
│   ├── ui-kiosk.js             # Interfaccia Kiosk Portineria
│   ├── ui-admin.js             # Interfaccia Dashboard Segreteria & DSGA
│   └── app.js                  # Orchestratore, SW registration e routing
├── supabase/schema.sql         # Schema PostgreSQL + RLS + RPC Kiosk/Vault
├── docs/SUPABASE_SETUP.md      # Guida configurazione Supabase UE
├── CHANGELOG.md
└── README.md
```

## Avvio Rapido

1. Apri l'app su GitHub Pages (`https://debartoloa.github.io/ata-log/`) oppure tramite un server statico locale.
2. In **Modalità Demo Locale** (pre-caricata con i dati di simulazione per **IIS Mattei-Garibaldi-Alfano e L.S. Mormanno**, 4 plessi e 12 unità ATA inclusi contratti a tempo determinato) puoi testare subito:
   - **DSGA (Dott.ssa Di Buono Maria):** `dsga@scuola.edu.it` / `dsga1234`
   - **Segreteria:** `segreteria@scuola.edu.it` / `segr1234`
   - **Kiosk:** Token `KIOSK-MATTEI-01` (oppure `KIOSK-ALFANO-01`, `KIOSK-GARIBALDI-01`, `KIOSK-MORMANNO-01`), PIN uscita `1234`, Badge QR test `ATA-MATTEI-DEBARTOLO` (contratto T.D. al 30/06/2027)
3. Per l'uso in produzione a scuola, segui [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md).
