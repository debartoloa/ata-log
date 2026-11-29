/**
 * ATALog — DataRepository & SupabaseAdapter (Zero dipendenze esterne, puro fetch ES6)
 * Gestisce diagnosi esplicita degli errori HTTP/rete/timeout.
 */

import { STORAGE_CONFIG_KEY, toLocalDateStr } from './config.js';
import { LocalDemoAdapter } from './storage.js';

export function getBackendConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.mode === 'supabase' && parsed.supabaseUrl && parsed.supabaseAnonKey) {
        return parsed;
      }
    }
  } catch {
    // Fallback a demo
  }
  return { mode: 'demo', supabaseUrl: '', supabaseAnonKey: '' };
}

export function saveBackendConfig(cfg) {
  localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(cfg));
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

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export class SupabaseAdapter {
  constructor(url, anonKey) {
    this.url = url.replace(/\/+$/, '');
    this.anonKey = anonKey;
    this.accessToken = null;
  }

  setAccessToken(token) {
    this.accessToken = token;
  }

  async _fetch(path, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const headers = {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.accessToken || this.anonKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    try {
      const res = await fetch(`${this.url}${path}`, {
        ...options,
        headers,
        signal: controller.signal
      });
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      if (!res.ok) {
        const detail = data?.message || data?.error_description || data?.error || res.statusText;
        throw new Error(`Errore Supabase HTTP ${res.status}: ${detail}`);
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Timeout di connessione verso Supabase (12s). Verifica la rete.');
      }
      if (!navigator.onLine) {
        throw new Error('Connessione Internet assente.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async rpc(fnName, params = {}) {
    return this._fetch(`/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      body: JSON.stringify(params)
    });
  }

  async signIn(email, password) {
    const authData = await this._fetch('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    this.setAccessToken(authData.access_token);
    const profiles = await this._fetch(
      `/rest/v1/profiles?id=eq.${encodeURIComponent(authData.user.id)}&select=*`
    );
    const profile = profiles?.[0];
    if (!profile || !profile.active) {
      throw new Error('Profilo non abilitato o assente nella tabella profiles.');
    }
    return {
      accessToken: authData.access_token,
      user: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        role: profile.role
      }
    };
  }

  async resetPassword(email) {
    await this._fetch('/auth/v1/recover', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
    return { ok: true, message: 'Email di ripristino password inviata tramite Supabase Auth.' };
  }

  async loadAdminBundle(actor = null) {
    const isDsga = actor?.role === 'DSGA' || actor?.role === 'SUPERADMIN';
    const empSelect = isDsga
      ? '*'
      : 'id,first_name,last_name,qualification,plesso_id,regime_type,weekly_hours,daily_minutes,work_days,default_shift,contract_type,contract_start,contract_end,active';
    const [settingsArr, plessi, schedulePeriods, employees, punches, absences, intensificationTypes, intensifications, kiosks, profiles, auditLogs] =
      await Promise.all([
        this._fetch('/rest/v1/institute_settings?id=eq.1&select=*'),
        this._fetch('/rest/v1/plessi?order=name.asc&select=*'),
        this._fetch('/rest/v1/schedule_periods?order=start_date.desc&select=*'),
        this._fetch(`/rest/v1/employees?order=last_name.asc&select=${empSelect}`),
        this._fetch('/rest/v1/punches?order=punched_at.desc&limit=5000&select=*'),
        this._fetch('/rest/v1/absences?order=start_date.desc&select=*'),
        this._fetch('/rest/v1/intensification_types?order=name.asc&select=*').catch(() => []),
        this._fetch('/rest/v1/intensifications?order=work_date.desc&limit=2000&select=*').catch(() => []),
        isDsga ? this._fetch('/rest/v1/kiosk_devices?select=id,name,plesso_id,active,last_seen_at,created_at') : Promise.resolve([]),
        isDsga ? this._fetch('/rest/v1/profiles?order=email.asc&select=id,email,full_name,role,active') : Promise.resolve([]),
        isDsga ? this._fetch('/rest/v1/audit_logs?order=created_at.desc&limit=300&select=*') : Promise.resolve([])
      ]);

    return {
      settings: settingsArr?.[0] || {},
      plessi: plessi || [],
      schedulePeriods: schedulePeriods || [],
      employees: employees || [],
      punches: punches || [],
      absences: absences || [],
      intensificationTypes: intensificationTypes || [],
      intensifications: intensifications || [],
      kiosks: kiosks || [],
      profiles: profiles || [],
      auditLogs: auditLogs || []
    };
  }

  async kioskLookupBadge(deviceToken, qrToken) {
    const res = await this.rpc('kiosk_lookup_badge', {
      p_device_token: deviceToken,
      p_qr_token: qrToken
    });
    if (!res?.ok) throw new Error(res?.error || 'Badge QR non riconosciuto.');
    const settingsArr = await this._fetch('/rest/v1/institute_settings?id=eq.1&select=kiosk_autoconfirm_seconds').catch(() => []);
    return {
      ...res,
      autoconfirm_seconds: settingsArr?.[0]?.kiosk_autoconfirm_seconds ?? 60
    };
  }

  async kioskSubmitPunch(payload) {
    const res = await this.rpc('kiosk_submit_punch', {
      p_device_token: payload.device_token,
      p_client_event_id: payload.client_event_id,
      p_qr_token: payload.qr_token,
      p_direction: payload.direction,
      p_reason: payload.reason || 'STANDARD',
      p_note: payload.note || '',
      p_punched_at: payload.punched_at || new Date().toISOString()
    });
    if (!res?.ok) throw new Error(res?.error || 'Errore invio timbratura.');
    return res;
  }

  async kioskVerifyPin(deviceToken, pin) {
    const res = await this.rpc('kiosk_verify_pin', {
      p_device_token: deviceToken,
      p_pin: String(pin)
    });
    return Boolean(res?.ok);
  }

  async saveEmployee(emp, actor) {
    if (emp.id) {
      await this._fetch(`/rest/v1/employees?id=eq.${emp.id}`, {
        method: 'PATCH',
        body: JSON.stringify(emp)
      });
      await this._audit(actor, 'UPDATE_EMPLOYEE', 'employee', emp.id, null, emp);
    } else {
      const payload = { ...emp, qr_token: generateQrToken(), active: true };
      await this._fetch('/rest/v1/employees', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await this._audit(actor, 'CREATE_EMPLOYEE', 'employee', payload.qr_token, null, payload);
    }
    return { ok: true };
  }

  async regenerateQrToken(employeeId, actor) {
    const token = generateQrToken();
    await this._fetch(`/rest/v1/employees?id=eq.${employeeId}`, {
      method: 'PATCH',
      body: JSON.stringify({ qr_token: token, qr_issued_at: new Date().toISOString() })
    });
    await this._audit(actor, 'REGENERATE_QR', 'employee', employeeId, null, { qr_token: token });
    return token;
  }

  async saveManualPunch(punchData, actor) {
    if (punchData.id) {
      await this._fetch(`/rest/v1/punches?id=eq.${punchData.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...punchData, is_manual: true })
      });
      await this._audit(actor, 'EDIT_PUNCH', 'punch', punchData.id, null, punchData);
    } else {
      const payload = {
        client_event_id: crypto.randomUUID(),
        ...punchData,
        work_date: punchData.work_date || toLocalDateStr(punchData.punched_at),
        approval_status: actor?.role === 'DSGA' ? (punchData.approval_status || 'APPROVED') : 'PENDING',
        is_manual: true,
        created_by: actor.id
      };
      await this._fetch('/rest/v1/punches', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await this._audit(actor, 'MANUAL_PUNCH', 'punch', payload.client_event_id, null, payload);
    }
    return { ok: true };
  }

  async deletePunch(punchId, actor) {
    await this._fetch(`/rest/v1/punches?id=eq.${punchId}`, { method: 'DELETE' });
    await this._audit(actor, 'DELETE_PUNCH', 'punch', punchId, null, null);
    return { ok: true };
  }

  async setPunchApproval(punchId, status, approvalNote, actor) {
    await this._fetch(`/rest/v1/punches?id=eq.${punchId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        approval_status: status,
        approval_note: approvalNote || '',
        approved_by: actor.id,
        approved_at: new Date().toISOString()
      })
    });
    await this._audit(actor, `APPROVAL_${status}`, 'punch', punchId, null, { approval_status: status });
    return { ok: true };
  }

  async saveAbsence(absence, actor) {
    await this._fetch('/rest/v1/absences', {
      method: 'POST',
      body: JSON.stringify({ ...absence, created_by: actor.id })
    });
    await this._audit(actor, 'CREATE_ABSENCE', 'absence', absence.employee_id, null, absence);
    return { ok: true };
  }

  async deleteAbsence(id, actor) {
    await this._fetch(`/rest/v1/absences?id=eq.${id}`, { method: 'DELETE' });
    await this._audit(actor, 'DELETE_ABSENCE', 'absence', id, null, null);
    return { ok: true };
  }

  async kioskSubmitIntensification(payload) {
    const res = await this.rpc('kiosk_submit_intensification', {
      p_device_token: payload.device_token,
      p_client_event_id: payload.client_event_id,
      p_qr_token: payload.qr_token,
      p_type_id: payload.type_id,
      p_replaced_employee_id: payload.replaced_employee_id || null,
      p_note: payload.note || '',
      p_punched_at: payload.punched_at || new Date().toISOString()
    });
    if (!res?.ok) throw new Error(res?.error || 'Errore invio intensificazione.');
    return res;
  }

  async saveIntensificationType(typeData, actor) {
    if (typeData.id) {
      await this._fetch(`/rest/v1/intensification_types?id=eq.${typeData.id}`, {
        method: 'PATCH',
        body: JSON.stringify(typeData)
      });
    } else {
      await this._fetch('/rest/v1/intensification_types', {
        method: 'POST',
        body: JSON.stringify(typeData)
      });
    }
    await this._audit(actor, 'INTENSIFICATION_TYPE_SAVED', 'intensification_type', typeData.name, null, typeData);
    return { ok: true };
  }

  async saveIntensification({ employee_id, type_id, replaced_employee_id, start_date, end_date, note }, actor) {
    const types = await this._fetch(`/rest/v1/intensification_types?id=eq.${type_id}&select=*`);
    const type = types?.[0];
    if (!type) throw new Error('Tipologia intensificazione non trovata.');
    const status = actor?.role === 'DSGA' ? 'APPROVED' : 'PENDING';
    const start = new Date(`${start_date}T12:00:00`);
    const end = new Date(`${(end_date || start_date)}T12:00:00`);
    const cur = new Date(start);
    while (cur <= end) {
      const payload = {
        client_event_id: crypto.randomUUID(),
        employee_id,
        type_id,
        replaced_employee_id: replaced_employee_id || null,
        work_date: toLocalDateStr(cur),
        minutes: type.minutes,
        note: note || '',
        approval_status: status,
        created_by: actor?.id || null
      };
      await this._fetch('/rest/v1/intensifications', { method: 'POST', body: JSON.stringify(payload) });
      await this._audit(actor, 'INTENSIFICATION_ADDED', 'intensification', payload.client_event_id, null, { ...payload, type_name: type.name });
      cur.setDate(cur.getDate() + 1);
    }
    return { ok: true };
  }

  async setIntensificationApproval(id, status, actor) {
    await this._fetch(`/rest/v1/intensifications?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ approval_status: status, approved_by: actor.id, approved_at: new Date().toISOString() })
    });
    await this._audit(actor, `INTENSIFICATION_${status}`, 'intensification', id, null, { approval_status: status });
    return { ok: true };
  }

  async deleteIntensification(id, actor) {
    await this._fetch(`/rest/v1/intensifications?id=eq.${id}`, { method: 'DELETE' });
    await this._audit(actor, 'INTENSIFICATION_DELETED', 'intensification', id, null, null);
    return { ok: true };
  }

  async saveSettings(newSettings, actor) {
    await this._fetch('/rest/v1/institute_settings?id=eq.1', {
      method: 'PATCH',
      body: JSON.stringify({ ...newSettings, updated_at: new Date().toISOString() })
    });
    await this._audit(actor, 'UPDATE_SETTINGS', 'settings', '1', null, newSettings);
    return { ok: true };
  }

  async savePlesso(plesso, actor) {
    await this._fetch('/rest/v1/plessi', {
      method: 'POST',
      body: JSON.stringify(plesso)
    });
    await this._audit(actor, 'CREATE_PLESSO', 'plesso', plesso.code, null, plesso);
    return { ok: true };
  }

  async saveSchedulePeriod(period, actor) {
    await this._fetch('/rest/v1/schedule_periods', {
      method: 'POST',
      body: JSON.stringify(period)
    });
    await this._audit(actor, 'CREATE_PERIOD', 'schedule_period', period.name, null, period);
    return { ok: true };
  }

  async deleteSchedulePeriod(id, actor) {
    await this._fetch(`/rest/v1/schedule_periods?id=eq.${id}`, { method: 'DELETE' });
    await this._audit(actor, 'DELETE_PERIOD', 'schedule_period', id, null, null);
    return { ok: true };
  }

  async registerKioskDevice({ name, plesso_id, pin }, actor) {
    const rawToken = 'KIOSK-' + generateQrToken().slice(4);
    const tokenHash = await sha256Hex(rawToken);
    const pinSalt = generateQrToken().slice(4);
    const pinHash = await sha256Hex(`${pinSalt}:${pin}`);
    await this._fetch('/rest/v1/kiosk_devices', {
      method: 'POST',
      body: JSON.stringify({
        name,
        plesso_id,
        device_token_hash: tokenHash,
        pin_salt: pinSalt,
        pin_hash: pinHash,
        active: true
      })
    });
    await this._audit(actor, 'REGISTER_KIOSK', 'kiosk_device', name, null, { name, plesso_id });
    return { name, plesso_id, device_token: rawToken };
  }

  async setProfileActive(profileId, active, actor) {
    await this._fetch(`/rest/v1/profiles?id=eq.${profileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: Boolean(active) })
    });
    await this._audit(actor, active ? 'PROFILE_ACTIVATED' : 'PROFILE_REVOKED', 'profile', profileId, null, { active: Boolean(active) });
    return { ok: true };
  }

  async _audit(actor, action, entityType, entityId, beforeData, afterData) {
    try {
      await this._fetch('/rest/v1/audit_logs', {
        method: 'POST',
        body: JSON.stringify({
          actor_id: actor?.id || null,
          actor_email: actor?.email || '',
          actor_role: actor?.role || '',
          action,
          entity_type: entityType,
          entity_id: String(entityId),
          before_data: beforeData,
          after_data: afterData
        })
      });
    } catch {
      // Audit non bloccante se già loggato lato DB
    }
  }
}

export class DataRepository {
  constructor() {
    this.reloadAdapter();
  }

  reloadAdapter() {
    const cfg = getBackendConfig();
    this.mode = cfg.mode;
    if (cfg.mode === 'supabase') {
      this.adapter = new SupabaseAdapter(cfg.supabaseUrl, cfg.supabaseAnonKey);
    } else {
      this.adapter = new LocalDemoAdapter();
    }
  }
}
