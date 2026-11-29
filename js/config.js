/**
 * ATALog — Configurazione globale, costanti semantiche e dizionari UI
 */

export const APP_NAME = 'ATALog';
export const APP_VERSION = 'v1.5.1';
export const STORAGE_CONFIG_KEY = 'atalog_backend_config';
export const KIOSK_CREDS_KEY = 'atalog_kiosk_device';
export const SESSION_USER_KEY = 'atalog_session_user';

export const CONTRACT_TYPES = {
  TI: 'Tempo Indeterminato',
  TD_3108: 'Tempo Determinato (31/08)',
  TD_3006: 'Tempo Determinato (30/06)',
  TD_BREVE: 'Supplenza Breve'
};

export const QUALIFICATIONS = {
  COLLABORATORE_SCOLASTICO: 'Collaboratore Scolastico',
  ASSISTENTE_AMMINISTRATIVO: 'Assistente Amministrativo',
  ASSISTENTE_TECNICO: 'Assistente Tecnico',
  DSGA_VICARIO: 'DSGA / Vicario'
};

export const REGIMES = {
  '5x712': { label: '5 giorni × 7h 12m (36h)', days: [1, 2, 3, 4, 5], dailyMinutes: 432, weeklyHours: 36 },
  '6x600': { label: '6 giorni × 6h 00m (36h)', days: [1, 2, 3, 4, 5, 6], dailyMinutes: 360, weeklyHours: 36 },
  custom: { label: 'Personalizzato / Part-Time', days: [1, 2, 3, 4, 5], dailyMinutes: 360, weeklyHours: 18 }
};

export const SHIFTS = {
  MATTINA: 'Mattina',
  POMERIGGIO: 'Pomeriggio',
  MISTO: 'Misto / Turnazione'
};

export const PUNCH_REASONS = {
  STANDARD: { label: 'Standard', color: 'green', needsApproval: false },
  LATE_IN: { label: 'Ingresso Posticipato', color: 'amber', needsApproval: true },
  EARLY_OUT: { label: 'Uscita Anticipata / Permesso', color: 'amber', needsApproval: true },
  SLIPPED: { label: 'Orario Scivolato', color: 'amber', needsApproval: true },
  OVERTIME: { label: 'Prolungamento / Straordinario', color: 'blue', needsApproval: true },
  BREAK: { label: 'Pausa', color: 'neutral', needsApproval: false },
  EXTERNAL_SERVICE: { label: 'Servizio Esterno / Altro Plesso', color: 'blue', needsApproval: false },
  FORGOT_PUNCH: { label: 'Timbratura dimenticata', color: 'amber', needsApproval: true }
};

export const OPEN_PUNCH_POLICIES = {
  block_until_fixed: 'Blocca calcolo ore/straordinari fino a regolarizzazione',
  tech_close_shift_end: 'Chiusura tecnica a fine turno previsto (0 straordinari)',
  tech_close_eod: 'Chiusura tecnica a fine giornata 23:59 (0 straordinari)'
};

export const ABSENCE_TYPES = {
  FERIE: 'Ferie',
  MALATTIA: 'Malattia',
  PERMESSO_104: 'Permesso retribuito / L. 104',
  RIPOSO_COMPENSATIVO: 'Riposo compensativo',
  SERVIZIO_ESTERNO: 'Aggiornamento / Servizio esterno'
};

export const APPROVAL_STATUS = {
  APPROVED: { label: 'Approvato', badge: 'badge-green' },
  PENDING: { label: 'Da validare', badge: 'badge-amber' },
  REJECTED: { label: 'Respinto', badge: 'badge-red' }
};

export const DAILY_STATUS_META = {
  PRESENT: { label: 'Presente in servizio', badge: 'badge-green' },
  COMPLETED: { label: 'Turno completato', badge: 'badge-green' },
  ABSENT_JUSTIFIED: { label: 'Assente giustificato', badge: 'badge-neutral' },
  MISSING: { label: 'Non ancora entrato', badge: 'badge-red' },
  ANOMALY_MISSING_OUT: { label: 'Timbratura incompleta (Uscita mancante)', badge: 'badge-red' },
  ANOMALY_MISSING_IN: { label: 'Timbratura incompleta (Ingresso mancante)', badge: 'badge-red' },
  OFF_DAY: { label: 'Giorno non lavorativo', badge: 'badge-muted' }
};

export function formatMinutes(totalMin, signed = false) {
  const m = Math.round(Number(totalMin) || 0);
  const abs = Math.abs(m);
  const hh = Math.floor(abs / 60);
  const mm = abs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  const sign = m < 0 ? '-' : signed && m > 0 ? '+' : '';
  return `${sign}${hh}h ${pad(mm)}m`;
}

export function toLocalDateStr(dateInput = new Date()) {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimeIT(isoStr) {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateIT(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}
