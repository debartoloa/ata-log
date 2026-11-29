-- ============================================================================
-- ATALog — Schema PostgreSQL per Supabase (Regione UE)
-- Gestione presenze, timbrature QR, orari flessibili, audit log e RBAC ATA
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. IMPOSTAZIONI ISTITUTO
CREATE TABLE IF NOT EXISTS public.institute_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  institute_name text NOT NULL DEFAULT 'Istituto Comprensivo Statale',
  tolerance_minutes integer NOT NULL DEFAULT 5 CHECK (tolerance_minutes >= 0 AND tolerance_minutes <= 30),
  break_threshold_minutes integer NOT NULL DEFAULT 360 CHECK (break_threshold_minutes >= 240),
  break_duration_minutes integer NOT NULL DEFAULT 30 CHECK (break_duration_minutes >= 15 AND break_duration_minutes <= 90),
  break_mode text NOT NULL DEFAULT 'auto_deduct' CHECK (break_mode IN ('auto_deduct', 'qr_punch')),
  kiosk_autoconfirm_seconds integer NOT NULL DEFAULT 60 CHECK (kiosk_autoconfirm_seconds >= 0 AND kiosk_autoconfirm_seconds <= 120),
  open_punch_policy text NOT NULL DEFAULT 'block_until_fixed' CHECK (open_punch_policy IN ('block_until_fixed', 'tech_close_shift_end', 'tech_close_eod')),
  school_year_start_month integer NOT NULL DEFAULT 9,
  default_regime text NOT NULL DEFAULT '5x712' CHECK (default_regime IN ('5x712', '6x600')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.institute_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. PERIODI CALENDARIO FLESSIBILI (es. 5 giorni lezioni / 6 giorni chiusure)
CREATE TABLE IF NOT EXISTS public.schedule_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  work_days_per_week integer NOT NULL CHECK (work_days_per_week IN (5, 6)),
  daily_minutes integer NOT NULL CHECK (daily_minutes >= 60 AND daily_minutes <= 600),
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. PLESSI SCOLASTICI
CREATE TABLE IF NOT EXISTS public.plessi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  address text DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. PROFILI UTENTE ADMIN (DSGA / SEGRETERIA / AMMINISTRATIVO)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  role text NOT NULL CHECK (role IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. ANAGRAFICA PERSONALE ATA
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  qualification text NOT NULL CHECK (qualification IN ('COLLABORATORE_SCOLASTICO', 'ASSISTENTE_AMMINISTRATIVO', 'ASSISTENTE_TECNICO', 'DSGA_VICARIO')),
  plesso_id uuid REFERENCES public.plessi(id) ON DELETE SET NULL,
  regime_type text NOT NULL DEFAULT '5x712' CHECK (regime_type IN ('5x712', '6x600', 'custom')),
  weekly_hours numeric(5,2) NOT NULL DEFAULT 36.00,
  daily_minutes integer NOT NULL DEFAULT 432,
  work_days integer[] NOT NULL DEFAULT ARRAY[1,2,3,4,5],
  default_shift text NOT NULL DEFAULT 'MATTINA' CHECK (default_shift IN ('MATTINA', 'POMERIGGIO', 'MISTO')),
  contract_type text NOT NULL DEFAULT 'TI' CHECK (contract_type IN ('TI', 'TD_3108', 'TD_3006', 'TD_BREVE')),
  contract_start date,
  contract_end date,
  qr_token text NOT NULL UNIQUE,
  qr_issued_at timestamptz NOT NULL DEFAULT now(),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. DISPOSITIVI KIOSK PORTINERIA
CREATE TABLE IF NOT EXISTS public.kiosk_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  plesso_id uuid NOT NULL REFERENCES public.plessi(id) ON DELETE CASCADE,
  device_token_hash text NOT NULL UNIQUE,
  pin_salt text NOT NULL,
  pin_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. TIMBRATURE
CREATE TABLE IF NOT EXISTS public.punches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_event_id uuid NOT NULL UNIQUE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  plesso_id uuid REFERENCES public.plessi(id) ON DELETE SET NULL,
  kiosk_device_id uuid REFERENCES public.kiosk_devices(id) ON DELETE SET NULL,
  punched_at timestamptz NOT NULL,
  work_date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('IN', 'OUT', 'BREAK_OUT', 'BREAK_IN')),
  reason text NOT NULL DEFAULT 'STANDARD' CHECK (reason IN ('STANDARD', 'LATE_IN', 'EARLY_OUT', 'SLIPPED', 'OVERTIME', 'BREAK', 'EXTERNAL_SERVICE', 'FORGOT_PUNCH')),
  note text DEFAULT '',
  approval_status text NOT NULL DEFAULT 'APPROVED' CHECK (approval_status IN ('APPROVED', 'PENDING', 'REJECTED')),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  approval_note text DEFAULT '',
  is_manual boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_punches_work_date ON public.punches(work_date);
CREATE INDEX IF NOT EXISTS idx_punches_employee_date ON public.punches(employee_id, work_date);
CREATE INDEX IF NOT EXISTS idx_punches_approval ON public.punches(approval_status);

-- 8. GIUSTIFICATIVI / ASSENZE
CREATE TABLE IF NOT EXISTS public.absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  type text NOT NULL CHECK (type IN ('FERIE', 'MALATTIA', 'PERMESSO_104', 'RIPOSO_COMPENSATIVO', 'SERVIZIO_ESTERNO')),
  note text DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

-- 9. CATALOGO INTENSIFICAZIONI & REGISTRAZIONI
CREATE TABLE IF NOT EXISTS public.intensification_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  minutes integer NOT NULL CHECK (minutes > 0 AND minutes <= 480),
  requires_colleague boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.intensification_types (name, minutes, requires_colleague, active)
SELECT 'Pulizia Palestra', 30, false, true
WHERE NOT EXISTS (SELECT 1 FROM public.intensification_types WHERE name = 'Pulizia Palestra');

INSERT INTO public.intensification_types (name, minutes, requires_colleague, active)
SELECT 'Sostituzione Collega Assente', 30, true, true
WHERE NOT EXISTS (SELECT 1 FROM public.intensification_types WHERE name = 'Sostituzione Collega Assente');

CREATE TABLE IF NOT EXISTS public.intensifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_event_id uuid UNIQUE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  type_id uuid NOT NULL REFERENCES public.intensification_types(id) ON DELETE RESTRICT,
  replaced_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  work_date date NOT NULL,
  minutes integer NOT NULL CHECK (minutes > 0),
  note text DEFAULT '',
  approval_status text NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('APPROVED', 'PENDING', 'REJECTED')),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_intensifications_emp_date ON public.intensifications(employee_id, work_date);

