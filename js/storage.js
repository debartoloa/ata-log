/**
 * ATALog — LocalDemoAdapter (IndexedDB)
 * Consente l'uso completo offline-ready / dimostrativo della PWA senza configurare Supabase.
 * Seed v3: IIS Mattei-Garibaldi-Alfano e L.S. Mormanno (4 plessi, 12 ATA, ruoli aggiornati,
 *         orario tipico 08:00-14:00 6x600, dati vitali Settembre 2026 + Legge 104 + Malattia).
 */

import { toLocalDateStr, formatDateIT } from './config.js';

const DEMO_DB_NAME = 'atalog_demo_db';
const DEMO_DB_VERSION = 1;
const STORE_STATE = 'state';
const SEED_VERSION = 5;

export function assertRole(actor, allowedRoles, operation = 'Operazione') {
  if (!actor || !allowedRoles.includes(actor.role)) {
    throw new Error(`Permesso negato (${operation}): ruolo "${actor?.role || 'Sconosciuto'}" non autorizzato.`);
  }
}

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

function isoAtDate(dateStr, hour, minute) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute, 0, 0).toISOString();
}

function makeEmp({
  id,
  first_name,
  last_name,
  qualification = 'COLLABORATORE_SCOLASTICO',
  plesso_id,
  regime_type = '6x600',
  weekly_hours = 36,
  daily_minutes = 360,
  work_days = [1, 2, 3, 4, 5, 6],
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

function buildSeptemberSimulation(employees, absences) {
  const punches = [];
  const absenceSet = new Set();
  for (const ab of absences) {
    const cur = new Date(`${ab.start_date}T12:00:00`);
    const end = new Date(`${ab.end_date}T12:00:00`);
    while (cur <= end) {
      absenceSet.add(`${ab.employee_id}:${toLocalDateStr(cur)}`);
      cur.setDate(cur.getDate() + 1);
    }
  }

  const kioskByPlesso = {
    'plesso-mattei': 'kiosk-mattei',
    'plesso-alfano': 'kiosk-alfano',
    'plesso-garibaldi': 'kiosk-garibaldi',
    'plesso-mormanno': 'kiosk-mormanno'
  };

  // Settembre 2026: dal 2026-09-01 al 2026-09-30 (Lunedì-Sabato)
  for (let day = 1; day <= 30; day++) {
    const dateStr = `2026-09-${String(day).padStart(2, '0')}`;
    const dow = new Date(`${dateStr}T12:00:00`).getDay(); // 0=Dom
    if (dow === 0) continue;

    employees.forEach((emp, idx) => {
      if (absenceSet.has(`${emp.id}:${dateStr}`)) return;
      if (emp.contract_start && dateStr < emp.contract_start) return;
      if (emp.contract_end && dateStr > emp.contract_end) return;

      const kioskId = kioskByPlesso[emp.plesso_id] || 'kiosk-mattei';
      const seed = (day * 31 + idx * 17) % 100;

      // Variazioni realistiche di vitalità (orari standard 08:00-14:00 con tolleranza +/- 3m, scivolamenti, straordinari, permessi)
      let inH = 8;
      let inM = (seed % 5) - 2; // -2 .. +2 min (es. 07:58 .. 08:02)
      let outH = 14;
      let outM = (seed % 5) - 2;
      let inReason = 'STANDARD';
      let outReason = 'STANDARD';
      let inNote = '';
      let outNote = '';
      let approval = 'APPROVED';
      let isManual = false;

      if (emp.default_shift === 'POMERIGGIO' && day % 2 === 0) {
        inH = 13; inM = 30;
        outH = 19; outM = 30;
        inReason = 'SLIPPED';
        outReason = 'SLIPPED';
        inNote = 'Turno pomeridiano apertura palestra';
      } else if (seed >= 88) {
        // Prolungamento / Straordinario (35-45 min)
        outH = 14;
        outM = 35 + (seed % 10);
        outReason = 'OVERTIME';
        outNote = day % 2 === 0 ? 'Supporto riunione dipartimento' : 'Pulizia straordinaria laboratori';
        approval = day <= 20 ? 'APPROVED' : 'PENDING';
      } else if (seed >= 80 && seed < 84) {
        // Orario scivolato 08:30 - 14:30 (saldo 0)
        inH = 8; inM = 30;
        outH = 14; outM = 30;
        inReason = 'SLIPPED';
        outReason = 'SLIPPED';
        inNote = 'Orario scivolato concordato';
      } else if (seed >= 75 && seed < 78) {
        // Uscita anticipata per permesso breve
        outH = 13; outM = 15;
        outReason = 'EARLY_OUT';
        outNote = 'Permesso breve motivi personali';
        approval = 'APPROVED';
      } else if (seed === 42) {
        // Ingresso posticipato lieve (12 min)
        inH = 8; inM = 12;
        inReason = 'LATE_IN';
        inNote = 'Ritardo autobus extraurbano';
      } else if (seed === 15) {
        // Dimenticanza timbratura inserita manualmente dalla Segreteria
        isManual = true;
        outNote = 'Timbratura integrata da Segreteria';
      }

      if (inM < 0) {
        inH -= 1;
        inM += 60;
      }
      if (outM < 0) {
        outH -= 1;
        outM += 60;
      }

      punches.push({
        id: uuid(),
        client_event_id: uuid(),
        employee_id: emp.id,
        plesso_id: emp.plesso_id,
        kiosk_device_id: kioskId,
        punched_at: isoAtDate(dateStr, inH, inM),
        work_date: dateStr,
        direction: 'IN',
        reason: inReason,
        note: inNote,
        approval_status: inReason === 'STANDARD' ? 'APPROVED' : approval,
        is_manual: isManual
      });

      punches.push({
        id: uuid(),
        client_event_id: uuid(),
        employee_id: emp.id,
        plesso_id: emp.plesso_id,
        kiosk_device_id: kioskId,
        punched_at: isoAtDate(dateStr, outH, outM),
        work_date: dateStr,
        direction: 'OUT',
        reason: outReason,
        note: outNote,
        approval_status: outReason === 'STANDARD' ? 'APPROVED' : approval,
        is_manual: isManual
      });
    });
  }

  return punches;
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
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pMattei,
      contract_type: 'TD_3006',
      contract_start: '2026-09-01',
      contract_end: '2027-06-30',
      qr_token: 'ATA-MATTEI-DEBARTOLO'
    }),
    makeEmp({
      id: 'emp-pittari',
      first_name: 'Domenico',
      last_name: 'Pittari',
      qualification: 'ASSISTENTE_TECNICO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-PITTARI'
    }),
    makeEmp({
      id: 'emp-fittipaldi',
      first_name: 'Giuseppina',
      last_name: 'Fittipaldi',
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-FITTIPALDI'
    }),
    makeEmp({
      id: 'emp-martire',
      first_name: 'Lucia',
      last_name: 'Martire',
      qualification: 'ASSISTENTE_AMMINISTRATIVO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-MARTIRE'
    }),
    makeEmp({
      id: 'emp-debarti',
      first_name: 'Isabella',
      last_name: 'De Barti',
      qualification: 'ASSISTENTE_AMMINISTRATIVO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-DEBARTI'
    }),
    makeEmp({
      id: 'emp-mele',
      first_name: 'Nicolino',
      last_name: 'Mele',
      qualification: 'ASSISTENTE_AMMINISTRATIVO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-MELE'
    }),
    makeEmp({
      id: 'emp-stamato',
      first_name: 'Massimo',
      last_name: 'Stamato',
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pMattei,
      default_shift: 'POMERIGGIO',
      qr_token: 'ATA-MATTEI-STAMATO'
    }),
    makeEmp({
      id: 'emp-buccino',
      first_name: 'Teresa',
      last_name: 'Buccino',
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-BUCCINO'
    }),
    makeEmp({
      id: 'emp-grosso',
      first_name: 'Lina',
      last_name: 'Grosso',
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pMattei,
      qr_token: 'ATA-MATTEI-GROSSO'
    }),
    makeEmp({
      id: 'emp-valicenti',
      first_name: 'Maria',
      last_name: 'Valicenti',
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pAlfano,
      qr_token: 'ATA-ALFANO-VALICENTI'
    }),
    makeEmp({
      id: 'emp-vico',
      first_name: 'Aldo',
      last_name: 'Vico',
      qualification: 'ASSISTENTE_TECNICO',
      plesso_id: pGaribaldi,
      qr_token: 'ATA-GARIBALDI-VICO'
    }),
    makeEmp({
      id: 'emp-frega',
      first_name: 'Gabriele',
      last_name: 'Frega',
      qualification: 'COLLABORATORE_SCOLASTICO',
      plesso_id: pMormanno,
      qr_token: 'ATA-MORMANNO-FREGA'
    })
  ];

  // Assenze: Buccino e Stamato (L. 104 3 gg/mese), Fittipaldi (malattia ricorrente)
  const absences = [
    // Settembre 2026 - Buccino Teresa (3 gg L.104)
    { id: uuid(), employee_id: 'emp-buccino', start_date: '2026-09-07', end_date: '2026-09-07', type: 'PERMESSO_104', note: 'Legge 104/92 (1/3 settembre)', created_at: '2026-09-01T08:00:00Z' },
    { id: uuid(), employee_id: 'emp-buccino', start_date: '2026-09-16', end_date: '2026-09-16', type: 'PERMESSO_104', note: 'Legge 104/92 (2/3 settembre)', created_at: '2026-09-01T08:00:00Z' },
    { id: uuid(), employee_id: 'emp-buccino', start_date: '2026-09-25', end_date: '2026-09-25', type: 'PERMESSO_104', note: 'Legge 104/92 (3/3 settembre)', created_at: '2026-09-01T08:00:00Z' },

    // Settembre 2026 - Stamato Massimo (3 gg L.104)
    { id: uuid(), employee_id: 'emp-stamato', start_date: '2026-09-04', end_date: '2026-09-04', type: 'PERMESSO_104', note: 'Legge 104/92 (1/3 settembre)', created_at: '2026-09-01T08:00:00Z' },
    { id: uuid(), employee_id: 'emp-stamato', start_date: '2026-09-14', end_date: '2026-09-15', type: 'PERMESSO_104', note: 'Legge 104/92 (2-3/3 settembre)', created_at: '2026-09-01T08:00:00Z' },

    // Settembre 2026 - Fittipaldi Giuseppina (episodi di malattia)
    { id: uuid(), employee_id: 'emp-fittipaldi', start_date: '2026-09-09', end_date: '2026-09-10', type: 'MALATTIA', note: 'Certificato medico prot. INPS #4412', created_at: '2026-09-09T07:30:00Z' },
    { id: uuid(), employee_id: 'emp-fittipaldi', start_date: '2026-09-22', end_date: '2026-09-23', type: 'MALATTIA', note: 'Certificato medico prot. INPS #4890', created_at: '2026-09-22T07:30:00Z' },

    // Oggi (visibile subito in "Quadro Presenze")
    { id: uuid(), employee_id: 'emp-buccino', start_date: today, end_date: today, type: 'PERMESSO_104', note: 'Legge 104/92 mensile', created_at: new Date().toISOString() },
    { id: uuid(), employee_id: 'emp-fittipaldi', start_date: today, end_date: today, type: 'MALATTIA', note: 'Assenza per malattia comunicata', created_at: new Date().toISOString() }
  ];

  const septemberPunches = buildSeptemberSimulation(employees, absences);

  const todayPunches = [
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-debartolo',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(7, 58),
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
      employee_id: 'emp-martire',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(7, 59),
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
      employee_id: 'emp-martire',
      plesso_id: pMattei,
      kiosk_device_id: 'kiosk-mattei',
      punched_at: isoAtToday(14, 40),
      work_date: today,
      direction: 'OUT',
      reason: 'OVERTIME',
      note: 'Pratiche graduatorie ATA',
      approval_status: 'PENDING',
      is_manual: false
    },
    {
      id: uuid(),
      client_event_id: uuid(),
      employee_id: 'emp-valicenti',
      plesso_id: pAlfano,
      kiosk_device_id: 'kiosk-alfano',
      punched_at: isoAtToday(8, 1),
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
      employee_id: 'emp-vico',
      plesso_id: pGaribaldi,
      kiosk_device_id: 'kiosk-garibaldi',
      punched_at: isoAtToday(8, 0),
      work_date: today,
      direction: 'IN',
      reason: 'STANDARD',
      note: '',
      approval_status: 'APPROVED',
      is_manual: false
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
      open_punch_policy: 'block_until_fixed',
      school_year_start_month: 9,
      default_regime: '6x600'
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
      { id: 'user-segr', email: 'segreteria@scuola.edu.it', full_name: 'Ufficio Segreteria ATA', role: 'SEGRETERIA', active: true, demo_pwd: 'segr1234' },
      { id: 'user-amm1', email: 'martire@scuola.edu.it', full_name: 'Lucia Martire (Amministrativo)', role: 'AMMINISTRATIVO', active: true, demo_pwd: 'amm1234' }
    ],
    employees,
    kiosk_devices: [
      { id: 'kiosk-mattei', name: 'Portineria Sede Principale Mattei', plesso_id: pMattei, device_token: 'KIOSK-MATTEI-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() },
      { id: 'kiosk-alfano', name: 'Portineria Liceo Artistico Alfano', plesso_id: pAlfano, device_token: 'KIOSK-ALFANO-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() },
      { id: 'kiosk-garibaldi', name: 'Portineria Liceo Classico Garibaldi', plesso_id: pGaribaldi, device_token: 'KIOSK-GARIBALDI-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() },
      { id: 'kiosk-mormanno', name: 'Portineria L.S. Mormanno', plesso_id: pMormanno, device_token: 'KIOSK-MORMANNO-01', pin: '1234', active: true, last_seen_at: new Date().toISOString() }
    ],
    punches: [...septemberPunches, ...todayPunches],
    absences,
    intensification_types: [
      { id: 'int-type-palestra', name: 'Pulizia Palestra', minutes: 30, requires_colleague: false, active: true },
      { id: 'int-type-sost', name: 'Sostituzione Collega Assente', minutes: 30, requires_colleague: true, active: true }
    ],
    intensifications: [
      {
        id: uuid(),
        client_event_id: uuid(),
        employee_id: 'emp-debartolo',
        type_id: 'int-type-sost',
        replaced_employee_id: 'emp-fittipaldi',
        work_date: '2026-09-10',
        minutes: 30,
        note: 'Copertura reparto durante malattia',
        approval_status: 'APPROVED',
        created_at: '2026-09-10T14:05:00Z'
      },
      {
        id: uuid(),
        client_event_id: uuid(),
        employee_id: 'emp-grosso',
        type_id: 'int-type-palestra',
        replaced_employee_id: null,
        work_date: today,
        minutes: 30,
        note: 'Pulizia straordinaria palestra dopo attività',
        approval_status: 'PENDING',
        created_at: new Date().toISOString()
      }
    ],
    audit_logs: [
      {
        id: uuid(),
        actor_email: 'dsga@scuola.edu.it',
        actor_role: 'DSGA',
        action: 'SEED_INIT',
        entity_type: 'system',
        entity_id: 'demo-v3',
        before_data: null,
        after_data: { message: 'Dati simulazione Settembre 2026 + ruoli aggiornati inizializzati' },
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

export function validateKioskStateTransition(lastPunch, direction, reason = 'STANDARD') {
  const lastDir = lastPunch?.direction || null;
  const lastReason = lastPunch?.reason || null;
  const isInside = lastDir === 'IN' || lastDir === 'BREAK_IN';
  const isOnBreak = lastDir === 'BREAK_OUT';
  const isOnExternalService = lastDir === 'OUT' && lastReason === 'EXTERNAL_SERVICE';

  if (isInside) {
    if (!['OUT', 'BREAK_OUT'].includes(direction)) {
      throw new Error('Stato incoerente: il dipendente risulta già IN SERVIZIO. Può effettuare solo un\'uscita o una pausa.');
    }
    if (direction === 'BREAK_OUT' && reason !== 'BREAK') {
      throw new Error('L\'uscita in pausa richiede la causale Pausa.');
    }
    if (direction === 'OUT' && !['STANDARD', 'EARLY_OUT', 'OVERTIME', 'EXTERNAL_SERVICE'].includes(reason)) {
      throw new Error('Causale non valida per una timbratura di uscita.');
    }
    return;
  }

  // Fuori servizio / in pausa / in servizio esterno
  if (direction === 'BREAK_IN') {
    if (!isOnBreak || reason !== 'BREAK') {
      throw new Error('Rientro da pausa non valido: il dipendente non risulta in pausa.');
    }
    return;
  }

  if (direction !== 'IN') {
    throw new Error('Stato incoerente: il dipendente risulta FUORI SERVIZIO. Può effettuare solo un ingresso.');
  }

  if (reason === 'EXTERNAL_SERVICE' && !isOnExternalService) {
    throw new Error('Rientro da servizio esterno non valido: l\'uscita precedente non era per servizio esterno.');
  }

  if (!['STANDARD', 'LATE_IN', 'SLIPPED', 'EXTERNAL_SERVICE'].includes(reason)) {
    throw new Error('Causale non valida per una timbratura di ingresso.');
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

  async loadAdminBundle(actor = null) {
    const db = await this._load();
    const isDsga = actor?.role === 'DSGA' || actor?.role === 'SUPERADMIN';
    return {
      settings: db.institute_settings,
      plessi: db.plessi,
      schedulePeriods: db.schedule_periods,
      employees: isDsga
        ? db.employees
        : db.employees.map(({ qr_token, qr_issued_at, ...safeEmp }) => safeEmp),
      punches: db.punches,
      absences: db.absences,
      intensificationTypes: db.intensification_types || [],
      intensifications: db.intensifications || [],
      kiosks: isDsga ? db.kiosk_devices.map(({ pin, ...rest }) => rest) : [],
      profiles: isDsga ? db.profiles.map(({ demo_pwd, ...rest }) => rest) : [],
      auditLogs: isDsga ? db.audit_logs.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) : []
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
      last_reason_today: todayPunches[0]?.reason || null,
      autoconfirm_seconds: db.institute_settings.kiosk_autoconfirm_seconds ?? 60,
      intensification_types: (db.intensification_types || []).filter((t) => t.active !== false),
      colleagues: db.employees
        .filter((c) => c.active !== false && c.id !== emp.id)
        .map((c) => ({ id: c.id, first_name: c.first_name, last_name: c.last_name }))
    };
  }

  async kioskSubmitPunch(payload) {
    const db = await this._load();
    const kiosk = db.kiosk_devices.find((k) => k.device_token === payload.device_token && k.active);
    if (!kiosk) throw new Error('Dispositivo Kiosk non autorizzato.');

    const emp = db.employees.find((e) => e.qr_token === payload.qr_token && e.active !== false);
    if (!emp) throw new Error('Badge QR non valido o revocato.');

    const punchedAt = payload.punched_at || new Date().toISOString();
    const workDate = toLocalDateStr(punchedAt);
    validateEmployeeContract(emp, workDate);

    if (db.punches.some((p) => p.client_event_id === payload.client_event_id)) {
      return { ok: true, duplicate: true };
    }

    const lastPunchToday = db.punches
      .filter((p) => p.employee_id === emp.id && p.work_date === workDate)
      .sort((a, b) => new Date(b.punched_at) - new Date(a.punched_at))[0] || null;
    validateKioskStateTransition(lastPunchToday, payload.direction, payload.reason || 'STANDARD');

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
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Gestione Anagrafica ATA');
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
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Rigenerazione Badge QR');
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
    assertRole(actor, ['DSGA', 'SUPERADMIN', 'SEGRETERIA', 'AMMINISTRATIVO'], 'Inserimento Timbratura Manuale');
    const db = await this._load();
    if (punchData.id) {
      assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Modifica Timbratura');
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
        approval_status: actor?.role === 'DSGA' || actor?.role === 'SUPERADMIN' ? (punchData.approval_status || 'APPROVED') : 'PENDING',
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
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Eliminazione Timbratura');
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
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Validazione Timbratura');
    const db = await this._load();
    const p = db.punches.find((item) => item.id === punchId);
    if (!p) throw new Error('Timbratura non trovata.');
    const before = { approval_status: p.approval_status, approval_note: p.approval_note };
    p.approval_status = status;
    p.approval_note = approvalNote || '';
    p.approved_by = actor.id;
    p.approved_at = new Date().toISOString();
    this._pushAudit(db, actor, `APPROVAL_${status}`, 'punch', punchId, before, {
      approval_status: status,
      approval_note: p.approval_note,
      employee_id: p.employee_id,
      work_date: p.work_date,
      punched_at: p.punched_at,
      direction: p.direction
    });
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

  async kioskSubmitIntensification(payload) {
    const db = await this._load();
    const kiosk = db.kiosk_devices.find((k) => k.device_token === payload.device_token && k.active);
    if (!kiosk) throw new Error('Dispositivo Kiosk non autorizzato.');
    const emp = db.employees.find((e) => e.qr_token === payload.qr_token && e.active !== false);
    if (!emp) throw new Error('Badge QR non valido o revocato.');
    const type = (db.intensification_types || []).find((t) => t.id === payload.type_id && t.active !== false);
    if (!type) throw new Error('Tipologia intensificazione non valida.');
    if (type.requires_colleague && (!payload.replaced_employee_id || payload.replaced_employee_id === emp.id)) {
      throw new Error('Seleziona il collega sostituito.');
    }
    if (!db.intensifications) db.intensifications = [];
    if (db.intensifications.some((i) => i.client_event_id === payload.client_event_id)) {
      return { ok: true, duplicate: true };
    }
    const punchedAt = payload.punched_at || new Date().toISOString();
    const created = {
      id: uuid(),
      client_event_id: payload.client_event_id,
      employee_id: emp.id,
      type_id: type.id,
      replaced_employee_id: payload.replaced_employee_id || null,
      work_date: toLocalDateStr(punchedAt),
      minutes: type.minutes,
      note: payload.note || '',
      approval_status: 'PENDING',
      created_at: new Date().toISOString()
    };
    db.intensifications.push(created);
    await this._save(db);
    return { ok: true, id: created.id };
  }

  async saveIntensificationType(typeData, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Gestione Catalogo Intensificazioni');
    const db = await this._load();
    if (!db.intensification_types) db.intensification_types = [];
    if (typeData.id) {
      const idx = db.intensification_types.findIndex((t) => t.id === typeData.id);
      if (idx === -1) throw new Error('Tipologia non trovata.');
      const before = { ...db.intensification_types[idx] };
      db.intensification_types[idx] = { ...before, ...typeData };
      this._pushAudit(db, actor, 'INTENSIFICATION_TYPE_SAVED', 'intensification_type', typeData.id, before, db.intensification_types[idx]);
    } else {
      const created = { id: uuid(), ...typeData, active: typeData.active !== false };
      db.intensification_types.push(created);
      this._pushAudit(db, actor, 'INTENSIFICATION_TYPE_SAVED', 'intensification_type', created.id, null, created);
    }
    await this._save(db);
    return { ok: true };
  }

  async saveIntensification({ employee_id, type_id, replaced_employee_id, start_date, end_date, note }, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN', 'SEGRETERIA', 'AMMINISTRATIVO'], 'Registrazione Intensificazione');
    const db = await this._load();
    if (!db.intensifications) db.intensifications = [];
    const type = (db.intensification_types || []).find((t) => t.id === type_id);
    if (!type) throw new Error('Tipologia intensificazione non valida.');
    if (type.requires_colleague && (!replaced_employee_id || replaced_employee_id === employee_id)) {
      throw new Error('Seleziona il collega sostituito.');
    }

    const start = new Date(`${start_date}T12:00:00`);
    const end = new Date(`${(end_date || start_date)}T12:00:00`);
    const status = actor?.role === 'DSGA' || actor?.role === 'SUPERADMIN' ? 'APPROVED' : 'PENDING';
    let cur = new Date(start);
    while (cur <= end) {
      const workDate = toLocalDateStr(cur);
      const created = {
        id: uuid(),
        client_event_id: uuid(),
        employee_id,
        type_id,
        replaced_employee_id: replaced_employee_id || null,
        work_date: workDate,
        minutes: type.minutes,
        note: note || '',
        approval_status: status,
        created_by: actor?.id || null,
        created_at: new Date().toISOString()
      };
      db.intensifications.push(created);
      this._pushAudit(db, actor, 'INTENSIFICATION_ADDED', 'intensification', created.id, null, {
        ...created,
        type_name: type.name
      });
      cur.setDate(cur.getDate() + 1);
    }
    await this._save(db);
    return { ok: true };
  }

  async setIntensificationApproval(id, status, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Validazione Intensificazione');
    const db = await this._load();
    const item = (db.intensifications || []).find((x) => x.id === id);
    if (!item) throw new Error('Intensificazione non trovata.');
    const before = { approval_status: item.approval_status };
    item.approval_status = status;
    item.approved_by = actor?.id || null;
    item.approved_at = new Date().toISOString();
    const type = (db.intensification_types || []).find((t) => t.id === item.type_id);
    this._pushAudit(db, actor, `INTENSIFICATION_${status}`, 'intensification', id, before, {
      ...item,
      type_name: type?.name || ''
    });
    await this._save(db);
    return { ok: true };
  }

  async deleteIntensification(id, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Eliminazione Intensificazione');
    const db = await this._load();
    const idx = (db.intensifications || []).findIndex((x) => x.id === id);
    if (idx !== -1) {
      const before = db.intensifications[idx];
      db.intensifications.splice(idx, 1);
      this._pushAudit(db, actor, 'INTENSIFICATION_DELETED', 'intensification', id, before, null);
      await this._save(db);
    }
    return { ok: true };
  }

  async saveSettings(newSettings, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Impostazioni Istituto');
    const db = await this._load();
    const before = { ...db.institute_settings };
    db.institute_settings = { ...before, ...newSettings };
    this._pushAudit(db, actor, 'UPDATE_SETTINGS', 'settings', '1', before, db.institute_settings);
    await this._save(db);
    return { ok: true };
  }

  async savePlesso(plesso, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Gestione Plessi');
    const db = await this._load();
    const created = { id: uuid(), ...plesso, active: true };
    db.plessi.push(created);
    this._pushAudit(db, actor, 'CREATE_PLESSO', 'plesso', created.id, null, created);
    await this._save(db);
    return { ok: true };
  }

  async saveSchedulePeriod(period, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Gestione Periodi');
    const db = await this._load();
    const created = { id: uuid(), ...period };
    db.schedule_periods.push(created);
    this._pushAudit(db, actor, 'CREATE_PERIOD', 'schedule_period', created.id, null, created);
    await this._save(db);
    return { ok: true };
  }

  async deleteSchedulePeriod(id, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Eliminazione Periodi');
    const db = await this._load();
    db.schedule_periods = db.schedule_periods.filter((p) => p.id !== id);
    this._pushAudit(db, actor, 'DELETE_PERIOD', 'schedule_period', id, null, null);
    await this._save(db);
    return { ok: true };
  }

  async registerKioskDevice({ name, plesso_id, pin }, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Registrazione Kiosk');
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
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Gestione Utenze');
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
      demo_pwd: demo_pwd || 'amm1234'
    };
    db.profiles.push(created);
    this._pushAudit(db, actor, 'CREATE_ADMIN_USER', 'profile', created.id, null, { email: created.email, role });
    await this._save(db);
    return { ok: true };
  }

  async setProfileActive(profileId, active, actor) {
    assertRole(actor, ['DSGA', 'SUPERADMIN'], 'Abilitazione/Revoca Utenza');
    const db = await this._load();
    const prof = db.profiles.find((p) => p.id === profileId);
    if (!prof) throw new Error('Utente non trovato.');
    if (prof.id === actor?.id && !active) {
      throw new Error('Non puoi revocare il tuo stesso account mentre sei connesso.');
    }
    const before = { active: prof.active };
    prof.active = Boolean(active);
    this._pushAudit(db, actor, active ? 'PROFILE_ACTIVATED' : 'PROFILE_REVOKED', 'profile', prof.id, before, {
      email: prof.email,
      role: prof.role,
      active: prof.active
    });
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
