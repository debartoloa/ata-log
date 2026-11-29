/**
 * ATALog — Dashboard Amministrativa (Segreteria & DSGA)
 */

import {
  APP_NAME,
  APP_VERSION,
  QUALIFICATIONS,
  CONTRACT_TYPES,
  REGIMES,
  SHIFTS,
  PUNCH_REASONS,
  OPEN_PUNCH_POLICIES,
  ABSENCE_TYPES,
  APPROVAL_STATUS,
  DAILY_STATUS_META,
  formatMinutes,
  formatTimeIT,
  formatDateIT,
  toLocalDateStr
} from './config.js';
import {
  calculateDailySummary,
  calculatePeriodAggregates,
  calculatePunchDeltaMinutes,
  getPeriodRange,
  listDatesInRange
} from './time-engine.js';
import { generateQrSvg } from './qr-gen.js';
import {
  exportSummaryCSV,
  printHtmlDocument,
  printBadgeCards,
  exportEmployeeDetailCSV,
  printEmployeeDetailReport
} from './export.js';

export class AdminView {
  constructor({ rootEl, repo, user, setLoading, onLogout, openModal, closeModal, onLongPressBrand }) {
    this.rootEl = rootEl;
    this.repo = repo;
    this.user = user;
    this.setLoading = setLoading;
    this.onLogout = onLogout;
    this.openModal = openModal;
    this.closeModal = closeModal;
    this.onLongPressBrand = onLongPressBrand;

    this.activeTab = 'today'; // today | reports | approvals | staff | settings
    this.selectedPlesso = 'ALL';
    this.reportMode = 'month';
    this.reportDate = toLocalDateStr();
    this.punchesDate = toLocalDateStr();
    this.auditDate = toLocalDateStr();
    this.bundle = null;
  }

  get isDsga() {
    return this.user?.role === 'DSGA' || this.user?.role === 'SUPERADMIN';
  }

  get isAmministrativo() {
    return this.user?.role === 'AMMINISTRATIVO';
  }

  async mount() {
    await this.refreshData();
  }

  async refreshData() {
    this.setLoading(true, 'Caricamento dati presenze...');
    try {
      this.bundle = await this.repo.adapter.loadAdminBundle(this.user);
      this.render();
    } catch (err) {
      this.rootEl.innerHTML = `
        <div class="container">
          <div class="error-box">
            <strong>Errore caricamento dati:</strong> ${err.message}
            <div style="margin-top:10px;" class="flex-gap">
              <button type="button" id="admin-retry-btn" class="btn btn-primary btn-sm">Riprova</button>
              <button type="button" id="admin-logout-err" class="btn btn-outline btn-sm">Esci</button>
            </div>
          </div>
        </div>
      `;
      document.getElementById('admin-retry-btn')?.addEventListener('click', () => this.refreshData());
      document.getElementById('admin-logout-err')?.addEventListener('click', () => this.onLogout());
    } finally {
      this.setLoading(false);
    }
  }