-- 10. AUDIT LOG
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_email text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. TECH VAULT ISOLATO (SUPER PASSWORD MANUTENTORE)
-- Zero policy SELECT/INSERT/UPDATE per client: accessibile SOLO via RPC SECURITY DEFINER
CREATE TABLE IF NOT EXISTS public.tech_vault (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  salt_hex text NOT NULL,
  hash_hex text NOT NULL,
  iterations integer NOT NULL DEFAULT 100000,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  initialized_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- HELPER RBAC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND active = true LIMIT 1;
$$;

-- ============================================================================
-- ABILITAZIONE ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.institute_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plessi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kiosk_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.punches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intensification_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intensifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tech_vault ENABLE ROW LEVEL SECURITY;

-- Policies: DSGA, SEGRETERIA e AMMINISTRATIVO (permessi minimi per ruolo)
CREATE POLICY "admin_read_settings" ON public.institute_settings FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "dsga_write_settings" ON public.institute_settings FOR ALL USING (public.current_user_role() = 'DSGA') WITH CHECK (public.current_user_role() = 'DSGA');

CREATE POLICY "admin_read_periods" ON public.schedule_periods FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "dsga_write_periods" ON public.schedule_periods FOR ALL USING (public.current_user_role() = 'DSGA') WITH CHECK (public.current_user_role() = 'DSGA');

CREATE POLICY "admin_read_plessi" ON public.plessi FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "dsga_write_plessi" ON public.plessi FOR ALL USING (public.current_user_role() = 'DSGA') WITH CHECK (public.current_user_role() = 'DSGA');

CREATE POLICY "admin_read_profiles" ON public.profiles FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "dsga_write_profiles" ON public.profiles FOR ALL USING (public.current_user_role() = 'DSGA') WITH CHECK (public.current_user_role() = 'DSGA');

CREATE POLICY "admin_read_employees" ON public.employees FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "segr_write_employees" ON public.employees FOR INSERT WITH CHECK (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "segr_update_employees" ON public.employees FOR UPDATE USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA')) WITH CHECK (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "segr_delete_employees" ON public.employees FOR DELETE USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));

CREATE POLICY "admin_read_kiosks" ON public.kiosk_devices FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "dsga_write_kiosks" ON public.kiosk_devices FOR ALL USING (public.current_user_role() = 'DSGA') WITH CHECK (public.current_user_role() = 'DSGA');

CREATE POLICY "admin_read_punches" ON public.punches FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "admin_insert_punches" ON public.punches FOR INSERT WITH CHECK (
  public.current_user_role() IN ('DSGA', 'SEGRETERIA')
  OR (public.current_user_role() = 'AMMINISTRATIVO' AND approval_status = 'PENDING')
);
CREATE POLICY "segr_update_punches" ON public.punches FOR UPDATE USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA')) WITH CHECK (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "segr_delete_punches" ON public.punches FOR DELETE USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));

CREATE POLICY "admin_all_absences" ON public.absences FOR ALL USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO')) WITH CHECK (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));

CREATE POLICY "admin_read_int_types" ON public.intensification_types FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "dsga_write_int_types" ON public.intensification_types FOR ALL USING (public.current_user_role() = 'DSGA') WITH CHECK (public.current_user_role() = 'DSGA');

CREATE POLICY "admin_read_intensifications" ON public.intensifications FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));
CREATE POLICY "admin_insert_intensifications" ON public.intensifications FOR INSERT WITH CHECK (
  public.current_user_role() IN ('DSGA', 'SEGRETERIA')
  OR (public.current_user_role() = 'AMMINISTRATIVO' AND approval_status = 'PENDING')
);
CREATE POLICY "segr_update_intensifications" ON public.intensifications FOR UPDATE USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA')) WITH CHECK (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "segr_delete_intensifications" ON public.intensifications FOR DELETE USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));

