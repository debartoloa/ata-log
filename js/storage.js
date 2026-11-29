/**
 * ATALog — LocalDemoAdapter (IndexedDB)
 * Consente l'uso completo offline-ready / dimostrativo della PWA senza configurare Supabase.
 * Seed v2: IIS Mattei-Garibaldi-Alfano e L.S. Mormanno (4 plessi, 12 ATA, contratti TD/TI).
 */

import { toLocalDateStr, formatDateIT } from './config.js';

const DEMO_DB_NAME = 'atalog_demo_db';
const DEMO_DB_VERSION = 1;
const STORE_STATE = 'state';
const SEED_VERSION = 2;

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function generateQrToken() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return (
    'ATA-' +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join('')
  );
}

function isoAtToday(hour, minute) {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function makeEmp({
  id,
  first_name,
  last_name,
  qualification = 'COLLABORATORE_SCOLASTICO',
  plesso_id,
  regime_type = '5x712',
  weekly_hours = 36,
  daily_minutes = 432,
  work_days = [1, 2, 3, 4, 5],
  default_shift = 'MATTINA',
  contract_type = 'TI',
  contract_start = null,
  contract_end = null,
  qr_token
}) {
  return {
    id,
    first_name,
    last_name,
    qualification,
    plesso_id,
    regime_type,
    weekly_hours,
    daily_minutes,
    work_days,
    default_shift,
    contract_type,
    contract_start,
    contract_end,
    qr_token,
    qr_issued_at: new Date().toISOString(),
    active: true
  };
}

function createInitialSeed() {
  const today = toLocalDateStr();
  const pMattei = 'plesso-mattei';
  const pAlfano = 'plesso-alfano';
  const pGaribaldi = 'plesso-garibaldi';
  const pMormanno = 'plesso-mormanno';

  const employees = [
    makeEmp({
      id: 'emp-debartolo',
      first_name: 'Angelo',
      last_name: 'De Bartolo',
      qualification: 'ASSISTENTE_TECNICO',
      plesso_id: pMattei,
      contract_type: 'TD_3006',
      contract_start: '2026-09-01',
      contract_end: '2027-06-30',
      qr_token: 'ATA-MATTEI-DEBARTOLO'
    }),
    makeEmp({ id: 'emp-pittari', first_name: 'Domenico', last_name: 'Pittari', plesso_id: pMattei, qr_token: 'ATA-MATTEI-PITTARI' }),
    makeEmp({ id: 'emp-fittipaldi', first_name: 'Giuseppina', last_name: 'Fittipaldi', qualification: 'ASSISTENTE_AMMINISTRATIVO', plesso_id: pMattei, qr_token: 'ATA-MATTEI-FITTIPALDI' }),
    makeEmp({ id: 'emp-martire', first_name: 'Lucia', last_name: 'Martire', qualification: 'ASSISTENTE_AMMINISTRATIVO', plesso_id: pMattei, qr_token: 'ATA-MATTEI-MARTIRE' }),
    makeEmp({ id: 'emp-debarti', first_name: 'Isabella', last_name: 'De Barti', plesso_id: pMattei, qr_token: 'ATA-MATTEI-DEBARTI' }),
    makeEmp({ id: 'emp-mele', first_name: 'Nicolino', last_name: 'Mele', plesso_id: pMattei, regime_type: '6x600', daily_minutes: 360, work_days: [1, 2, 3, 4, 5, 6], qr_token: 'ATA-MATTEI-MELE' }),
    makeEmp({ id: 'emp-stamato', first_name: 'Massimo', last_name: 'Stamato', plesso_id: pMattei, default_shift: 'POMERIGGIO', qr_token: 'ATA-MATTEI-STAMATO' }),
    makeEmp({ id: 'emp-buccino', first_name: 'Teresa', last_name: 'Buccino', plesso_id: pMattei, qr_token: 'ATA-MATTEI-BUCCINO' }),
    makeEmp({ id: 'emp-grosso', first_name: 'Lina', last_name: 'Grosso', plesso_id: pMattei, qr_token: 'ATA-MATTEI-GROSSO' }),
    makeEmp({ id: 'emp-valicenti', first_name: 'Maria', last_name: 'Valicenti', plesso_id: pAlfano, qr_token: 'ATA-ALFANO-VALICENTI' }),
    makeEmp({ id: 'emp-vico', first_name: 'Aldo', last_name: 'Vico', plesso_id: pGaribaldi, qr_token: 'ATA-GARIBALDI-VICO' }),
    makeEmp({ id: 'emp-frega', first_name: 'Gabriele', last_name: 'Frega', plesso_id: pMormanno, qr_token: 'ATA-MORMANNO-FREGA' })
  ];

  const punches = [
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-debartolo',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(7, 45),
      work_date: today,
      direction: 'IN',
      reason: 'STANDARD',
      note: '',
      approval_status: 'APPROVED',
      is_manual: false
    },
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-pittari',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(8, 30),
      work_date: today,
      direction: 'IN',
      reason: 'SLIPPED',
      note: 'Apertura laboratori su disposizione DSGA',
      approval_status: 'PENDING',
      is_manual: false
    },
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-fittipaldi',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(7, 40),
      work_date: today,
      direction: 'IN',
      reason: 'STANDARD',
      note: '',
      approval_status: 'APPROVED',
      is_manual: false
    },
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-fittipaldi',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(15, 45),
      work_date: today,
      direction: 'OUT',
      reason: 'OVERTIME',
      note: 'Pratiche supplenze ATA',
      approval_status: 'PENDING',
      is_manual: false
    },
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-valicenti',
      plesso_id: pAlfano,
      kiosk_device_id: 'kiosk-alfano',
      punched_at: isoAtToday(7, 50),
      work_date: today,
      direction: 'IN',
      reason: 'STANDARD',
      note: '',
      approval_status: 'APPROVED',
      is_manual: false
    }
  ];

  const absences = [
    {
      id: uuid(),
      employee_id: 'emp-buccino',
      start_date: today,
      end_date: today,
      type: 'FERIE',
      note: 'Ferie autorizzate',
      created_at: new Date().toISOString()
    }
  ];

  return {
    seed_version: SEED_VERSION,
    institute_settings: {
      id: 1,
      institute_name: 'IIS Mattei-Garibaldi-Alfano e L.S. Mormanno',
      tolerance_minutes: 5,
      break_threshold_minutes: 360,
      break_duration_minutes: 30,
      break_mode: 'auto_deduct',
      kiosk_autoconfirm_seconds: 60,
      school_year_start_month: 9,
      default_regime: '5x712'
    },
    plessi: [
      { id: pMattei, name: 'Sede Principale Mattei', code: 'MATTEI', address: 'Via delle Querce', active: true },
      { id: pAlfano, name: 'Liceo Artistico Alfano', code: 'ALFANO', address: 'Via Polisportivo, 20', active: true },
      { id: pGaribaldi, name: 'Liceo Classico Garibaldi', code: 'GARIBALDI', address: 'Via Roma', active: true },
      { id: pMormanno, name: 'Liceo Scientifico Mormanno', code: 'MORMANNO', address: 'via J.F.Kennedy', active: true }
    ],
    schedule_periods: [],
    profiles: [
      { id: 'user-dsga', email: 'dsga@scuola.edu.it', full_name: 'Dott.ssa Di Buono Maria (DSGA)', role: 'DSGA', active: true, demo_pwd: 'dsga1234' },
      { id: 'user-segr', email: 'segreteria@scuola.edu.it', full_name: 'Ufficio Segreteria ATA', role: 'SEGRETERIA', active: true, demo_pwd: 'segr1234' }
    ],
    employees,
    kiosk_devices: [
      { id: 'kiosk-mattei', name: 'Portineria Sede Principale Mattei', plesso_id: pMattei, device_token: 'KIOSK-MATTEI-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() },
      { id: 'kiosk-alfano', name: 'Portineria Liceo Artistico Alfano', plesso_id: pAlfano, device_token: 'KIOSK-ALFANO-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() },
      { id: 'kiosk-garibaldi', name: 'Portineria Liceo Classico Garibaldi', plesso_id: pGaribaldi, device_token: 'KIOSK-GARIBALDI-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() },
      { id: 'kiosk-mormanno', name: 'Portineria L.S. Mormanno', plesso_id: pMormanno, device_token: 'KIOSK-MORMANNO-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() }
    ],
    punches,
    absences,
    audit_logs: [
      {
        id: uuid(),
        actor_email: 'dsga@scuola.edu.it',
        actor_role: 'DSGA',
        action: 'SEED_INIT',
        entity_type: 'system',
        entity_id: 'demo-v2',
        before_data: null,
        after_data: { message: 'Dati simulazione IIS Mattei-Garibaldi-Alfano e L.S. Mormanno inizializzati' },
        created_at: new Date().toISOString()
      }
    ]
  };
}

function openDemoDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DEMO_DB_NAME, DEMO_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function validateEmployeeContract(emp, dateStr = toLocalDateStr()) {
  if (emp.contract_start && dateStr < emp.contract_start) {
    throw new Error(`Contratto non ancora attivo (decorrenza ${formatDateIT(emp.contract_start)}).`);
  }
  if (emp.contract_end && dateStr > emp.contract_end) {
    throw new Error(`Contratto scaduto il ${formatDateIT(emp.contract_end)}. Rivolgersi alla Segreteria.`);
  }
}

export class LocalDemoAdapter {
  async _load() {
    const db = await openDemoDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const req = tx.objectStore(STORE_STATE).get('root');
      req.onsuccess = async () => {
        if (req.result?.data && req.result.data.seed_version === SEED_VERSION) {
          resolve(req.result.data);
        } else {
          const seed = createInitialSeed();
          await this._save(seed);
          resolve(seed);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  async _save(data) {
    const db = await openDemoDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      tx.objectStore(STORE_STATE).put({ id: 'root', data });
      tx.oncomplete = () => resolve(data);
      tx.onerror = () => reject(tx.error);
    });
  }

  async signIn(email, password) {
    const db = await this._load();
    const user = db.profiles.find(
      (p) => p.email.toLowerCase() === email.trim().toLowerCase() && p.active !== false
    );
    if (!user || (user.demo_pwd && user.demo_pwd !== password)) {
      throw new Error('Credenziali non valide. (Demo DSGA: dsga@scuola.edu.it / dsga1234 | Segreteria: segreteria@scuola.edu.it / segr1234)');
    }
    return {
      user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role }
    };
  }

  async resetPassword(email) {
    const db = await this._load();
    const exists = db.profiles.some((p) => p.email.toLowerCase() === email.trim().toLowerCase());
    if (!exists) throw new Error('Email non trovata tra le utenze abilitate.');
    return { ok: true, message: 'In modalità Demo usa le credenziali predefinite o il pannello Manutentore.' };
  }

  async loadAdminBundle() {
    const db = await this._load();
    return {
      settings: db.institute_settings,
      plessi: db.plessi,
      schedulePeriods: db.schedule_periods,
      employees: db.employees,
      punches: db.punches,
      absences: db.absences,
      kiosks: db.kiosk_devices.map(({ pin, ...rest }) => rest),
      profiles: db.profiles.map(({ demo_pwd, ...rest }) => rest),
      auditLogs: db.audit_logs.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    };
  }

  async kioskLookupBadge(deviceToken, qrToken) {
    const db = await this._load();
    const kiosk = db.kiosk_devices.find((k) => k.device_token === deviceToken && k.active);
    if (!kiosk) throw new Error('Dispositivo Kiosk non autorizzato o disattivato.');

    const emp = db.employees.find((e) => e.qr_token === qrToken && e.active !== false);
    if (!emp) throw new Error('Badge QR non riconosciuto o revocato.');

    const today = toLocalDateStr();
    validateEmployeeContract(emp, today);

    const todayPunches = db.punches
      .filter((p) => p.employee_id === emp.id && p.work_date === today)
      .sort((a, b) => new Date(b.punched_at) - new Date(a.punched_at));

    const plesso = db.plessi.find((pl) => pl.id === kiosk.plesso_id);
    return {
      ok: true,
      employee: {
        id: emp.id,
        first_name: emp.first_name,
        last_name: emp.last_name,
        qualification: emp.qualification
      },
      kiosk_plesso: { id: kiosk.plesso_id, name: plesso?.name || 'Plesso' },
      last_direction_today: todayPunches[0]?.direction || null,
      autoconfirm_seconds: db.institute_settings.kiosk_autoconfirm_seconds ?? 60
    };
  }

  async kioskSubmitPunch(payload) {
    const db = await this._load();
    const kiosk = db.kiosk_devices.find((k) => k.device_token === payload.device_token && k.active);
    if (!kiosk) throw new Error('Dispositivo Kiosk non autorizzato.');

    const emp = db.employees.find((e) => e.qr_token === payload.qr_token && e.active !== false);
    if (!emp) throw new Error('Badge QR non valido o revocato.');

    const punchedAt = payload.punched_at || new Date().toISOString();
    validateEmployeeContract(emp, toLocalDateStr(punchedAt));

    if (db.punches.some((p) => p.client_event_id === payload.client_event_id)) {
      return { ok: true, duplicate: true };
    }

    const needsApproval = ['LATE_IN', 'EARLY_OUT', 'SLIPPED', 'OVERTIME'].includes(payload.reason);
    const punch = {
      id: uuid(),
      client_event_id: payload.client_event_id,
      employee_id: emp.id,
      plesso_id: kiosk.plesso_id,
      kiosk_device_id: kiosk.id,
      punched_at: punchedAt,
      work_date: toLocalDateStr(punchedAt),
      direction: payload.direction,
      reason: payload.reason || 'STANDARD',
      note: payload.note || '',
      approval_status: needsApproval ? 'PENDING' : 'APPROVED',
      is_manual: false,
      created_at: new Date().toISOString()
    };
    db.punches.push(punch);
    await this._save(db);
    return { ok: true, punch_id: punch.id, duplicate: false };
  }

  async kioskVerifyPin(deviceToken, pin) {
    const db = await this._load();
    const kiosk = db.kiosk_devices.find((k) => k.device_token === deviceToken && k.active);
    if (!kiosk) return false;
    return kiosk.pin === String(pin);
  }

  async saveEmployee(emp, actor) {
    const db = await this._load();
    if (emp.id) {
      const idx = db.employees.findIndex((e) => e.id === emp.id);
      if (idx === -1) throw new Error('Dipendente non trovato.');
      const before = { ...db.employees[idx] };
      db.employees[idx] = { ...before, ...emp };
      this._pushAudit(db, actor, 'UPDATE_EMPLOYEE', 'employee', emp.id, before, db.employees[idx]);
    } else {
      const created = {
        ...emp,
        id: uuid(),
        qr_token: generateQrToken(),
        qr_issued_at: new Date().toISOString(),
        active: true
      };
      db.employees.push(created);
      this._pushAudit(db, actor, 'CREATE_EMPLOYEE', 'employee', created.id, null, created);
    }
    await this._save(db);
    return { ok: true };
  }

  async regenerateQrToken(employeeId, actor) {
    const db = await this._load();
    const emp = db.employees.find((e) => e.id === employeeId);
    if (!emp) throw new Error('Dipendente non trovato.');
    const oldToken = emp.qr_token;
    emp.qr_token = generateQrToken();
    emp.qr_issued_at = new Date().toISOString();
    this._pushAudit(db, actor, 'REGENERATE_QR', 'employee', emp.id, { qr_token: oldToken }, { qr_token: emp.qr_token });
    await this._save(db);
    return emp.qr_token;
  }

  async saveManualPunch(punchData, actor) {
    const db = await this._load();
    if (punchData.id) {
      const idx = db.punches.findIndex((p) => p.id === punchData.id);
      if (idx === -1) throw new Error('Timbratura non trovata.');
      const before = { ...db.punches[idx] };
      db.punches[idx] = { ...before, ...punchData, is_manual: true };
      this._pushAudit(db, actor, 'EDIT_PUNCH', 'punch', punchData.id, before, db.punches[idx]);
    } else {
      const created = {
        id: uuid(),
        client_event_id: uuid(),
        ...punchData,
        approval_status: punchData.approval_status || 'APPROVED',
        is_manual: true,
        created_by: actor.id,
        created_at: new Date().toISOString()
      };
      db.punches.push(created);
      this._pushAudit(db, actor, 'MANUAL_PUNCH', 'punch', created.id, null, created);
    }
    await this._save(db);
    return { ok: true };
  }

  async deletePunch(punchId, actor) {
    const db = await this._load();
    const idx = db.punches.findIndex((p) => p.id === punchId);
    if (idx === -1) throw new Error('Timbratura non trovata.');
    const before = db.punches[idx];
    db.punches.splice(idx, 1);
    this._pushAudit(db, actor, 'DELETE_PUNCH', 'punch', punchId, before, null);
    await this._save(db);
    return { ok: true };
  }

  async setPunchApproval(punchId, status, approvalNote, actor) {
    const db = await this._load();
    const p = db.punches.find((item) => item.id === punchId);
    if (!p) throw new Error('Timbratura non trovata.');
    const before = { approval_status: p.approval_status, approval_note: p.approval_note };
    p.approval_status = status;
    p.approval_note = approvalNote || '';
    p.approved_by = actor.id;
    p.approved_at = new Date().toISOString();
    this._pushAudit(db, actor, `APPROVAL_${status}`, 'punch', punchId, before, { approval_status: status, approval_note: p.approval_note });
    await this._save(db);
    return { ok: true };
  }

  async saveAbsence(absence, actor) {
    const db = await this._load();
    const created = {
      id: uuid(),
      ...absence,
      created_by: actor.id,
      created_at: new Date().toISOString()
    };
    db.absences.push(created);
    this._pushAudit(db, actor, 'CREATE_ABSENCE', 'absence', created.id, null, created);
    await this._save(db);
    return { ok: true };
  }

  async deleteAbsence(id, actor) {
    const db = await this._load();
    const idx = db.absences.findIndex((a) => a.id === id);
    if (idx !== -1) {
      const before = db.absences[idx];
      db.absences.splice(idx, 1);
      this._pushAudit(db, actor, 'DELETE_ABSENCE', 'absence', id, before, null);
      await this._save(db);
    }
    return { ok: true };
  }

  async saveSettings(newSettings, actor) {
    const db = await this._load();
    const before = { ...db.institute_settings };
    db.institute_settings = { ...before, ...newSettings };
    this._pushAudit(db, actor, 'UPDATE_SETTINGS', 'settings', '1', before, db.institute_settings);
    await this._save(db);
    return { ok: true };
  }

  async savePlesso(plesso, actor) {
    const db = await this._load();
    const created = { id: uuid(), ...plesso, active: true };
    db.plessi.push(created);
    this._pushAudit(db, actor, 'CREATE_PLESSO', 'plesso', created.id, null, created);
    await this._save(db);
    return { ok: true };
  }

  async saveSchedulePeriod(period, actor) {
    const db = await this._load();
    const created = { id: uuid(), ...period };
    db.schedule_periods.push(created);
    this._pushAudit(db, actor, 'CREATE_PERIOD', 'schedule_period', created.id, null, created);
    await this._save(db);
    return { ok: true };
  }

  async deleteSchedulePeriod(id, actor) {
    const db = await this._load();
    db.schedule_periods = db.schedule_periods.filter((p) => p.id !== id);
    this._pushAudit(db, actor, 'DELETE_PERIOD', 'schedule_period', id, null, null);
    await this._save(db);
    return { ok: true };
  }

  async registerKioskDevice({ name, plesso_id, pin }, actor) {
    const db = await this._load();
    const token = 'KIOSK-' + generateQrToken().slice(4);
    const device = {
      id: uuid(),
      name,
      plesso_id,
      device_token: token,
      pin: String(pin || '1234'),
      active: true,
      created_at: new Date().toISOString()
    };
    db.kiosk_devices.push(device);
    this._pushAudit(db, actor, 'REGISTER_KIOSK', 'kiosk_device', device.id, null, { name, plesso_id });
    await this._save(db);
    return { ...device, device_token: token };
  }

  async saveAdminProfile({ email, full_name, role, demo_pwd }, actor) {
    const db = await this._load();
    if (db.profiles.some((p) => p.email.toLowerCase() === email.toLowerCase())) {
      throw new Error('Esiste già un account con questa email.');
    }
    const created = {
      id: uuid(),
      email: email.trim().toLowerCase(),
      full_name,
      role,
      active: true,
      demo_pwd: demo_pwd || 'segr1234'
    };
    db.profiles.push(created);
    this._pushAudit(db, actor, 'CREATE_ADMIN_USER', 'profile', created.id, null, { email: created.email, role });
    await this._save(db);
    return { ok: true };
  }

  async resetDemoAdminPassword(email, newPassword) {
    const db = await this._load();
    const user = db.profiles.find((p) => p.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) throw new Error('Account non trovato.');
    user.demo_pwd = newPassword;
    this._pushAudit(db, { email: 'SUPERADMIN', role: 'SUPERADMIN' }, 'SUPERADMIN_PWD_RESET', 'profile', user.id, null, { email: user.email });
    await this._save(db);
    return { ok: true };
  }

  _pushAudit(db, actor, action, entityType, entityId, beforeData, afterData) {
    db.audit_logs.push({
      id: uuid(),
      actor_id: actor?.id || null,
      actor_email: actor?.email || 'system',
      actor_role: actor?.role || 'SYSTEM',
      action,
      entity_type: entityType,
      entity_id: String(entityId),
      before_data: beforeData,
      after_data: afterData,
      created_at: new Date().toISOString()
    });
  }
}
