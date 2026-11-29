# Configurazione Backend Supabase (Regione UE) per ATALog

ATALog funziona immediatamente in **Modalità Demo Locale** (dati salvati su IndexedDB del browser) e può essere collegato in qualsiasi momento a **Supabase PostgreSQL (Regione UE)** per sincronizzare in tempo reale tablet Kiosk, Segreteria e DSGA.

## 1. Creazione Progetto Supabase (UE)
1. Accedi a [supabase.com](https://supabase.com) e crea un nuovo progetto.
2. Seleziona una regione **Europe (EU)**, ad esempio `eu-central-1` (Frankfurt) o `eu-west-1` (Ireland), per la conformità GDPR dei dati scolastici.
3. Annota:
   - **Project URL** (es. `https://xyzcompany.supabase.co`)
   - **Anon / Publishable Key** (chiave pubblica client-side, sicura con RLS attiva)

## 2. Esecuzione Schema & RLS
1. Nel menu laterale di Supabase apri **SQL Editor**.
2. Copia l'intero contenuto di [`supabase/schema.sql`](../supabase/schema.sql) e fai clic su **Run**.
3. Verifica che tutte le tabelle (`institute_settings`, `plessi`, `profiles`, `employees`, `kiosk_devices`, `punches`, `absences`, `audit_logs`, `tech_vault`) risultino create con **RLS Enabled**.

## 3. Creazione Primo Utente DSGA
1. Vai su **Authentication -> Users -> Add user** e crea l'utente della DSGA (email + password).
2. Copia l'`UUID` dell'utente appena creato ed esegui nel **SQL Editor**:
   ```sql
   INSERT INTO public.profiles (id, email, full_name, role)
   VALUES ('<UUID_UTENTE>', 'dsga@scuola.edu.it', 'Direttore SGA', 'DSGA');
   ```
3. Crea almeno un plesso iniziale:
   ```sql
   INSERT INTO public.plessi (name, code, address)
   VALUES ('Sede Centrale', 'CENTRALE', 'Via Roma 1');
   ```

## 4. Collegamento in ATALog
1. Apri ATALog su GitHub Pages (`https://debartoloa.github.io/ata-log/`).
2. Nella schermata di accesso fai clic su **Configura Backend (Demo / Supabase)**.
3. Seleziona **Supabase Cloud (UE)**, inserisci **Project URL** e **Anon Key**, quindi salva.
4. Accedi con l'account DSGA e configura dal pannello Impostazioni:
   - Parametri orari e tolleranze
   - Utenze di Segreteria
   - Tablet Kiosk (generando il token dispositivo e il PIN amministrativo)
   - Super Password Tecnica / Manutentore (Wizard una tantum)
