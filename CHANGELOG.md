# Changelog

Tutte le modifiche rilevanti a **ATALog** sono documentate in questo file secondo il formato [Keep a Changelog](https://keepachangelog.com/it/1.1.0/).

## [v1.0.0] - 2026-11-29

### Added
- Prima release completa della PWA **ATALog** in Vanilla HTML5/CSS3/JS ES6+ (zero build step, percorsi relativi `./` per GitHub Pages).
- Vista **Kiosk Portineria** multi-plesso con scanner QR (fotocamera + HID USB/Bluetooth), pulsanti ad alto contrasto, auto-conferma configurabile, feedback sonoro/visivo, Screen Wake Lock e coda offline su IndexedDB.
- Motore orario ATA al minuto esatto (`js/time-engine.js`) con supporto regimi `5×7h12`, `6×6h00`, part-time, periodi flessibili 5/6 giorni, tolleranza DSGA configurabile, pausa obbligatoria (auto-detrazione o timbratura QR) e Anno Scolastico (1° set – 31 ago).
- Dashboard **Segreteria & DSGA** con colpo d'occhio giornaliero, riepiloghi multi-periodo, validazioni DSGA, audit log, anagrafica ATA, giustificativi, generatore/stampa badge QR opachi ed export CSV/PDF.
- Layer dati disaccoppiato con **LocalDemoAdapter (IndexedDB)** e **SupabaseAdapter (PostgreSQL UE)** completo di schema SQL, RLS e RPC (`supabase/schema.sql`).
- **Super Password Tecnica / Manutentore** con wizard una tantum, PBKDF2-SHA256 + salt isolato e protezione anti brute-force.