  render() {
    const { settings, punches, intensifications } = this.bundle;
    const pendingCount =
      punches.filter((p) => p.approval_status === 'PENDING').length +
      (intensifications || []).filter((i) => i.approval_status === 'PENDING').length;

    this.rootEl.innerHTML = `
      <header class="app-header">
        <div class="brand-area" id="admin-brand-btn">
          <img src="./icon-192.png" alt="ATALog" class="brand-logo">
          <div>
            <div class="brand-title">${APP_NAME}</div>
            <div style="font-size:12px;opacity:.85">${settings.institute_name || 'Istituto'}</div>
          </div>
          <span class="version-pill">${APP_VERSION}</span>
        </div>
        <div class="header-actions">
          <span class="badge ${this.isDsga ? 'badge-blue' : this.isAmministrativo ? 'badge-amber' : 'badge-neutral'}">${this.isAmministrativo ? 'Assistente Amministrativo' : this.user.role}</span>
          <button type="button" id="admin-refresh-btn" class="btn btn-sm btn-ghost-white">Aggiorna</button>
          <button type="button" id="admin-logout-btn" class="btn btn-sm btn-ghost-white">Esci</button>
        </div>
      </header>

      <div id="admin-tab-content" class="container main-content with-bottom-nav"></div>

      <nav class="bottom-nav" aria-label="Navigazione principale">
        <button type="button" class="nav-tab ${this.activeTab === 'today' ? 'active' : ''}" data-tab="today">
          <span>Oggi</span>
        </button>
        <button type="button" class="nav-tab ${this.activeTab === 'reports' ? 'active' : ''}" data-tab="reports">
          <span>Riepiloghi</span>
        </button>
        ${this.isAmministrativo ? `
          <button type="button" class="nav-tab ${this.activeTab === 'punches' ? 'active' : ''}" data-tab="punches">
            <span>Timbrature</span>
          </button>
          <button type="button" class="nav-tab ${this.activeTab === 'absences' ? 'active' : ''}" data-tab="absences">
            <span>Giustificativi</span>
          </button>
        ` : `
          <button type="button" class="nav-tab ${this.activeTab === 'approvals' ? 'active' : ''}" data-tab="approvals">
            <span>Validazioni ${pendingCount > 0 ? `(${pendingCount})` : ''}</span>
          </button>
          <button type="button" class="nav-tab ${this.activeTab === 'staff' ? 'active' : ''}" data-tab="staff">
            <span>Personale & QR</span>
          </button>
          ${this.isDsga ? `<button type="button" class="nav-tab ${this.activeTab === 'settings' ? 'active' : ''}" data-tab="settings"><span>Impostazioni</span></button>` : ''}
        `}
      </nav>
    `;

    this._attachBrandLongPress();
    document.getElementById('admin-refresh-btn').addEventListener('click', () => this.refreshData());
    document.getElementById('admin-logout-btn').addEventListener('click', () => this.onLogout());
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.render();
      });
    });

    const container = document.getElementById('admin-tab-content');
    if (this.activeTab === 'today') this._renderTodayTab(container);
    else if (this.activeTab === 'reports') this._renderReportsTab(container);
    else if (this.activeTab === 'punches' && this.isAmministrativo) this._renderAmministrativoPunchesTab(container);
    else if (this.activeTab === 'absences' && this.isAmministrativo) this._renderAmministrativoAbsencesTab(container);
    else if (this.activeTab === 'approvals' && !this.isAmministrativo) this._renderApprovalsTab(container);
    else if (this.activeTab === 'staff' && !this.isAmministrativo) this._renderStaffTab(container);
    else if (this.activeTab === 'settings' && this.isDsga) this._renderSettingsTab(container);
    else this._renderTodayTab(container);
  }

  _attachBrandLongPress() {
    const el = document.getElementById('admin-brand-btn');
    if (!el || !this.onLongPressBrand) return;
    let timer = null;
    const start = () => { timer = setTimeout(() => this.onLongPressBrand(), 1800); };
    const cancel = () => { if (timer) clearTimeout(timer); };
    el.addEventListener('mousedown', start);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
    el.addEventListener('touchend', cancel);
  }

  _plessiMap() {
    return Object.fromEntries((this.bundle.plessi || []).map((p) => [p.id, p]));
  }

  _plessoFilterHtml() {
    const opts = this.bundle.plessi
      .map((p) => `<option value="${p.id}" ${this.selectedPlesso === p.id ? 'selected' : ''}>${p.name}</option>`)
      .join('');
    return `<select id="plesso-filter" style="max-width:260px;">
      <option value="ALL" ${this.selectedPlesso === 'ALL' ? 'selected' : ''}>Tutti i plessi</option>
      ${opts}
    </select>`;
  }

  _renderTodayTab(container) {
    const today = toLocalDateStr();
    const { employees, punches, absences, intensifications, intensificationTypes, settings, schedulePeriods } = this.bundle;
    const plessiMap = this._plessiMap();
    const intTypeMap = Object.fromEntries((intensificationTypes || []).map((t) => [t.id, t]));

    const filtered = employees.filter(
      (e) => e.active !== false && (this.selectedPlesso === 'ALL' || e.plesso_id === this.selectedPlesso)
    );
    const summaries = filtered.map((emp) =>
      calculateDailySummary(emp, today, punches, absences, settings, schedulePeriods, today, intensifications)
    );

    const presentCount = summaries.filter((s) => s.status === 'PRESENT' || s.status === 'COMPLETED').length;
    const incompleteCount = summaries.filter((s) => s.isIncomplete).length;
    const missingCount = summaries.filter((s) => s.status === 'MISSING' || s.isIncomplete).length;
    const justifiedCount = summaries.filter((s) => s.status === 'ABSENT_JUSTIFIED').length;
    const overtimeCount = summaries.filter((s) => s.overtimeMinutes > 0 || s.tags.includes('OVERTIME')).length;

    // Rileva anche eventuali timbrature incomplete in giornate passate recenti (ultimi 30 gg)
    const pastIncompletes = [];
    const recentDates = [...new Set(punches.filter((p) => p.work_date < today).map((p) => p.work_date))]
      .sort()
      .reverse()
      .slice(0, 30);
    for (const d of recentDates) {
      for (const emp of filtered) {
        const sum = calculateDailySummary(emp, d, punches, absences, settings, schedulePeriods, today);
        if (sum.isIncomplete) {
          pastIncompletes.push({ emp, date: d, status: sum.status });
        }
      }
    }

    const pastAlertHtml = pastIncompletes.length > 0
      ? `<div class="error-box" style="margin-bottom:14px;">
          <strong>Timbrature incomplete da regolarizzare (${pastIncompletes.length}):</strong>
          <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;">
            ${pastIncompletes.slice(0, 6).map((item) => {
              const missingDir = item.status === 'ANOMALY_MISSING_IN' ? 'IN' : 'OUT';
              const lbl = item.status === 'ANOMALY_MISSING_IN' ? 'Ingresso mancante' : 'Uscita mancante';
              return `<button type="button" class="btn btn-sm btn-outline btn-fix-incomplete" data-emp-id="${item.emp.id}" data-date="${item.date}" data-dir="${missingDir}" style="background:#fff;">
                ${item.emp.last_name} ${item.emp.first_name} (${formatDateIT(item.date)} • ${lbl}) — Regolarizza
              </button>`;
            }).join('')}
          </div>
        </div>`
      : '';

    const rowsHtml = summaries
      .map((s) => {
        const meta = DAILY_STATUS_META[s.status] || DAILY_STATUS_META.OFF_DAY;
        const absLabel = s.absence ? ` (${ABSENCE_TYPES[s.absence.type] || s.absence.type})` : '';
        const tagsHtml = s.tags
          .map((t) => `<span class="badge badge-${PUNCH_REASONS[t]?.color || 'neutral'}">${PUNCH_REASONS[t]?.label || t}</span>`)
          .join(' ');
        const intTagsHtml = (s.intensifications || [])
          .map((it) => {
            const tName = intTypeMap[it.type_id]?.name || 'Intensificazione';
            const cls = it.approval_status === 'APPROVED' ? 'badge-blue' : it.approval_status === 'PENDING' ? 'badge-amber' : 'badge-red';
            return `<span class="badge ${cls}">${tName} (+${it.minutes}m)</span>`;
          })
          .join(' ');
        const fixDir = s.status === 'ANOMALY_MISSING_IN' ? 'IN' : 'OUT';
        const fixBtn = s.isIncomplete
          ? `<button type="button" class="btn btn-sm btn-amber btn-fix-incomplete" data-emp-id="${s.employee.id}" data-date="${today}" data-dir="${fixDir}">Regolarizza</button>`
          : `<button type="button" class="btn btn-sm btn-outline btn-manual-punch" data-emp-id="${s.employee.id}">+ Timbra</button>`;
        return `<tr>
          <td>${this._empLinkHtml(s.employee)}<br><span class="text-muted">${QUALIFICATIONS[s.employee.qualification] || ''}</span></td>
          <td>${plessiMap[s.employee.plesso_id]?.name || '-'}</td>
          <td><span class="badge ${meta.badge}">${meta.label}${absLabel}</span> ${tagsHtml} ${intTagsHtml}</td>
          <td>${formatTimeIT(s.firstIn)}</td>
          <td>${formatTimeIT(s.lastOut)}</td>
          <td>${s.isIncomplete ? '<span class="badge badge-red">In sospeso</span>' : `${formatMinutes(s.workedMinutes)} / ${formatMinutes(s.expectedMinutes)}`}</td>
          <td><strong style="color:${s.balanceMinutes < 0 ? 'var(--red)' : s.balanceMinutes > 0 ? 'var(--blue)' : 'var(--green)'}">${s.isIncomplete ? 'Bloccato' : formatMinutes(s.balanceMinutes, true)}</strong></td>
          <td>${fixBtn}</td>
        </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div class="toolbar-row">
        <h1 style="margin:0;font-size:21px;color:var(--navy);letter-spacing:0.2px;">QUADRO PRESENZE — ${formatDateIT(today)}</h1>
        <div class="toolbar-actions">
          ${this._plessoFilterHtml()}
          <button type="button" id="btn-new-manual-punch" class="btn btn-primary btn-sm">+ Timbratura Manuale</button>
          <button type="button" id="btn-new-absence" class="btn btn-outline btn-sm">+ Giustificativo</button>
          <button type="button" id="btn-new-intensification" class="btn btn-outline btn-sm">+ Intensificazione</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card kpi-green"><div class="kpi-value">${presentCount}</div><div class="kpi-label">Presenti / Completati</div></div>
        <div class="kpi-card kpi-red"><div class="kpi-value">${missingCount}</div><div class="kpi-label">Non entrati / Incomplete (${incompleteCount})</div></div>
        <div class="kpi-card"><div class="kpi-value">${justifiedCount}</div><div class="kpi-label">Assenti Giustificati</div></div>
        <div class="kpi-card kpi-blue"><div class="kpi-value">${overtimeCount}</div><div class="kpi-label">Prolungamenti / Straord.</div></div>
      </div>

      ${pastAlertHtml}

      <div class="card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Dipendente</th>
                <th>Plesso</th>
                <th>Stato & Causali</th>
                <th>Ingresso</th>
                <th>Uscita</th>
                <th>Lavorato / Dovuto</th>
                <th>Saldo</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="8" class="text-muted">Nessun dipendente trovato.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('plesso-filter').addEventListener('change', (e) => {
      this.selectedPlesso = e.target.value;
      this.render();
    });
    document.getElementById('btn-new-manual-punch').addEventListener('click', () => this._openManualPunchModal());
    document.getElementById('btn-new-absence').addEventListener('click', () => this._openAbsenceModal());
    document.getElementById('btn-new-intensification').addEventListener('click', () => this._openIntensificationModal());
    document.querySelectorAll('.btn-manual-punch').forEach((btn) => {
      btn.addEventListener('click', () => this._openManualPunchModal(btn.dataset.empId));
    });
    document.querySelectorAll('.btn-fix-incomplete').forEach((btn) => {
      btn.addEventListener('click', () =>
        this._openManualPunchModal(btn.dataset.empId, {
          date: btn.dataset.date,
          direction: btn.dataset.dir,
          reason: 'FORGOT_PUNCH',
          forcePending: true
        })
      );
    });
    this._bindEmployeeDetailLinks();
  }

  _empLinkHtml(emp) {
    return `<button type="button" class="emp-link-btn" data-emp-detail="${emp.id}" title="Apri riepilogo individuale">
      <span>${emp.last_name} ${emp.first_name}</span>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
    </button>`;
  }

  _bindEmployeeDetailLinks() {
    document.querySelectorAll('.emp-link-btn').forEach((btn) => {
      btn.addEventListener('click', () => this._openEmployeeSummaryModal(btn.dataset.empDetail));
    });
  }

  _renderReportsTab(container) {
    const today = toLocalDateStr();
    const { employees, punches, absences, intensifications, settings, schedulePeriods } = this.bundle;
    const plessiMap = this._plessiMap();
    const { range, rows } = calculatePeriodAggregates(
      employees,
      punches,
      absences,
      settings,
      schedulePeriods,
      this.reportMode,
      this.reportDate,
      this.selectedPlesso,
      today,
      intensifications
    );

    const rowsHtml = rows
      .map((r) => `<tr>
        <td>${this._empLinkHtml(r.employee)}</td>
        <td>${plessiMap[r.employee.plesso_id]?.name || '-'}</td>
        <td>${r.presentDays}</td>
        <td>${r.justifiedAbsenceDays}</td>
        <td>${r.missingDays > 0 ? `<span class="badge badge-red">${r.missingDays}</span>` : '0'}</td>
        <td>${formatMinutes(r.expectedMinutes)}</td>
        <td>${formatMinutes(r.workedMinutes)}</td>
        <td><strong style="color:${r.balanceMinutes < 0 ? 'var(--red)' : r.balanceMinutes > 0 ? 'var(--blue)' : 'var(--green)'}">${formatMinutes(r.balanceMinutes, true)}</strong></td>
        <td>${formatMinutes(r.overtimeMinutes)} <span class="text-muted">(App: ${formatMinutes(r.overtimeApprovedMinutes)})</span></td>
        <td>${r.intensificationMinutes > 0 ? `<span class="badge badge-blue">+${r.intensificationMinutes}m</span>` : '0m'}</td>
        <td>${formatMinutes(r.deficitMinutes)}</td>
      </tr>`)
      .join('');

    container.innerHTML = `
      <div class="flex-between" style="margin-bottom:14px;">
        <h1 style="margin:0;font-size:22px;color:var(--navy);">Riepiloghi & Totali (${range.label})</h1>
        <div class="flex-gap">
          ${this._plessoFilterHtml()}
          <select id="report-mode" style="max-width:190px;">
            <option value="day" ${this.reportMode === 'day' ? 'selected' : ''}>Giorno</option>
            <option value="week" ${this.reportMode === 'week' ? 'selected' : ''}>Settimana</option>
            <option value="month" ${this.reportMode === 'month' ? 'selected' : ''}>Mese</option>
            <option value="school_year" ${this.reportMode === 'school_year' ? 'selected' : ''}>Anno Scolastico</option>
          </select>
          <input type="date" id="report-date" value="${this.reportDate}" style="max-width:170px;">
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Dal ${formatDateIT(range.start)} al ${formatDateIT(range.end)}</span>
          <div class="flex-gap">
            <button type="button" id="btn-export-csv" class="btn btn-green btn-sm">Esporta CSV (Excel)</button>
            <button type="button" id="btn-print-pdf" class="btn btn-primary btn-sm">Stampa / PDF</button>
          </div>
        </div>
        <div class="table-wrap" id="report-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Dipendente</th>
                <th>Plesso</th>
                <th>Presenze (gg)</th>
                <th>Giustif. (gg)</th>
                <th>Assenze N.G.</th>
                <th>Dovuto</th>
                <th>Lavorato</th>
                <th>Saldo</th>
                <th>Straordinari</th>
                <th>Intensif.</th>
                <th>Debito</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('plesso-filter').addEventListener('change', (e) => {
      this.selectedPlesso = e.target.value;
      this.render();
    });
    document.getElementById('report-mode').addEventListener('change', (e) => {
      this.reportMode = e.target.value;
      this.render();
    });
    document.getElementById('report-date').addEventListener('change', (e) => {
      this.reportDate = e.target.value || toLocalDateStr();
      this.render();
    });
    document.getElementById('btn-export-csv').addEventListener('click', () => {
      exportSummaryCSV(rows, range.label, plessiMap);
    });
    document.getElementById('btn-print-pdf').addEventListener('click', () => {
      const html = document.getElementById('report-table-wrap').innerHTML;
      printHtmlDocument(
        `Prospetto Presenze ATA — ${this.bundle.settings.institute_name || 'Istituto'}`,
        `Periodo: ${range.label} (${formatDateIT(range.start)} - ${formatDateIT(range.end)})`,
        html
      );
    });
    this._bindEmployeeDetailLinks();
  }

  _renderApprovalsTab(container) {
    const { punches, employees, absences, intensifications, intensificationTypes, settings, schedulePeriods, auditLogs } = this.bundle;
    const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));
    const intTypeMap = Object.fromEntries((intensificationTypes || []).map((t) => [t.id, t]));
    const pending = punches.filter((p) => p.approval_status === 'PENDING');
    const pendingInt = (intensifications || []).filter((i) => i.approval_status === 'PENDING');
    const today = toLocalDateStr();
    const targetDate = this.punchesDate || today;

    const shiftDateStr = (dateStr, delta) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + delta));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    };

    const weekdayLabel = new Date(`${targetDate}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short' });
    const formattedTarget = `${weekdayLabel.charAt(0).toUpperCase() + weekdayLabel.slice(1)} ${formatDateIT(targetDate)}`;

    const dayPunches = punches
      .filter((p) => p.work_date === targetDate)
      .sort((a, b) => new Date(b.punched_at) - new Date(a.punched_at));

    const lastAvailableDate = punches.length > 0
      ? punches.reduce((maxD, p) => (p.work_date > maxD ? p.work_date : maxD), punches[0].work_date)
      : null;

    const summaryCache = {};
    const getSummaryFor = (empId) => {
      if (!(empId in summaryCache)) {
        const emp = empMap[empId];
        summaryCache[empId] = emp
          ? calculateDailySummary(emp, targetDate, punches, absences, settings, schedulePeriods, today)
          : null;
      }
      return summaryCache[empId];
    };

    const pendingHtml = pending
      .map((p) => {
        const emp = empMap[p.employee_id];
        return `<tr>
          <td><strong>${emp ? `${emp.last_name} ${emp.first_name}` : p.employee_id}</strong></td>
          <td>${formatDateIT(p.work_date)} ${formatTimeIT(p.punched_at)}</td>
          <td><span class="badge badge-${p.direction === 'IN' ? 'green' : 'red'}">${p.direction}</span></td>
          <td><span class="badge badge-${PUNCH_REASONS[p.reason]?.color || 'amber'}">${PUNCH_REASONS[p.reason]?.label || p.reason}</span></td>
          <td>${p.note || '-'}</td>
          <td class="flex-gap">
            ${this.isDsga
              ? `<button type="button" class="btn btn-green btn-sm btn-approve" data-id="${p.id}" data-status="APPROVED">Approva</button>
                 <button type="button" class="btn btn-red btn-sm btn-approve" data-id="${p.id}" data-status="REJECTED">Respingi</button>`
              : '<span class="text-muted">In attesa DSGA</span>'}
          </td>
        </tr>`;
      })
      .join('');

    const recentHtml = dayPunches
      .map((p) => {
        const emp = empMap[p.employee_id];
        const st = APPROVAL_STATUS[p.approval_status] || APPROVAL_STATUS.APPROVED;
        const deltaMin = calculatePunchDeltaMinutes(p, emp, getSummaryFor(p.employee_id), settings);
        const deltaBadge =
          deltaMin > 0
            ? `<span class="badge badge-blue">+${deltaMin} min</span>`
            : deltaMin < 0
              ? `<span class="badge badge-amber">${deltaMin} min</span>`
              : '<span class="badge badge-neutral">0 min</span>';
        return `<tr>
          <td>${emp ? `${emp.last_name} ${emp.first_name}` : p.employee_id}</td>
          <td>${formatTimeIT(p.punched_at)}</td>
          <td><span class="badge badge-${p.direction === 'IN' || p.direction === 'BREAK_IN' ? 'green' : 'red'}">${p.direction}</span></td>
          <td>${PUNCH_REASONS[p.reason]?.label || p.reason} ${p.is_manual ? '<span class="badge badge-neutral">Manuale</span>' : ''}</td>
          <td>${deltaBadge}</td>
          <td><span class="badge ${st.badge}">${st.label}</span></td>
          <td>
            <button type="button" class="btn btn-sm btn-outline btn-del-punch" data-id="${p.id}">Elimina</button>
          </td>
        </tr>`;
      })
      .join('');

    const emptyDayHtml = `<tr><td colspan="7" style="padding:18px;text-align:center;">
      <div class="text-muted" style="margin-bottom:8px;">Nessuna timbratura registrata per il giorno <strong>${formatDateIT(targetDate)}</strong>.</div>
      ${lastAvailableDate && lastAvailableDate !== targetDate
        ? `<button type="button" id="btn-jump-last-punch-day" class="btn btn-sm btn-outline">Vai all'ultimo giorno con timbrature (${formatDateIT(lastAvailableDate)})</button>`
        : ''}
    </td></tr>`;

    const pendingIntHtml = pendingInt
      .map((it) => {
        const emp = empMap[it.employee_id];
        const t = intTypeMap[it.type_id];
        const rep = it.replaced_employee_id ? empMap[it.replaced_employee_id] : null;
        const repTxt = rep ? `Sostituito: <strong>${rep.last_name} ${rep.first_name}</strong>` : '-';
        return `<tr>
          <td><strong>${emp ? `${emp.last_name} ${emp.first_name}` : it.employee_id}</strong></td>
          <td>${formatDateIT(it.work_date)}</td>
          <td>${t?.name || 'Intensificazione'} <span class="badge badge-blue">+${it.minutes} min</span></td>
          <td>${repTxt}</td>
          <td>${it.note || '-'}</td>
          <td class="flex-gap">
            ${this.isDsga
              ? `<button type="button" class="btn btn-green btn-sm btn-approve-int" data-id="${it.id}" data-status="APPROVED">Approva</button>
                 <button type="button" class="btn btn-red btn-sm btn-approve-int" data-id="${it.id}" data-status="REJECTED">Respingi</button>`
              : '<span class="text-muted">In attesa DSGA</span>'}
          </td>
        </tr>`;
      })
      .join('');

    const punchMap = Object.fromEntries(punches.map((p) => [p.id, p]));
    const auditTargetDate = this.auditDate || today;
    const dayAudits = (auditLogs || [])
      .filter((a) => toLocalDateStr(a.created_at) === auditTargetDate)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const lastAuditDate = auditLogs && auditLogs.length > 0
      ? auditLogs.reduce((maxD, a) => {
          const d = toLocalDateStr(a.created_at);
          return d > maxD ? d : maxD;
        }, toLocalDateStr(auditLogs[0].created_at))
      : null;

    const auditHtml = dayAudits
      .map((a) => {
        const { actionLabel, actionBadge, detailText, tooltip, deltaBadge } = this._formatAuditRow(
          a,
          empMap,
          punchMap,
          settings,
          punches,
          absences,
          schedulePeriods,
          today
        );
        const timeStr = new Date(a.created_at).toLocaleTimeString('it-IT', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        return `<tr>
          <td>${timeStr}</td>
          <td>${a.actor_email} <span class="text-muted">(${a.actor_role})</span></td>
          <td><span class="badge ${actionBadge}">${actionLabel}</span></td>
          <td title="${tooltip}">${detailText}</td>
          <td>${deltaBadge}</td>
        </tr>`;
      })
      .join('');

    const emptyAuditHtml = `<tr><td colspan="5" style="padding:18px;text-align:center;">
      <div class="text-muted" style="margin-bottom:8px;">Nessuna attività registrata nell'Audit Log per il giorno <strong>${formatDateIT(auditTargetDate)}</strong>.</div>
      ${lastAuditDate && lastAuditDate !== auditTargetDate
        ? `<button type="button" id="btn-jump-last-audit-day" class="btn btn-sm btn-outline">Vai all'ultimo giorno con attività (${formatDateIT(lastAuditDate)})</button>`
        : ''}
    </td></tr>`;

    container.innerHTML = `
      <div class="flex-between" style="margin-bottom:14px;">
        <h1 style="margin:0;font-size:22px;color:var(--navy);">Validazioni DSGA & Rettifiche</h1>
        <button type="button" id="btn-add-manual-2" class="btn btn-primary btn-sm">+ Inserisci Timbratura Manuale</button>
      </div>

      <div class="card">
        <h3 class="card-title">Richieste in attesa di validazione (${pending.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Data/Ora</th><th>Tipo</th><th>Causale</th><th>Nota</th><th>Decisione</th></tr></thead>
            <tbody>${pendingHtml || '<tr><td colspan="6" class="text-muted">Nessuna richiesta in attesa.</td></tr>'}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title">Intensificazioni da validare (${pendingInt.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Data</th><th>Mansione</th><th>Collega Sostituito</th><th>Note</th><th>Decisione</th></tr></thead>
            <tbody>${pendingIntHtml || '<tr><td colspan="6" class="text-muted">Nessuna intensificazione in attesa.</td></tr>'}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Ultime Timbrature Registrate (${dayPunches.length})</span>
          ${this._renderDateNavHtml({ prefix: 'punch', targetDate, today })}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Ora</th><th>Direzione</th><th>Causale</th><th>DELTA MINUTI</th><th>Stato</th><th>Azioni</th></tr></thead>
            <tbody>${recentHtml || emptyDayHtml}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Audit Log (Tracciamento Modifiche) (${dayAudits.length})</span>
          ${this._renderDateNavHtml({ prefix: 'audit', targetDate: auditTargetDate, today })}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ora</th><th>Operatore</th><th>Azione</th><th>Oggetto / Dettaglio</th><th>DELTA MINUTI</th></tr></thead>
            <tbody>${auditHtml || emptyAuditHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-add-manual-2').addEventListener('click', () => this._openManualPunchModal());
    const applyDate = (field, labelPrefix, newDate) => {
      if (!newDate) return;
      this.setLoading(true, `Caricamento ${labelPrefix} del ${formatDateIT(newDate)}...`);
      this[field] = newDate;
      requestAnimationFrame(() => {
        this.render();
        this.setLoading(false);
      });
    };

    this._bindDateNav({
      prefix: 'punch',
      targetDate,
      today,
      shiftDateStr,
      onChange: (d) => applyDate('punchesDate', 'timbrature', d)
    });
    document.getElementById('btn-jump-last-punch-day')?.addEventListener('click', () => {
      if (lastAvailableDate) applyDate('punchesDate', 'timbrature', lastAvailableDate);
    });

    this._bindDateNav({
      prefix: 'audit',
      targetDate: auditTargetDate,
      today,
      shiftDateStr,
      onChange: (d) => applyDate('auditDate', 'Audit Log', d)
    });
    document.getElementById('btn-jump-last-audit-day')?.addEventListener('click', () => {
      if (lastAuditDate) applyDate('auditDate', 'Audit Log', lastAuditDate);
    });
    document.querySelectorAll('.btn-approve').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.setLoading(true, 'Aggiornamento validazione...');
        try {
          await this.repo.adapter.setPunchApproval(btn.dataset.id, btn.dataset.status, '', this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });

    document.querySelectorAll('.btn-approve-int').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.setLoading(true, 'Aggiornamento intensificazione...');
        try {
          await this.repo.adapter.setIntensificationApproval(btn.dataset.id, btn.dataset.status, this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });

    document.querySelectorAll('.btn-del-punch').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Eliminare questa timbratura? L\'operazione sarà registrata nell\'Audit Log.')) return;
        this.setLoading(true, 'Eliminazione timbratura...');
        try {
          await this.repo.adapter.deletePunch(btn.dataset.id, this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });
  }

  _renderStaffTab(container) {
    const { employees, absences } = this.bundle;
    const plessiMap = this._plessiMap();
    const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));

    const today = toLocalDateStr();
    const rowsHtml = employees
      .map((e) => {
        const cType = e.contract_type || 'TI';
        let contractBadge = '<span class="badge badge-green">T.I.</span>';
        if (cType !== 'TI') {
          const isExpired = e.contract_end && today > e.contract_end;
          const endTxt = e.contract_end ? `fino al ${formatDateIT(e.contract_end)}` : '';
          contractBadge = `<span class="badge ${isExpired ? 'badge-red' : 'badge-amber'}">${CONTRACT_TYPES[cType] || cType} ${endTxt}</span>`;
        }
        return `<tr>
          <td><strong>${e.last_name} ${e.first_name}</strong><br><span class="text-muted">${QUALIFICATIONS[e.qualification] || e.qualification}</span></td>
          <td>${plessiMap[e.plesso_id]?.name || '-'}</td>
          <td>${contractBadge}</td>
          <td>${REGIMES[e.regime_type]?.label || e.regime_type} (${e.weekly_hours}h)</td>
          <td>${SHIFTS[e.default_shift] || e.default_shift}</td>
          <td><span class="mono" style="font-size:12px;">${e.qr_token}</span></td>
          <td class="flex-gap">
            <button type="button" class="btn btn-sm btn-primary btn-show-qr" data-id="${e.id}">Badge QR</button>
            <button type="button" class="btn btn-sm btn-outline btn-edit-emp" data-id="${e.id}">Modifica</button>
            <button type="button" class="btn btn-sm btn-amber btn-regen-qr" data-id="${e.id}">Revoca QR</button>
          </td>
        </tr>`;
      })
      .join('');

    const absHtml = absences
      .map((a) => {
        const emp = empMap[a.employee_id];
        return `<tr>
          <td>${emp ? `${emp.last_name} ${emp.first_name}` : a.employee_id}</td>
          <td>${formatDateIT(a.start_date)} → ${formatDateIT(a.end_date)}</td>
          <td><span class="badge badge-neutral">${ABSENCE_TYPES[a.type] || a.type}</span></td>
          <td>${a.note || '-'}</td>
          <td><button type="button" class="btn btn-sm btn-outline btn-del-abs" data-id="${a.id}">Rimuovi</button></td>
        </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div class="flex-between" style="margin-bottom:14px;">
        <h1 style="margin:0;font-size:22px;color:var(--navy);">Personale ATA & Badge QR</h1>
        <div class="flex-gap">
          <button type="button" id="btn-print-all-badges" class="btn btn-outline btn-sm">Stampa Tutti i Badge</button>
          <button type="button" id="btn-new-emp" class="btn btn-primary btn-sm">+ Nuovo Dipendente</button>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Plesso</th><th>Contratto</th><th>Regime Orario</th><th>Turno</th><th>Token QR Opaco</th><th>Azioni</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Giustificativi & Assenze</span>
          <button type="button" id="btn-new-abs-2" class="btn btn-primary btn-sm">+ Registra Giustificativo</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Periodo</th><th>Tipo</th><th>Note</th><th>Azioni</th></tr></thead>
            <tbody>${absHtml || '<tr><td colspan="5" class="text-muted">Nessun giustificativo registrato.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-print-all-badges').addEventListener('click', () => {
      printBadgeCards(employees, this.bundle.settings.institute_name || 'Istituto', plessiMap);
    });
    document.getElementById('btn-new-emp').addEventListener('click', () => this._openEmployeeModal());
    document.getElementById('btn-new-abs-2').addEventListener('click', () => this._openAbsenceModal());

    document.querySelectorAll('.btn-show-qr').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emp = empMap[btn.dataset.id];
        const svg = generateQrSvg(emp.qr_token, 220);
        this.openModal(
          `Badge QR — ${emp.last_name} ${emp.first_name}`,
          `<div style="text-align:center;">
            ${svg}
            <p class="mono" style="margin-top:10px;font-size:13px;">${emp.qr_token}</p>
            <p class="text-muted">Il QR contiene solo un token opaco univoco senza dati personali in chiaro.</p>
            <button type="button" id="btn-print-single-badge" class="btn btn-primary" style="width:100%;">Stampa Cartellino</button>
          </div>`,
          () => {
            document.getElementById('btn-print-single-badge').addEventListener('click', () => {
              printBadgeCards([emp], this.bundle.settings.institute_name || 'Istituto', plessiMap);
            });
          }
        );
      });
    });

    document.querySelectorAll('.btn-edit-emp').forEach((btn) => {
      btn.addEventListener('click', () => this._openEmployeeModal(empMap[btn.dataset.id]));
    });

    document.querySelectorAll('.btn-regen-qr').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Revocare il vecchio badge QR e generarne uno nuovo?')) return;
        this.setLoading(true, 'Rigenerazione token QR...');
        try {
          await this.repo.adapter.regenerateQrToken(btn.dataset.id, this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });

    document.querySelectorAll('.btn-del-abs').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.setLoading(true, 'Rimozione giustificativo...');
        try {
          await this.repo.adapter.deleteAbsence(btn.dataset.id, this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });
  }

  _renderSettingsTab(container) {
    const { settings, plessi, schedulePeriods, kiosks, profiles } = this.bundle;
    const plessiMap = this._plessiMap();

    container.innerHTML = `
      <h1 style="margin:0 0 14px;font-size:22px;color:var(--navy);">Impostazioni DSGA & Sicurezza</h1>

      <div class="card">
        <h3 class="card-title">Parametri Orari & Kiosk</h3>
        <form id="settings-form">
          <div class="form-row">
            <div class="form-group"><label>Nome Istituto</label><input type="text" id="set-inst-name" value="${settings.institute_name || ''}" required></div>
            <div class="form-group"><label>Tolleranza saldo (minuti)</label><input type="number" id="set-tol" min="0" max="30" value="${settings.tolerance_minutes ?? 5}"></div>
            <div class="form-group"><label>Auto-conferma Kiosk (secondi)</label><input type="number" id="set-auto" min="0" max="120" value="${settings.kiosk_autoconfirm_seconds ?? 60}"></div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Modalità Pausa Obbligatoria</label>
              <select id="set-break-mode">
                <option value="auto_deduct" ${settings.break_mode === 'auto_deduct' ? 'selected' : ''}>Detrazione automatica se continuativo</option>
                <option value="qr_punch" ${settings.break_mode === 'qr_punch' ? 'selected' : ''}>Solo timbratura QR uscita/rientro pausa</option>
              </select>
            </div>
            <div class="form-group"><label>Soglia pausa (minuti continuativi)</label><input type="number" id="set-break-thr" min="240" value="${settings.break_threshold_minutes ?? 360}"></div>
            <div class="form-group"><label>Durata pausa (minuti)</label><input type="number" id="set-break-dur" min="15" max="90" value="${settings.break_duration_minutes ?? 30}"></div>
          </div>
          <div class="form-group">
            <label>Gestione timbrature incomplete / fine giornata</label>
            <select id="set-open-policy">
              ${Object.entries(OPEN_PUNCH_POLICIES).map(([k, v]) => `<option value="${k}" ${(settings.open_punch_policy || 'block_until_fixed') === k ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
          </div>
          <button type="submit" class="btn btn-primary">Salva Parametri Istituto</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Catalogo Intensificazioni (Piano delle Attività DSGA)</span>
          <button type="button" id="btn-add-int-type" class="btn btn-primary btn-sm">+ Nuova Tipologia</button>
        </div>
        <ul>${(this.bundle.intensificationTypes || []).map((t) => `<li>
          <strong>${t.name}</strong> (+${t.minutes} min)
          ${t.requires_colleague ? '<span class="badge badge-amber">Richiede collega</span>' : ''}
          <span class="badge ${t.active !== false ? 'badge-green' : 'badge-neutral'}">${t.active !== false ? 'Attiva' : 'Disattivata'}</span>
          <button type="button" class="btn btn-sm btn-outline btn-toggle-int-type" data-id="${t.id}">${t.active !== false ? 'Disattiva' : 'Attiva'}</button>
        </li>`).join('') || '<li class="text-muted">Nessuna tipologia configurata.</li>'}</ul>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Plessi Scolastici</span>
          <button type="button" id="btn-add-plesso" class="btn btn-primary btn-sm">+ Nuovo Plesso</button>
        </div>
        <ul>${plessi.map((p) => `<li><strong>${p.name}</strong> (${p.code}) — ${p.address || ''}</li>`).join('')}</ul>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Periodi Calendario Flessibili (Switch 5 / 6 giorni)</span>
          <button type="button" id="btn-add-period" class="btn btn-primary btn-sm">+ Aggiungi Periodo</button>
        </div>
        <ul>${schedulePeriods.map((sp) => `<li><strong>${sp.name}</strong>: ${formatDateIT(sp.start_date)} → ${formatDateIT(sp.end_date)} (${sp.work_days_per_week} gg × ${formatMinutes(sp.daily_minutes)}) <button type="button" class="btn btn-sm btn-outline btn-del-period" data-id="${sp.id}">Elimina</button></li>`).join('') || '<li class="text-muted">Nessun periodo speciale configurato (vale il regime individuale del dipendente).</li>'}</ul>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Postazioni Kiosk Portineria</span>
          <button type="button" id="btn-add-kiosk" class="btn btn-primary btn-sm">+ Registra Tablet Kiosk</button>
        </div>
        <ul>${kiosks.map((k) => `<li><strong>${k.name}</strong> — Plesso: ${plessiMap[k.plesso_id]?.name || '-'} ${k.device_token ? `<span class="mono">(Token: ${k.device_token})</span>` : ''}</li>`).join('')}</ul>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Utenze Segreteria, Amministrativi & DSGA</span>
          ${this.repo.mode === 'demo' ? '<button type="button" id="btn-add-user" class="btn btn-primary btn-sm">+ Nuova Utenza Demo</button>' : '<span class="text-muted">Su Supabase gestisci i nuovi utenti da Authentication + profiles</span>'}
        </div>
        <ul>${profiles.map((pr) => `<li>
          <strong>${pr.full_name || pr.email}</strong> — ${pr.email}
          <span class="badge ${pr.role === 'DSGA' ? 'badge-blue' : pr.role === 'AMMINISTRATIVO' ? 'badge-amber' : 'badge-neutral'}">${pr.role}</span>
          <span class="badge ${pr.active !== false ? 'badge-green' : 'badge-red'}">${pr.active !== false ? 'Abilitato' : 'Revocato'}</span>
          ${pr.id !== this.user?.id ? `<button type="button" class="btn btn-sm btn-outline btn-toggle-profile" data-id="${pr.id}" data-active="${pr.active !== false ? '1' : '0'}">${pr.active !== false ? 'Revoca' : 'Abilita'}</button>` : ''}
        </li>`).join('')}</ul>
      </div>
    `;

    document.getElementById('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      this.setLoading(true, 'Salvataggio parametri...');
      try {
        await this.repo.adapter.saveSettings({
          institute_name: document.getElementById('set-inst-name').value.trim(),
          tolerance_minutes: Number(document.getElementById('set-tol').value),
          kiosk_autoconfirm_seconds: Number(document.getElementById('set-auto').value),
          break_mode: document.getElementById('set-break-mode').value,
          break_threshold_minutes: Number(document.getElementById('set-break-thr').value),
          break_duration_minutes: Number(document.getElementById('set-break-dur').value),
          open_punch_policy: document.getElementById('set-open-policy').value
        }, this.user);
        await this.refreshData();
      } catch (err) {
        alert(err.message);
      } finally {
        this.setLoading(false);
      }
    });

    document.getElementById('btn-add-int-type').addEventListener('click', () => this._openIntensificationTypeModal());
    document.querySelectorAll('.btn-toggle-int-type').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const t = (this.bundle.intensificationTypes || []).find((x) => x.id === btn.dataset.id);
        if (!t) return;
        await this.repo.adapter.saveIntensificationType({ ...t, active: !(t.active !== false) }, this.user);
        await this.refreshData();
      });
    });

    document.getElementById('btn-add-plesso').addEventListener('click', () => {
      this.openModal('Nuovo Plesso', `<form id="plesso-form">
        <div class="form-group"><label>Nome Plesso</label><input type="text" id="pl-name" required></div>
        <div class="form-group"><label>Codice Breve</label><input type="text" id="pl-code" required></div>
        <div class="form-group"><label>Indirizzo</label><input type="text" id="pl-addr"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Salva Plesso</button>
      </form>`, () => {
        document.getElementById('plesso-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await this.repo.adapter.savePlesso({
            name: document.getElementById('pl-name').value.trim(),
            code: document.getElementById('pl-code').value.trim().toUpperCase(),
            address: document.getElementById('pl-addr').value.trim()
          }, this.user);
          this.closeModal();
          await this.refreshData();
        });
      });
    });

    document.getElementById('btn-add-period').addEventListener('click', () => {
      this.openModal('Nuovo Periodo Calendario Flessibile', `<form id="period-form">
        <div class="form-group"><label>Descrizione (es. Chiusura Estiva 6 giorni)</label><input type="text" id="per-name" required></div>
        <div class="form-row">
          <div class="form-group"><label>Dal</label><input type="date" id="per-start" required></div>
          <div class="form-group"><label>Al</label><input type="date" id="per-end" required></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Giorni / Settimana</label><select id="per-days"><option value="5">5 giorni (7h 12m)</option><option value="6">6 giorni (6h 00m)</option></select></div>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Salva Periodo</button>
      </form>`, () => {
        document.getElementById('period-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const days = Number(document.getElementById('per-days').value);
          await this.repo.adapter.saveSchedulePeriod({
            name: document.getElementById('per-name').value.trim(),
            start_date: document.getElementById('per-start').value,
            end_date: document.getElementById('per-end').value,
            work_days_per_week: days,
            daily_minutes: days === 6 ? 360 : 432
          }, this.user);
          this.closeModal();
          await this.refreshData();
        });
      });
    });

    document.querySelectorAll('.btn-del-period').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await this.repo.adapter.deleteSchedulePeriod(btn.dataset.id, this.user);
        await this.refreshData();
      });
    });

    document.getElementById('btn-add-kiosk').addEventListener('click', () => {
      const pOpts = plessi.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
      this.openModal('Registra Tablet Kiosk', `<form id="kiosk-reg-form">
        <div class="form-group"><label>Nome Postazione</label><input type="text" id="kr-name" placeholder="Es. Tablet Portineria Centrale" required></div>
        <div class="form-group"><label>Plesso Associato</label><select id="kr-plesso">${pOpts}</select></div>
        <div class="form-group"><label>PIN Uscita Kiosk (4-6 cifre)</label><input type="text" id="kr-pin" value="1234" required></div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Genera Token Dispositivo</button>
      </form>`, () => {
        document.getElementById('kiosk-reg-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const dev = await this.repo.adapter.registerKioskDevice({
            name: document.getElementById('kr-name').value.trim(),
            plesso_id: document.getElementById('kr-plesso').value,
            pin: document.getElementById('kr-pin').value.trim()
          }, this.user);
          this.openModal('Token Kiosk Generato', `
            <p>Copia questo token per attivare il tablet in modalità Kiosk (mostrato una sola volta su Supabase):</p>
            <div class="card mono" style="word-break:break-all;font-weight:700;">${dev.device_token}</div>
            <button type="button" id="kr-ok" class="btn btn-primary" style="width:100%;">Ho copiato il token</button>
          `, () => {
            document.getElementById('kr-ok').addEventListener('click', async () => {
              this.closeModal();
              await this.refreshData();
            });
          });
        });
      });
    });

    document.querySelectorAll('.btn-toggle-profile').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.active !== '1';
        this.setLoading(true, nextActive ? 'Abilitazione utenza...' : 'Revoca utenza...');
        try {
          await this.repo.adapter.setProfileActive(btn.dataset.id, nextActive, this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });

    document.getElementById('btn-add-user')?.addEventListener('click', () => {
      this.openModal('Nuova Utenza Amministrativa (Demo)', `<form id="user-form">
        <div class="form-group"><label>Nome Completo</label><input type="text" id="uf-name" required></div>
        <div class="form-group"><label>Email</label><input type="email" id="uf-email" required></div>
        <div class="form-group"><label>Ruolo</label><select id="uf-role"><option value="AMMINISTRATIVO">Assistente Amministrativo (AMMINISTRATIVO)</option><option value="SEGRETERIA">Segreteria (SEGRETERIA)</option><option value="DSGA">DSGA</option></select></div>
        <div class="form-group"><label>Password iniziale</label><input type="text" id="uf-pwd" value="amm1234" required></div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Crea Utenza</button>
      </form>`, () => {
        document.getElementById('user-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await this.repo.adapter.saveAdminProfile({
            full_name: document.getElementById('uf-name').value.trim(),
            email: document.getElementById('uf-email').value.trim(),
            role: document.getElementById('uf-role').value,
            demo_pwd: document.getElementById('uf-pwd').value
          }, this.user);
          this.closeModal();
          await this.refreshData();
        });
      });
    });
  }

  _openEmployeeModal(emp = null) {
    const pOpts = this.bundle.plessi.map((p) => `<option value="${p.id}" ${emp?.plesso_id === p.id ? 'selected' : ''}>${p.name}</option>`).join('');
    const qOpts = Object.entries(QUALIFICATIONS).map(([k, v]) => `<option value="${k}" ${emp?.qualification === k ? 'selected' : ''}>${v}</option>`).join('');
    const rOpts = Object.entries(REGIMES).map(([k, v]) => `<option value="${k}" ${emp?.regime_type === k ? 'selected' : ''}>${v.label}</option>`).join('');
    const sOpts = Object.entries(SHIFTS).map(([k, v]) => `<option value="${k}" ${emp?.default_shift === k ? 'selected' : ''}>${v}</option>`).join('');
    const cOpts = Object.entries(CONTRACT_TYPES).map(([k, v]) => `<option value="${k}" ${(emp?.contract_type || 'TI') === k ? 'selected' : ''}>${v}</option>`).join('');
    const isTi = (emp?.contract_type || 'TI') === 'TI';

    this.openModal(emp ? 'Modifica Dipendente ATA' : 'Nuovo Dipendente ATA', `<form id="emp-form">
      <div class="form-row">
        <div class="form-group"><label>Cognome</label><input type="text" id="ef-last" value="${emp?.last_name || ''}" required></div>
        <div class="form-group"><label>Nome</label><input type="text" id="ef-first" value="${emp?.first_name || ''}" required></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Qualifica</label><select id="ef-qual">${qOpts}</select></div>
        <div class="form-group"><label>Plesso</label><select id="ef-plesso">${pOpts}</select></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Tipo Contratto</label><select id="ef-contract">${cOpts}</select></div>
        <div class="form-group"><label>Inizio Contratto</label><input type="date" id="ef-cstart" value="${emp?.contract_start || ''}" ${isTi ? 'disabled' : ''}></div>
        <div class="form-group"><label>Scadenza Contratto</label><input type="date" id="ef-cend" value="${emp?.contract_end || ''}" ${isTi ? 'disabled' : ''}></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Regime Orario</label><select id="ef-regime">${rOpts}</select></div>
        <div class="form-group"><label>Ore Settimanali</label><input type="number" step="0.5" id="ef-weekly" value="${emp?.weekly_hours ?? 36}" required></div>
        <div class="form-group"><label>Minuti Giornalieri Dovuti</label><input type="number" id="ef-daily" value="${emp?.daily_minutes ?? 432}" required></div>
      </div>
      <div class="form-group"><label>Turno Predefinito</label><select id="ef-shift">${sOpts}</select></div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Salva Dipendente</button>
    </form>`, () => {
      const cSel = document.getElementById('ef-contract');
      const cStart = document.getElementById('ef-cstart');
      const cEnd = document.getElementById('ef-cend');
      cSel.addEventListener('change', () => {
        const val = cSel.value;
        const disabled = val === 'TI';
        cStart.disabled = disabled;
        cEnd.disabled = disabled;
        if (disabled) {
          cStart.value = '';
          cEnd.value = '';
        } else {
          const now = new Date();
          const endYear = now.getMonth() + 1 >= 9 ? now.getFullYear() + 1 : now.getFullYear();
          if (!cStart.value) cStart.value = toLocalDateStr(now);
          if (val === 'TD_3006') cEnd.value = `${endYear}-06-30`;
          else if (val === 'TD_3108') cEnd.value = `${endYear}-08-31`;
        }
      });

      document.getElementById('ef-regime').addEventListener('change', (e) => {
        const spec = REGIMES[e.target.value];
        if (spec) {
          document.getElementById('ef-weekly').value = spec.weeklyHours;
          document.getElementById('ef-daily').value = spec.dailyMinutes;
        }
      });
      document.getElementById('emp-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const regime = document.getElementById('ef-regime').value;
        const cType = cSel.value;
        await this.repo.adapter.saveEmployee({
          ...(emp ? { id: emp.id } : {}),
          last_name: document.getElementById('ef-last').value.trim(),
          first_name: document.getElementById('ef-first').value.trim(),
          qualification: document.getElementById('ef-qual').value,
          plesso_id: document.getElementById('ef-plesso').value,
          contract_type: cType,
          contract_start: cType === 'TI' ? null : (cStart.value || null),
          contract_end: cType === 'TI' ? null : (cEnd.value || null),
          regime_type: regime,
          weekly_hours: Number(document.getElementById('ef-weekly').value),
          daily_minutes: Number(document.getElementById('ef-daily').value),
          work_days: regime === '6x600' ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5],
          default_shift: document.getElementById('ef-shift').value
        }, this.user);
        this.closeModal();
        await this.refreshData();
      });
    });
  }

  _openManualPunchModal(preselectedEmpId = '', preset = null) {
    const empOpts = this.bundle.employees
      .map((e) => `<option value="${e.id}" ${e.id === preselectedEmpId ? 'selected' : ''}>${e.last_name} ${e.first_name}</option>`)
      .join('');
    const presetReason = preset?.reason || 'STANDARD';
    const reasonOpts = Object.entries(PUNCH_REASONS)
      .map(([k, v]) => `<option value="${k}" ${k === presetReason ? 'selected' : ''}>${v.label}</option>`)
      .join('');
    const presetDate = preset?.date || toLocalDateStr();
    const presetDir = preset?.direction || 'IN';
    const nowTime = preset?.direction === 'OUT' ? '14:00' : preset?.direction === 'IN' ? '08:00' : new Date().toTimeString().slice(0, 5);

    this.openModal(preset ? 'Regolarizza Timbratura Mancante (Audit)' : 'Timbratura / Rettifica Manuale (Audit)', `<form id="mp-form">
      <div class="form-group"><label>Dipendente</label><select id="mp-emp">${empOpts}</select></div>
      <div class="form-row">
        <div class="form-group"><label>Data</label><input type="date" id="mp-date" value="${presetDate}" required></div>
        <div class="form-group"><label>Ora</label><input type="time" id="mp-time" value="${nowTime}" required></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Direzione</label><select id="mp-dir"><option value="IN" ${presetDir === 'IN' ? 'selected' : ''}>INGRESSO (IN)</option><option value="OUT" ${presetDir === 'OUT' ? 'selected' : ''}>USCITA (OUT)</option><option value="BREAK_OUT">USCITA PAUSA</option><option value="BREAK_IN">RIENTRO PAUSA</option></select></div>
        <div class="form-group"><label>Causale</label><select id="mp-reason">${reasonOpts}</select></div>
      </div>
      <div class="form-group"><label>Nota / Motivazione Rettifica</label><input type="text" id="mp-note" placeholder="Es. Timbratura dimenticata, autorizzata da DSGA" required></div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Registra con Audit Log</button>
    </form>`, () => {
      document.getElementById('mp-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const empId = document.getElementById('mp-emp').value;
        const emp = this.bundle.employees.find((x) => x.id === empId);
        const dateVal = document.getElementById('mp-date').value;
        const timeVal = document.getElementById('mp-time').value;
        const reasonVal = document.getElementById('mp-reason').value;
        const punchedAt = new Date(`${dateVal}T${timeVal}:00`).toISOString();
        const approvalStatus = preset?.forcePending || reasonVal === 'FORGOT_PUNCH'
          ? 'PENDING'
          : (this.isDsga ? 'APPROVED' : 'PENDING');
        await this.repo.adapter.saveManualPunch({
          employee_id: empId,
          plesso_id: emp?.plesso_id || this.bundle.plessi[0]?.id,
          work_date: dateVal,
          punched_at: punchedAt,
          direction: document.getElementById('mp-dir').value,
          reason: reasonVal,
          note: document.getElementById('mp-note').value.trim(),
          approval_status: approvalStatus
        }, this.user);
        this.closeModal();
        await this.refreshData();
      });
    });
  }

  _openAbsenceModal() {
    const empOpts = this.bundle.employees.map((e) => `<option value="${e.id}">${e.last_name} ${e.first_name}</option>`).join('');
    const typeOpts = Object.entries(ABSENCE_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    const today = toLocalDateStr();

    this.openModal('Registra Giustificativo / Assenza', `<form id="abs-form">
      <div class="form-group"><label>Dipendente</label><select id="ab-emp">${empOpts}</select></div>
      <div class="form-row">
        <div class="form-group"><label>Dal</label><input type="date" id="ab-start" value="${today}" required></div>
        <div class="form-group"><label>Al</label><input type="date" id="ab-end" value="${today}" required></div>
      </div>
      <div class="form-group"><label>Tipologia</label><select id="ab-type">${typeOpts}</select></div>
      <div class="form-group"><label>Note</label><input type="text" id="ab-note" placeholder="Protocollo o note opzionali"></div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Salva Giustificativo</button>
    </form>`, () => {
      document.getElementById('abs-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await this.repo.adapter.saveAbsence({
          employee_id: document.getElementById('ab-emp').value,
          start_date: document.getElementById('ab-start').value,
          end_date: document.getElementById('ab-end').value,
          type: document.getElementById('ab-type').value,
          note: document.getElementById('ab-note').value.trim()
        }, this.user);
        this.closeModal();
        await this.refreshData();
      });
    });
  }

  _openEmployeeSummaryModal(empId, mode = this.reportMode, dateStr = this.reportDate) {
    const emp = this.bundle.employees.find((e) => e.id === empId);
    if (!emp) return;

    const { punches, absences, intensifications, intensificationTypes, settings, schedulePeriods } = this.bundle;
    const plessiMap = this._plessiMap();
    const empMap = Object.fromEntries(this.bundle.employees.map((e) => [e.id, e]));
    const intTypeMap = Object.fromEntries((intensificationTypes || []).map((t) => [t.id, t]));
    const today = toLocalDateStr();
    const range = getPeriodRange(mode, dateStr);
    const effectiveEnd = range.end > today && mode !== 'day' ? today : range.end;
    const dates = effectiveEnd >= range.start ? listDatesInRange(range.start, effectiveEnd) : [range.start];

    const totals = {
      expectedMinutes: 0,
      workedMinutes: 0,
      balanceMinutes: 0,
      overtimeMinutes: 0,
      overtimeApprovedMinutes: 0,
      intensificationMinutes: 0,
      deficitMinutes: 0,
      presentDays: 0,
      justifiedAbsenceDays: 0,
      missingDays: 0
    };

    const dailyRows = [];
    for (const d of dates) {
      const s = calculateDailySummary(emp, d, punches, absences, settings, schedulePeriods, today, intensifications);
      totals.expectedMinutes += s.expectedMinutes;
      totals.workedMinutes += s.workedMinutes;
      totals.balanceMinutes += s.balanceMinutes;
      totals.overtimeMinutes += s.overtimeMinutes;
      totals.overtimeApprovedMinutes += s.overtimeApprovedMinutes;
      totals.intensificationMinutes += s.intensificationApprovedMinutes || 0;
      totals.deficitMinutes += s.deficitMinutes;

      if (s.status === 'PRESENT' || s.status === 'COMPLETED' || s.status === 'ANOMALY_MISSING_OUT' || s.status === 'ANOMALY_MISSING_IN') {
        totals.presentDays += 1;
      } else if (s.status === 'ABSENT_JUSTIFIED') {
        totals.justifiedAbsenceDays += 1;
      } else if (s.status === 'MISSING') {
        totals.missingDays += 1;
      }

      // Salta giorni non lavorativi vuoti su periodi lunghi (mese/anno) per leggibilità
      if (s.status === 'OFF_DAY' && s.punches.length === 0 && mode !== 'day' && mode !== 'week') {
        continue;
      }

      const weekday = new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short' });
      const dateFormatted = `${weekday.charAt(0).toUpperCase() + weekday.slice(1)} ${formatDateIT(d)}`;
      const inTime = formatTimeIT(s.firstIn);
      const outTime = formatTimeIT(s.lastOut);
      const punchPlesso = s.punches[0]?.plesso_id ? plessiMap[s.punches[0].plesso_id]?.name : null;
      const plessoName = punchPlesso || plessiMap[emp.plesso_id]?.name || '-';

      let reasonText = '-';
      if (s.absence) {
        reasonText = ABSENCE_TYPES[s.absence.type] || s.absence.type;
      } else if (s.tags.length > 0) {
        reasonText = s.tags.map((t) => PUNCH_REASONS[t]?.label || t).join(', ');
      } else if (s.punches.length > 0) {
        reasonText = 'Standard';
      }
      if (s.intensifications && s.intensifications.length > 0) {
        const intDescs = s.intensifications.map((it) => {
          const tName = intTypeMap[it.type_id]?.name || 'Intensificazione';
          const rep = it.replaced_employee_id ? empMap[it.replaced_employee_id] : null;
          const repTxt = rep ? ` — Sostituito: ${rep.last_name} ${rep.first_name}` : '';
          return `${tName}${repTxt} (+${it.minutes}m)`;
        });
        reasonText = reasonText === '-' ? intDescs.join('; ') : `${reasonText} | ${intDescs.join('; ')}`;
      }

      const lastOutPunch = [...s.punches].reverse().find((p) => p.direction === 'OUT');
      const deltaMin = s.isIncomplete
        ? 0
        : lastOutPunch
          ? calculatePunchDeltaMinutes(lastOutPunch, emp, s, settings)
          : s.punches[0]
            ? calculatePunchDeltaMinutes(s.punches[0], emp, s, settings)
            : 0;

      const deltaText = deltaMin > 0 ? `+${deltaMin} min` : deltaMin < 0 ? `${deltaMin} min` : '0 min';
      const workedText = s.isIncomplete ? 'In sospeso' : formatMinutes(s.workedMinutes);

      let statusText = DAILY_STATUS_META[s.status]?.label || s.status;
      let statusBadge = DAILY_STATUS_META[s.status]?.badge || 'badge-neutral';
      if (s.hasPendingApproval) {
        statusText = 'Da verificare';
        statusBadge = 'badge-amber';
      } else if (s.status === 'COMPLETED' || s.status === 'PRESENT') {
        statusText = 'Approvato';
        statusBadge = 'badge-green';
      } else if (s.status === 'ABSENT_JUSTIFIED') {
        statusText = 'Giustificato';
        statusBadge = 'badge-neutral';
      }

      const notes = [];
      if (s.absence?.note) notes.push(s.absence.note);
      for (const p of s.punches) {
        if (p.note) notes.push(p.note);
      }
      for (const it of s.intensifications || []) {
        if (it.note) notes.push(it.note);
      }

      dailyRows.push({
        dateFormatted,
        inTime,
        outTime,
        plessoName,
        reasonText,
        deltaMin,
        deltaText,
        workedText,
        statusText,
        statusBadge,
        noteText: notes.join(' • ') || '-'
      });
    }

    const qualLabel = QUALIFICATIONS[emp.qualification] || emp.qualification;
    const plessoMain = plessiMap[emp.plesso_id]?.name || '-';
    const regimeLabel = `${REGIMES[emp.regime_type]?.label || emp.regime_type} (${emp.weekly_hours}h)`;

    const tableRowsHtml = dailyRows
      .map((r) => {
        const dCls = r.deltaMin > 0 ? 'badge-blue' : r.deltaMin < 0 ? 'badge-amber' : 'badge-neutral';
        return `<tr>
          <td>${r.dateFormatted}</td>
          <td>${r.inTime}</td>
          <td>${r.outTime}</td>
          <td>${r.plessoName}</td>
          <td>${r.reasonText}</td>
          <td><span class="badge ${dCls}">${r.deltaText}</span></td>
          <td>${r.workedText}</td>
          <td><span class="badge ${r.statusBadge}">${r.statusText}</span></td>
          <td class="text-muted">${r.noteText}</td>
        </tr>`;
      })
      .join('');

    this.openModal(
      `Riepilogo Individuale — ${emp.last_name} ${emp.first_name}`,
      `
      <div class="flex-between" style="margin-bottom:12px;">
        <div class="flex-gap">
          <select id="emp-det-mode" style="max-width:170px;">
            <option value="day" ${mode === 'day' ? 'selected' : ''}>Giorno</option>
            <option value="week" ${mode === 'week' ? 'selected' : ''}>Settimana</option>
            <option value="month" ${mode === 'month' ? 'selected' : ''}>Mese</option>
            <option value="school_year" ${mode === 'school_year' ? 'selected' : ''}>Anno Scolastico</option>
          </select>
          <input type="date" id="emp-det-date" value="${dateStr}" style="max-width:165px;">
        </div>
        <div class="flex-gap">
          <button type="button" id="emp-det-csv" class="btn btn-green btn-sm">Esporta CSV</button>
          <button type="button" id="emp-det-print" class="btn btn-primary btn-sm">Stampa / PDF</button>
        </div>
      </div>

      <div class="card" style="background:#f8fafc;margin-bottom:12px;">
        <div class="form-row">
          <div><strong>Dipendente:</strong> ${emp.last_name} ${emp.first_name}</div>
          <div><strong>Qualifica:</strong> ${qualLabel}</div>
          <div><strong>Plesso:</strong> ${plessoMain}</div>
          <div><strong>Regime:</strong> ${regimeLabel}</div>
        </div>
        <div class="text-muted" style="margin-top:6px;">Periodo: <strong>${range.label}</strong> (${formatDateIT(range.start)} → ${formatDateIT(range.end)})</div>
      </div>

      <div class="kpi-grid" style="margin-bottom:12px;">
        <div class="kpi-card kpi-green"><div class="kpi-value">${totals.presentDays}</div><div class="kpi-label">Presenze (gg)</div></div>
        <div class="kpi-card"><div class="kpi-value">${totals.justifiedAbsenceDays} / ${totals.missingDays}</div><div class="kpi-label">Giustif. / N.G.</div></div>
        <div class="kpi-card kpi-blue"><div class="kpi-value">${formatMinutes(totals.workedMinutes)}</div><div class="kpi-label">Lavorate / ${formatMinutes(totals.expectedMinutes)}</div></div>
        <div class="kpi-card kpi-amber"><div class="kpi-value">${formatMinutes(totals.balanceMinutes, true)}</div><div class="kpi-label">Saldo (Straord: ${formatMinutes(totals.overtimeApprovedMinutes)} • Intensif: ${formatMinutes(totals.intensificationMinutes)})</div></div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Ingresso</th>
              <th>Uscita</th>
              <th>Plesso</th>
              <th>Causale / Giustif.</th>
              <th>Delta Minuti</th>
              <th>Ore Lav.</th>
              <th>Stato</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>${tableRowsHtml || '<tr><td colspan="9" class="text-muted">Nessuna giornata lavorativa nel periodo selezionato.</td></tr>'}</tbody>
        </table>
      </div>
      `,
      () => {
        document.querySelector('#modal-backdrop .modal-box')?.classList.add('modal-lg');
        document.getElementById('emp-det-mode').addEventListener('change', (e) => {
          this._openEmployeeSummaryModal(empId, e.target.value, document.getElementById('emp-det-date').value);
        });
        document.getElementById('emp-det-date').addEventListener('change', (e) => {
          if (e.target.value) {
            this._openEmployeeSummaryModal(empId, document.getElementById('emp-det-mode').value, e.target.value);
          }
        });
        document.getElementById('emp-det-csv').addEventListener('click', () => {
          exportEmployeeDetailCSV(emp, range, dailyRows);
        });
        document.getElementById('emp-det-print').addEventListener('click', () => {
          printEmployeeDetailReport({
            instituteName: settings.institute_name || 'Istituto Scolastico',
            employee: emp,
            qualificationLabel: qualLabel,
            plessoName: plessoMain,
            regimeLabel,
            range,
            totals,
            dailyRows
          });
        });
      }
    );
  }

  _renderDateNavHtml({ prefix, targetDate, today }) {
    const weekdayLabel = new Date(`${targetDate}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short' });
    const formattedTarget = `${weekdayLabel.charAt(0).toUpperCase() + weekdayLabel.slice(1)} ${formatDateIT(targetDate)}`;
    return `<div class="date-nav">
      <button type="button" id="btn-${prefix}-prev-day" class="date-nav-btn" aria-label="Giorno precedente" title="Giorno precedente">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <button type="button" id="btn-${prefix}-date-trigger" class="date-nav-display" title="Clicca per scegliere una data">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <span>${formattedTarget}</span>
        ${targetDate === today ? '<span class="badge badge-green">Oggi</span>' : ''}
      </button>
      <input type="date" id="${prefix}-date-picker" class="date-picker-overlay" value="${targetDate}" aria-label="Seleziona data">
      <button type="button" id="btn-${prefix}-next-day" class="date-nav-btn" aria-label="Giorno successivo" title="Giorno successivo">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      ${targetDate !== today ? `<button type="button" id="btn-${prefix}-today" class="btn btn-sm btn-outline">Oggi</button>` : ''}
    </div>`;
  }

  _bindDateNav({ prefix, targetDate, today, shiftDateStr, onChange }) {
    document.getElementById(`btn-${prefix}-prev-day`)?.addEventListener('click', () => {
      onChange(shiftDateStr(targetDate, -1));
    });
    document.getElementById(`btn-${prefix}-next-day`)?.addEventListener('click', () => {
      onChange(shiftDateStr(targetDate, 1));
    });
    document.getElementById(`btn-${prefix}-date-trigger`)?.addEventListener('click', () => {
      const picker = document.getElementById(`${prefix}-date-picker`);
      if (!picker) return;
      if (typeof picker.showPicker === 'function') {
        try {
          picker.showPicker();
        } catch {
          picker.focus();
          picker.click();
        }
      } else {
        picker.focus();
        picker.click();
      }
    });
    document.getElementById(`${prefix}-date-picker`)?.addEventListener('change', (e) => {
      if (e.target.value) onChange(e.target.value);
    });
    document.getElementById(`btn-${prefix}-today`)?.addEventListener('click', () => {
      onChange(today);
    });
  }

  _formatAuditRow(a, empMap, punchMap, settings = {}, punches = [], absences = [], schedulePeriods = [], today = toLocalDateStr()) {
    const ACTION_META = {
      APPROVAL_APPROVED: { label: 'Timbratura approvata', badge: 'badge-green' },
      APPROVAL_REJECTED: { label: 'Timbratura respinta', badge: 'badge-red' },
      MANUAL_PUNCH: { label: 'Inserimento manuale', badge: 'badge-blue' },
      PUNCH_CREATED: { label: 'Inserimento manuale', badge: 'badge-blue' },
      EDIT_PUNCH: { label: 'Orario / causale rettificati', badge: 'badge-amber' },
      PUNCH_UPDATED: { label: 'Orario / causale rettificati', badge: 'badge-amber' },
      DELETE_PUNCH: { label: 'Timbratura eliminata', badge: 'badge-red' },
      PUNCH_DELETED: { label: 'Timbratura eliminata', badge: 'badge-red' },
      CREATE_ABSENCE: { label: 'Giustificativo inserito', badge: 'badge-neutral' },
      JUSTIFICATION_ADDED: { label: 'Giustificativo inserito', badge: 'badge-neutral' },
      DELETE_ABSENCE: { label: 'Giustificativo rimosso', badge: 'badge-amber' },
      INTENSIFICATION_ADDED: { label: 'Intensificazione inserita', badge: 'badge-blue' },
      INTENSIFICATION_APPROVED: { label: 'Intensificazione approvata', badge: 'badge-green' },
      INTENSIFICATION_REJECTED: { label: 'Intensificazione respinta', badge: 'badge-red' },
      INTENSIFICATION_DELETED: { label: 'Intensificazione eliminata', badge: 'badge-red' },
      INTENSIFICATION_TYPE_SAVED: { label: 'Catalogo intensificazioni', badge: 'badge-neutral' },
      CREATE_EMPLOYEE: { label: 'Dipendente aggiunto', badge: 'badge-blue' },
      UPDATE_EMPLOYEE: { label: 'Anagrafica aggiornata', badge: 'badge-amber' },
      REGENERATE_QR: { label: 'Badge QR rigenerato', badge: 'badge-amber' },
      UPDATE_SETTINGS: { label: 'Impostazioni aggiornate', badge: 'badge-neutral' },
      CREATE_PLESSO: { label: 'Plesso aggiunto', badge: 'badge-blue' },
      CREATE_PERIOD: { label: 'Periodo calendario aggiunto', badge: 'badge-blue' },
      DELETE_PERIOD: { label: 'Periodo calendario rimosso', badge: 'badge-amber' },
      REGISTER_KIOSK: { label: 'Tablet Kiosk registrato', badge: 'badge-blue' },
      CREATE_ADMIN_USER: { label: 'Utenza creata', badge: 'badge-blue' },
      PROFILE_ACTIVATED: { label: 'Utenza abilitata', badge: 'badge-green' },
      PROFILE_REVOKED: { label: 'Utenza revocata', badge: 'badge-red' },
      SUPERADMIN_PWD_RESET: { label: 'Reset password tecnico', badge: 'badge-amber' },
      SEED_INIT: { label: 'Inizializzazione archivio', badge: 'badge-neutral' }
    };

    const meta = ACTION_META[a.action] || { label: a.action, badge: 'badge-neutral' };
    const tooltip = `${a.entity_type}: ${a.entity_id}`;
    const dirLabel = (dir) =>
      dir === 'IN' ? 'Ingresso' : dir === 'OUT' ? 'Uscita' : dir === 'BREAK_OUT' ? 'Uscita Pausa' : dir === 'BREAK_IN' ? 'Rientro Pausa' : dir || '';

    const before = a.before_data || {};
    const after = a.after_data || {};
    let detailText = '';
    let deltaMinutes = null;

    const formatDeltaBadge = (val) => {
      if (val === null || val === undefined) return '<span class="text-muted">—</span>';
      if (val > 0) return `<span class="badge badge-blue">+${val} min</span>`;
      if (val < 0) return `<span class="badge badge-amber">${val} min</span>`;
      return '<span class="badge badge-neutral">0 min</span>';
    };

    if (a.entity_type === 'punch') {
      const ref = after.punched_at ? after : before.punched_at ? before : punchMap[a.entity_id] || {};
      const emp = empMap[ref.employee_id || after.employee_id || before.employee_id];
      const empName = emp ? `${emp.last_name} ${emp.first_name}` : 'Dipendente';
      const when = ref.work_date ? `${formatDateIT(ref.work_date)} ${formatTimeIT(ref.punched_at)}` : '';
      const dir = dirLabel(ref.direction);

      if ((a.action === 'EDIT_PUNCH' || a.action === 'PUNCH_UPDATED') && before.punched_at && after.punched_at) {
        const changes = [];
        if (before.punched_at !== after.punched_at) {
          changes.push(`Orario: ${formatTimeIT(before.punched_at)} → ${formatTimeIT(after.punched_at)}`);
          deltaMinutes = Math.round((new Date(after.punched_at) - new Date(before.punched_at)) / 60000);
          if (ref.direction === 'IN') deltaMinutes = -deltaMinutes;
        } else {
          deltaMinutes = 0;
        }
        if (before.reason !== after.reason) {
          changes.push(`Causale: ${PUNCH_REASONS[before.reason]?.label || before.reason} → ${PUNCH_REASONS[after.reason]?.label || after.reason}`);
        }
        detailText = `<strong>${empName}</strong> — ${changes.join(', ') || `${dir} ${when}`}`;
      } else {
        const reasonTxt = ref.reason && ref.reason !== 'STANDARD' ? ` (${PUNCH_REASONS[ref.reason]?.label || ref.reason})` : '';
        detailText = `<strong>${empName}</strong> — ${[dir, when].filter(Boolean).join(' ')}${reasonTxt}`;
        if (a.action === 'APPROVAL_REJECTED') {
          deltaMinutes = 0;
        } else if (ref.punched_at && emp && ref.work_date) {
          const sum = calculateDailySummary(emp, ref.work_date, punches, absences, settings, schedulePeriods, today);
          deltaMinutes = calculatePunchDeltaMinutes(ref, emp, sum, settings);
        }
      }
    } else if (a.entity_type === 'absence') {
      const ref = after.employee_id ? after : before;
      const emp = empMap[ref.employee_id];
      const empName = emp ? `${emp.last_name} ${emp.first_name}` : 'Dipendente';
      const absType = ABSENCE_TYPES[ref.type] || ref.type || 'Giustificativo';
      const periodTxt = ref.start_date ? `${formatDateIT(ref.start_date)} → ${formatDateIT(ref.end_date || ref.start_date)}` : '';
      detailText = `<strong>${empName}</strong> — ${absType} (${periodTxt})`;
    } else if (a.entity_type === 'intensification') {
      const ref = after.employee_id ? after : before;
      const emp = empMap[ref.employee_id];
      const empName = emp ? `${emp.last_name} ${emp.first_name}` : 'Dipendente';
      const rep = ref.replaced_employee_id ? empMap[ref.replaced_employee_id] : null;
      const repTxt = rep ? ` (Sostituito: ${rep.last_name} ${rep.first_name})` : '';
      const dateTxt = ref.work_date ? ` il ${formatDateIT(ref.work_date)}` : '';
      const mins = Number(ref.minutes) || 0;
      detailText = `<strong>${empName}</strong> — ${after.type_name || 'Intensificazione'}${repTxt}${dateTxt} (+${mins}m)`;
      deltaMinutes = a.action === 'INTENSIFICATION_REJECTED' ? 0 : a.action === 'INTENSIFICATION_DELETED' ? -mins : mins;
    } else if (a.entity_type === 'intensification_type') {
      detailText = `Tipologia: <strong>${after.name || a.entity_id}</strong> (+${after.minutes || 0}m)`;
    } else if (a.entity_type === 'employee') {
      const emp = empMap[a.entity_id];
      const empName = emp ? `${emp.last_name} ${emp.first_name}` : after.last_name ? `${after.last_name} ${after.first_name}` : 'Dipendente';
      detailText = a.action === 'REGENERATE_QR' ? `<strong>${empName}</strong> — Nuovo badge QR emesso` : `<strong>${empName}</strong>`;
    } else if (a.entity_type === 'settings') {
      detailText = `Parametri istituto (${after.institute_name || 'Aggiornati'})`;
    } else if (a.entity_type === 'plesso') {
      detailText = `Plesso: <strong>${after.name || a.entity_id}</strong>`;
    } else if (a.entity_type === 'kiosk_device') {
      detailText = `Postazione: <strong>${after.name || a.entity_id}</strong>`;
    } else if (a.entity_type === 'profile') {
      detailText = `Utente: <strong>${after.email || a.entity_id}</strong>`;
    } else {
      detailText = after.message || `${a.entity_type}`;
    }

    return { actionLabel: meta.label, actionBadge: meta.badge, detailText, tooltip, deltaBadge: formatDeltaBadge(deltaMinutes) };
  }

  _openIntensificationModal() {
    const activeTypes = (this.bundle.intensificationTypes || []).filter((t) => t.active !== false);
    if (activeTypes.length === 0) {
      alert('Nessuna tipologia di intensificazione attiva. Configurala nelle Impostazioni DSGA.');
      return;
    }
    const emps = this.bundle.employees.filter((e) => e.active !== false);
    const empOpts = emps.map((e) => `<option value="${e.id}">${e.last_name} ${e.first_name}</option>`).join('');
    const typeOpts = activeTypes
      .map((t) => `<option value="${t.id}" data-req="${t.requires_colleague ? '1' : '0'}">${t.name} (+${t.minutes} min)</option>`)
      .join('');
    const today = toLocalDateStr();

    this.openModal('Registra Intensificazione', `<form id="int-form">
      <div class="form-group"><label>Dipendente</label><select id="int-emp">${empOpts}</select></div>
      <div class="form-row">
        <div class="form-group"><label>Dal</label><input type="date" id="int-start" value="${today}" required></div>
        <div class="form-group"><label>Al</label><input type="date" id="int-end" value="${today}" required></div>
      </div>
      <div class="form-group"><label>Tipologia Mansione (Catalogo DSGA)</label><select id="int-type">${typeOpts}</select></div>
      <div class="form-group ${activeTypes[0].requires_colleague ? '' : 'hidden'}" id="int-col-wrap">
        <label>Collega Sostituito (obbligatorio)</label>
        <select id="int-colleague"></select>
      </div>
      <div class="form-group"><label>Note</label><input type="text" id="int-note" placeholder="Dettaglio attività aggiuntiva"></div>
      <div id="int-err"></div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Salva Intensificazione</button>
    </form>`, () => {
      const empSel = document.getElementById('int-emp');
      const typeSel = document.getElementById('int-type');
      const colWrap = document.getElementById('int-col-wrap');
      const colSel = document.getElementById('int-colleague');

      const refreshColleagues = () => {
        const curEmpId = empSel.value;
        colSel.innerHTML =
          '<option value="">-- Seleziona collega --</option>' +
          emps
            .filter((e) => e.id !== curEmpId)
            .map((e) => `<option value="${e.id}">${e.last_name} ${e.first_name}</option>`)
            .join('');
      };
      const syncReq = () => {
        const req = typeSel.selectedOptions[0]?.dataset?.req === '1';
        colWrap.classList.toggle('hidden', !req);
        colSel.required = req;
      };
      empSel.addEventListener('change', refreshColleagues);
      typeSel.addEventListener('change', syncReq);
      refreshColleagues();
      syncReq();

      document.getElementById('int-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const req = typeSel.selectedOptions[0]?.dataset?.req === '1';
        if (req && !colSel.value) {
          document.getElementById('int-err').innerHTML = '<div class="error-box">Seleziona il collega sostituito.</div>';
          return;
        }
        await this.repo.adapter.saveIntensification({
          employee_id: empSel.value,
          type_id: typeSel.value,
          replaced_employee_id: req ? colSel.value : null,
          start_date: document.getElementById('int-start').value,
          end_date: document.getElementById('int-end').value,
          note: document.getElementById('int-note').value.trim()
        }, this.user);
        this.closeModal();
        await this.refreshData();
      });
    });
  }

  _openIntensificationTypeModal() {
    this.openModal('Nuova Tipologia Intensificazione', `<form id="int-type-form">
      <div class="form-group"><label>Nome Mansione</label><input type="text" id="itt-name" placeholder="Es. Pulizia Palestra" required></div>
      <div class="form-group"><label>Minuti Riconosciuti</label><input type="number" id="itt-min" min="5" max="480" value="30" required></div>
      <div class="form-group">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
          <input type="checkbox" id="itt-req-col" style="width:auto;">
          <span>Richiede specifica collega sostituito</span>
        </label>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Salva Tipologia</button>
    </form>`, () => {
      document.getElementById('int-type-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await this.repo.adapter.saveIntensificationType({
          name: document.getElementById('itt-name').value.trim(),
          minutes: Number(document.getElementById('itt-min').value),
          requires_colleague: document.getElementById('itt-req-col').checked,
          active: true
        }, this.user);
        this.closeModal();
        await this.refreshData();
      });
    });
  }

  _renderAmministrativoPunchesTab(container) {
    const { punches, employees, absences, settings, schedulePeriods } = this.bundle;
    const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));
    const today = toLocalDateStr();
    const targetDate = this.punchesDate || today;
    const shiftDateStr = (dateStr, delta) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + delta));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    };

    const dayPunches = punches
      .filter((p) => p.work_date === targetDate)
      .sort((a, b) => new Date(b.punched_at) - new Date(a.punched_at));

    const lastAvailableDate = punches.length > 0
      ? punches.reduce((maxD, p) => (p.work_date > maxD ? p.work_date : maxD), punches[0].work_date)
      : null;

    const summaryCache = {};
    const getSummaryFor = (empId) => {
      if (!(empId in summaryCache)) {
        const emp = empMap[empId];
        summaryCache[empId] = emp
          ? calculateDailySummary(emp, targetDate, punches, absences, settings, schedulePeriods, today)
          : null;
      }
      return summaryCache[empId];
    };

    const recentHtml = dayPunches
      .map((p) => {
        const emp = empMap[p.employee_id];
        const st = APPROVAL_STATUS[p.approval_status] || APPROVAL_STATUS.APPROVED;
        const deltaMin = calculatePunchDeltaMinutes(p, emp, getSummaryFor(p.employee_id), settings);
        const deltaBadge =
          deltaMin > 0
            ? `<span class="badge badge-blue">+${deltaMin} min</span>`
            : deltaMin < 0
              ? `<span class="badge badge-amber">${deltaMin} min</span>`
              : '<span class="badge badge-neutral">0 min</span>';
        return `<tr>
          <td>${emp ? `${emp.last_name} ${emp.first_name}` : p.employee_id}</td>
          <td>${formatTimeIT(p.punched_at)}</td>
          <td><span class="badge badge-${p.direction === 'IN' || p.direction === 'BREAK_IN' ? 'green' : 'red'}">${p.direction}</span></td>
          <td>${PUNCH_REASONS[p.reason]?.label || p.reason} ${p.is_manual ? '<span class="badge badge-neutral">Manuale</span>' : ''}</td>
          <td>${deltaBadge}</td>
          <td><span class="badge ${st.badge}">${st.label}</span></td>
        </tr>`;
      })
      .join('');

    const emptyDayHtml = `<tr><td colspan="6" style="padding:18px;text-align:center;">
      <div class="text-muted" style="margin-bottom:8px;">Nessuna timbratura registrata per il giorno <strong>${formatDateIT(targetDate)}</strong>.</div>
      ${lastAvailableDate && lastAvailableDate !== targetDate
        ? `<button type="button" id="btn-jump-last-punch-day" class="btn btn-sm btn-outline">Vai all'ultimo giorno con timbrature (${formatDateIT(lastAvailableDate)})</button>`
        : ''}
    </td></tr>`;

    container.innerHTML = `
      <div class="toolbar-row">
        <h1 style="margin:0;font-size:21px;color:var(--navy);">Consultazione Timbrature</h1>
        <button type="button" id="btn-amm-manual-punch" class="btn btn-primary btn-sm">+ Timbratura Manuale</button>
      </div>
      <div class="card">
        <div class="card-title">
          <span>Ultime Timbrature Registrate (${dayPunches.length})</span>
          ${this._renderDateNavHtml({ prefix: 'punch', targetDate, today })}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Ora</th><th>Direzione</th><th>Causale</th><th>DELTA MINUTI</th><th>Stato</th></tr></thead>
            <tbody>${recentHtml || emptyDayHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-amm-manual-punch').addEventListener('click', () => this._openManualPunchModal());
    this._bindDateNav({
      prefix: 'punch',
      targetDate,
      today,
      shiftDateStr,
      onChange: (newDate) => {
        this.setLoading(true, `Caricamento timbrature del ${formatDateIT(newDate)}...`);
        this.punchesDate = newDate;
        requestAnimationFrame(() => {
          this.render();
          this.setLoading(false);
        });
      }
    });
    document.getElementById('btn-jump-last-punch-day')?.addEventListener('click', () => {
      if (lastAvailableDate) {
        this.punchesDate = lastAvailableDate;
        this.render();
      }
    });
  }

  _renderAmministrativoAbsencesTab(container) {
    const { employees, absences } = this.bundle;
    const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));
    const absHtml = absences
      .map((a) => {
        const emp = empMap[a.employee_id];
        return `<tr>
          <td>${emp ? `${emp.last_name} ${emp.first_name}` : a.employee_id}</td>
          <td>${formatDateIT(a.start_date)} → ${formatDateIT(a.end_date)}</td>
          <td><span class="badge badge-neutral">${ABSENCE_TYPES[a.type] || a.type}</span></td>
          <td>${a.note || '-'}</td>
          <td><button type="button" class="btn btn-sm btn-outline btn-del-abs" data-id="${a.id}">Rimuovi</button></td>
        </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div class="toolbar-row">
        <h1 style="margin:0;font-size:21px;color:var(--navy);">Giustificativi & Assenze</h1>
        <button type="button" id="btn-amm-new-abs" class="btn btn-primary btn-sm">+ Registra Giustificativo</button>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Dipendente</th><th>Periodo</th><th>Tipo</th><th>Note</th><th>Azioni</th></tr></thead>
            <tbody>${absHtml || '<tr><td colspan="5" class="text-muted">Nessun giustificativo registrato.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-amm-new-abs').addEventListener('click', () => this._openAbsenceModal());
    document.querySelectorAll('.btn-del-abs').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.setLoading(true, 'Rimozione giustificativo...');
        try {
          await this.repo.adapter.deleteAbsence(btn.dataset.id, this.user);
          await this.refreshData();
        } catch (err) {
          alert(err.message);
        } finally {
          this.setLoading(false);
        }
      });
    });
  }
}