CREATE POLICY "admin_read_audit" ON public.audit_logs FOR SELECT USING (public.current_user_role() IN ('DSGA', 'SEGRETERIA'));
CREATE POLICY "admin_insert_audit" ON public.audit_logs FOR INSERT WITH CHECK (public.current_user_role() IN ('DSGA', 'SEGRETERIA', 'AMMINISTRATIVO'));

-- ============================================================================
-- RPC KIOSK (Token dispositivo opaco, permessi minimi)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.kiosk_lookup_badge(p_device_token text, p_qr_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device public.kiosk_devices%ROWTYPE;
  v_emp public.employees%ROWTYPE;
  v_last_dir text;
  v_last_reason text;
  v_plesso_name text;
BEGIN
  SELECT * INTO v_device FROM public.kiosk_devices
  WHERE device_token_hash = encode(digest(p_device_token, 'sha256'), 'hex') AND active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Dispositivo Kiosk non autorizzato o disattivato');
  END IF;

  UPDATE public.kiosk_devices SET last_seen_at = now() WHERE id = v_device.id;

  SELECT * INTO v_emp FROM public.employees WHERE qr_token = p_qr_token AND active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Badge QR non valido o revocato');
  END IF;

  IF v_emp.contract_start IS NOT NULL AND CURRENT_DATE < v_emp.contract_start THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Contratto non ancora iniziato (decorrenza ' || to_char(v_emp.contract_start, 'DD/MM/YYYY') || ')');
  END IF;
  IF v_emp.contract_end IS NOT NULL AND CURRENT_DATE > v_emp.contract_end THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Contratto scaduto il ' || to_char(v_emp.contract_end, 'DD/MM/YYYY'));
  END IF;

  SELECT name INTO v_plesso_name FROM public.plessi WHERE id = v_device.plesso_id;

  SELECT direction, reason INTO v_last_dir, v_last_reason
  FROM public.punches
  WHERE employee_id = v_emp.id AND work_date = CURRENT_DATE
  ORDER BY punched_at DESC LIMIT 1;

  RETURN jsonb_build_object(
    'ok', true,
    'employee', jsonb_build_object(
      'id', v_emp.id,
      'first_name', v_emp.first_name,
      'last_name', v_emp.last_name,
      'qualification', v_emp.qualification
    ),
    'kiosk_plesso', jsonb_build_object('id', v_device.plesso_id, 'name', COALESCE(v_plesso_name, '')),
    'last_direction_today', v_last_dir,
    'last_reason_today', v_last_reason,
    'intensification_types', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'minutes', t.minutes,
        'requires_colleague', t.requires_colleague
      ) ORDER BY t.name)
      FROM public.intensification_types t WHERE t.active = true
    ), '[]'::jsonb),
    'colleagues', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id,
        'first_name', c.first_name,
        'last_name', c.last_name
      ) ORDER BY c.last_name, c.first_name)
      FROM public.employees c WHERE c.active = true AND c.id <> v_emp.id
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.kiosk_submit_punch(
  p_device_token text,
  p_client_event_id uuid,
  p_qr_token text,
  p_direction text,
  p_reason text DEFAULT 'STANDARD',
  p_note text DEFAULT '',
  p_punched_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device public.kiosk_devices%ROWTYPE;
  v_emp public.employees%ROWTYPE;
  v_last_dir text;
  v_last_reason text;
  v_is_inside boolean;
  v_work_date date;
  v_status text;
  v_punch_id uuid;
BEGIN
  SELECT * INTO v_device FROM public.kiosk_devices
  WHERE device_token_hash = encode(digest(p_device_token, 'sha256'), 'hex') AND active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Dispositivo Kiosk non autorizzato');
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE qr_token = p_qr_token AND active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Badge QR non valido o revocato');
  END IF;

  IF v_emp.contract_start IS NOT NULL AND CURRENT_DATE < v_emp.contract_start THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Contratto non ancora iniziato (decorrenza ' || to_char(v_emp.contract_start, 'DD/MM/YYYY') || ')');
  END IF;
  IF v_emp.contract_end IS NOT NULL AND CURRENT_DATE > v_emp.contract_end THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Contratto scaduto il ' || to_char(v_emp.contract_end, 'DD/MM/YYYY'));
  END IF;

  v_work_date := (p_punched_at AT TIME ZONE 'Europe/Rome')::date;

  SELECT direction, reason INTO v_last_dir, v_last_reason
  FROM public.punches
  WHERE employee_id = v_emp.id AND work_date = v_work_date
  ORDER BY punched_at DESC LIMIT 1;

  v_is_inside := v_last_dir IN ('IN', 'BREAK_IN');

  IF v_is_inside THEN
    IF p_direction NOT IN ('OUT', 'BREAK_OUT') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Stato incoerente: il dipendente risulta già IN SERVIZIO.');
    END IF;
    IF p_direction = 'BREAK_OUT' AND p_reason <> 'BREAK' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'L''uscita in pausa richiede la causale BREAK.');
    END IF;
    IF p_direction = 'OUT' AND p_reason NOT IN ('STANDARD', 'EARLY_OUT', 'OVERTIME', 'EXTERNAL_SERVICE') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Causale non valida per una timbratura di uscita.');
    END IF;
  ELSE
    IF p_direction = 'BREAK_IN' THEN
      IF v_last_dir IS DISTINCT FROM 'BREAK_OUT' OR p_reason <> 'BREAK' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Rientro da pausa non valido: il dipendente non è in pausa.');
      END IF;
    ELSIF p_direction <> 'IN' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Stato incoerente: il dipendente risulta FUORI SERVIZIO.');
    ELSE
      IF p_reason = 'EXTERNAL_SERVICE' AND (v_last_dir IS DISTINCT FROM 'OUT' OR v_last_reason IS DISTINCT FROM 'EXTERNAL_SERVICE') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Rientro da servizio esterno non valido.');
      END IF;
      IF p_reason NOT IN ('STANDARD', 'LATE_IN', 'SLIPPED', 'EXTERNAL_SERVICE') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Causale non valida per una timbratura di ingresso.');
      END IF;
    END IF;
  END IF;

  v_status := CASE WHEN p_reason IN ('LATE_IN', 'EARLY_OUT', 'SLIPPED', 'OVERTIME') THEN 'PENDING' ELSE 'APPROVED' END;

  INSERT INTO public.punches (
    client_event_id, employee_id, plesso_id, kiosk_device_id,
    punched_at, work_date, direction, reason, note, approval_status, is_manual
  ) VALUES (
    p_client_event_id, v_emp.id, v_device.plesso_id, v_device.id,
    p_punched_at, (p_punched_at AT TIME ZONE 'Europe/Rome')::date, p_direction, p_reason, COALESCE(p_note, ''), v_status, false
  )
  ON CONFLICT (client_event_id) DO NOTHING
  RETURNING id INTO v_punch_id;

  RETURN jsonb_build_object('ok', true, 'punch_id', v_punch_id, 'duplicate', v_punch_id IS NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.kiosk_verify_pin(p_device_token text, p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device public.kiosk_devices%ROWTYPE;
  v_calc_hash text;
BEGIN
  SELECT * INTO v_device FROM public.kiosk_devices
  WHERE device_token_hash = encode(digest(p_device_token, 'sha256'), 'hex') AND active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Dispositivo non trovato');
  END IF;

  v_calc_hash := encode(digest(v_device.pin_salt || ':' || p_pin, 'sha256'), 'hex');
  RETURN jsonb_build_object('ok', v_calc_hash = v_device.pin_hash);
END;
$$;

-- ============================================================================
-- RPC TECH VAULT (SUPER PASSWORD MANUTENTORE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.tech_vault_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.tech_vault%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.tech_vault WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('initialized', false, 'locked', false);
  END IF;
  RETURN jsonb_build_object(
    'initialized', true,
    'salt_hex', v_row.salt_hex,
    'iterations', v_row.iterations,
    'locked', v_row.locked_until IS NOT NULL AND v_row.locked_until > now(),
    'locked_until', v_row.locked_until
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.tech_vault_init(p_salt_hex text, p_hash_hex text, p_iterations integer DEFAULT 100000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tech_vault WHERE id = 1) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Wizard già completato e bloccato');
  END IF;

  INSERT INTO public.tech_vault (id, salt_hex, hash_hex, iterations)
  VALUES (1, p_salt_hex, p_hash_hex, p_iterations);

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.tech_vault_verify(p_hash_hex text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.tech_vault%ROWTYPE;
  v_attempts integer;
BEGIN
  SELECT * INTO v_row FROM public.tech_vault WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Super Password non configurata');
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Troppi tentativi falliti. Riprova dopo ' || to_char(v_row.locked_until AT TIME ZONE 'Europe/Rome', 'HH24:MI:SS'));
  END IF;

  IF v_row.hash_hex = p_hash_hex THEN
    UPDATE public.tech_vault SET failed_attempts = 0, locked_until = NULL WHERE id = 1;
    RETURN jsonb_build_object('ok', true);
  END IF;

  v_attempts := v_row.failed_attempts + 1;
  UPDATE public.tech_vault
  SET failed_attempts = v_attempts,
      locked_until = CASE WHEN v_attempts >= 5 THEN now() + interval '5 minutes' ELSE NULL END
  WHERE id = 1;

  RETURN jsonb_build_object('ok', false, 'error', 'Super Password errata (' || v_attempts || '/5)');
END;
$$;

CREATE OR REPLACE FUNCTION public.tech_vault_rotate(p_current_hash_hex text, p_new_salt_hex text, p_new_hash_hex text, p_new_iterations integer DEFAULT 100000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_verify jsonb;
BEGIN
  v_verify := public.tech_vault_verify(p_current_hash_hex);
  IF NOT COALESCE((v_verify->>'ok')::boolean, false) THEN
    RETURN v_verify;
  END IF;

  UPDATE public.tech_vault
  SET salt_hex = p_new_salt_hex,
      hash_hex = p_new_hash_hex,
      iterations = p_new_iterations,
      failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.kiosk_submit_intensification(
  p_device_token text,
  p_client_event_id uuid,
  p_qr_token text,
  p_type_id uuid,
  p_replaced_employee_id uuid DEFAULT NULL,
  p_note text DEFAULT '',
  p_punched_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device public.kiosk_devices%ROWTYPE;
  v_emp public.employees%ROWTYPE;
  v_type public.intensification_types%ROWTYPE;
  v_int_id uuid;
BEGIN
  SELECT * INTO v_device FROM public.kiosk_devices
  WHERE device_token_hash = encode(digest(p_device_token, 'sha256'), 'hex') AND active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Dispositivo Kiosk non autorizzato');
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE qr_token = p_qr_token AND active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Badge QR non valido o revocato');
  END IF;

  SELECT * INTO v_type FROM public.intensification_types WHERE id = p_type_id AND active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tipologia di intensificazione non valida o disattivata');
  END IF;

  IF v_type.requires_colleague AND (p_replaced_employee_id IS NULL OR p_replaced_employee_id = v_emp.id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Seleziona il collega sostituito.');
  END IF;

  INSERT INTO public.intensifications (
    client_event_id, employee_id, type_id, replaced_employee_id,
    work_date, minutes, note, approval_status
  ) VALUES (
    p_client_event_id, v_emp.id, v_type.id, p_replaced_employee_id,
    (p_punched_at AT TIME ZONE 'Europe/Rome')::date, v_type.minutes, COALESCE(p_note, ''), 'PENDING'
  )
  ON CONFLICT (client_event_id) DO NOTHING
  RETURNING id INTO v_int_id;

  RETURN jsonb_build_object('ok', true, 'intensification_id', v_int_id, 'duplicate', v_int_id IS NULL);
END;
$$;

GRANT EXECUTE ON FUNCTION public.kiosk_lookup_badge(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kiosk_submit_punch(text, uuid, text, text, text, text, timestamptz) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kiosk_submit_intensification(text, uuid, text, uuid, uuid, text, timestamptz) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kiosk_verify_pin(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tech_vault_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tech_vault_init(text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tech_vault_verify(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tech_vault_rotate(text, text, text, integer) TO anon, authenticated;
