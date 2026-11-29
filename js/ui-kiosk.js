/**
 * ATALog — Vista Kiosk Portineria (Tablet Chiosco)
 */

import { APP_NAME, APP_VERSION, QUALIFICATIONS, PUNCH_REASONS } from './config.js';
import { QrScannerController } from './qr-scanner.js';
import { enqueuePunch, getPendingPunches, flushOfflineQueue } from './offline-queue.js';

function playTone(type = 'success') {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'success') {
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else {
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    }
  } catch {
    // Audio non disponibile
  }
}

export class KioskView {
  constructor({ rootEl, repo, kioskCreds, onExitKiosk, onOpenModal, closeModal, onLongPressBrand }) {
    this.rootEl = rootEl;
    this.repo = repo;
    this.kioskCreds = kioskCreds;
    this.onExitKiosk = onExitKiosk;
    this.onOpenModal = onOpenModal;
    this.closeModal = closeModal;
    this.onLongPressBrand = onLongPressBrand;

    this.scanner = null;
    this.clockTimer = null;
    this.autoTimer = null;
    this.wakeLock = null;
    this.currentLookup = null;
    this.selectedDirection = 'IN';
    this.selectedReason = 'STANDARD';
    this._onVisibilityChange = this._handleVisibility.bind(this);
    this._onOnline = this._handleOnline.bind(this);
  }

  async mount() {
    this.renderScanScreen();
    this._startClock();
    this._acquireWakeLock();
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    window.addEventListener('online', this._onOnline);
    await this._refreshQueueBadge();
  }

  unmount() {
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.autoTimer) clearInterval(this.autoTimer);
    if (this.scanner) {
      this.scanner.stopCamera();
      this.scanner.stopHidListener();
    }
    if (this.wakeLock) {
      this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('online', this._onOnline);
  }

  async _acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // Ignorato su browser senza permesso
    }
  }

  _handleVisibility() {
    if (document.visibilityState === 'visible') {
      this._acquireWakeLock();
    }
  }

  async _handleOnline() {
    const res = await flushOfflineQueue((item) => this.repo.adapter.kioskSubmitPunch(item));
    await this._refreshQueueBadge();
    if (res.synced > 0) {
      this._showFeedback('success', `Sincronizzate ${res.synced} timbrature dalla coda offline.`);
    }
  }

  async _refreshQueueBadge() {
    const pending = await getPendingPunches();
    const el = document.getElementById('kiosk-queue-badge');
    if (el) {
      el.textContent = pending.length > 0 ? `Coda offline: ${pending.length}` : navigator.onLine ? 'Online' : 'Offline';
      el.className = `badge ${pending.length > 0 ? 'badge-amber' : navigator.onLine ? 'badge-green' : 'badge-red'}`;
    }
  }

  _startClock() {
    const tick = () => {
      const now = new Date();
      const clockEl = document.getElementById('kiosk-clock');
      const dateEl = document.getElementById('kiosk-date');
      if (clockEl) {
        clockEl.textContent = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
      if (dateEl) {
        dateEl.textContent = now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      }
    };
    tick();
    this.clockTimer = setInterval(tick, 1000);
  }

  renderScanScreen() {
    if (this.autoTimer) clearInterval(this.autoTimer);
    this.currentLookup = null;

    this.rootEl.innerHTML = `
      <header class="app-header">
        <div class="brand-area" id="kiosk-brand-btn">
          <img src="./icon-192.png" alt="ATALog" class="brand-logo">
          <div>
            <div class="brand-title">${APP_NAME} Portineria</div>
            <div style="font-size:12px;opacity:.85">${this.kioskCreds.plesso_name || 'Sede'}</div>
          </div>
          <span class="version-pill">${APP_VERSION}</span>
        </div>
        <div class="header-actions">
          <span id="kiosk-queue-badge" class="badge badge-green">Online</span>
          <button type="button" id="kiosk-exit-btn" class="btn btn-sm btn-ghost-white">Esci / Admin (PIN)</button>
        </div>
      </header>

      <div class="kiosk-shell">
        <div id="kiosk-feedback"></div>
        <div class="card">
          <div id="kiosk-clock" class="kiosk-clock">--:--:--</div>
          <div id="kiosk-date" class="kiosk-date"></div>

          <div class="kiosk-video-box">
            <video id="kiosk-video" playsinline muted></video>
          </div>
          <div id="kiosk-cam-status" class="text-muted" style="text-align:center;margin-bottom:12px;">
            Inizializzazione lettore QR...
          </div>

          <div class="flex-between">
            <button type="button" id="kiosk-retry-cam" class="btn btn-outline btn-sm">Riavvia Fotocamera</button>
            <form id="kiosk-manual-qr-form" class="flex-gap" style="flex:1;max-width:360px;">
              <input type="text" id="kiosk-manual-qr-input" placeholder="Codice badge manuale o scanner USB..." autocomplete="off">
              <button type="submit" class="btn btn-primary btn-sm">Leggi</button>
            </form>
          </div>
        </div>
      </div>
    `;

    this._attachBrandLongPress();
    document.getElementById('kiosk-exit-btn').addEventListener('click', () => this._promptExitPin());
    document.getElementById('kiosk-manual-qr-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('kiosk-manual-qr-input').value.trim();
      if (val) this._handleQrScanned(val);
    });

    if (this.scanner) {
      this.scanner.stopCamera();
      this.scanner.stopHidListener();
    }
    this.scanner = new QrScannerController({
      onScan: (token) => this._handleQrScanned(token),
      onStatus: (state, msg) => {
        const el = document.getElementById('kiosk-cam-status');
        if (el) {
          el.textContent = msg;
          el.className = state === 'error' ? 'error-box' : 'text-muted';
        }
      }
    });
    this.scanner.startHidListener();
    const videoEl = document.getElementById('kiosk-video');
    this.scanner.startCamera(videoEl);
    document.getElementById('kiosk-retry-cam').addEventListener('click', () => {
      this.scanner.stopCamera();
      this.scanner.startCamera(videoEl);
    });
    this._refreshQueueBadge();
  }

  _attachBrandLongPress() {
    const el = document.getElementById('kiosk-brand-btn');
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

  async _handleQrScanned(qrToken) {
    const fb = document.getElementById('kiosk-feedback');
    if (fb) fb.innerHTML = '<div class="card">Verifica badge in corso...</div>';

    try {
      const lookup = await this.repo.adapter.kioskLookupBadge(this.kioskCreds.device_token, qrToken);
      playTone('success');
      this.currentLookup = { ...lookup, qr_token: qrToken };
      this._renderConfirmScreen();
    } catch (err) {
      playTone('error');
      this._showFeedback('error', err.message || 'Badge non riconosciuto.');
    }
  }

  _renderConfirmScreen() {
    if (this.scanner) this.scanner.stopCamera();
    const { employee, last_direction_today, last_reason_today, autoconfirm_seconds } = this.currentLookup;
    const isInside = last_direction_today === 'IN' || last_direction_today === 'BREAK_IN';
    const isOnBreak = last_direction_today === 'BREAK_OUT';
    const isOnExternalService = last_direction_today === 'OUT' && last_reason_today === 'EXTERNAL_SERVICE';

    this.selectedDirection = isInside ? 'OUT' : isOnBreak ? 'BREAK_IN' : 'IN';
    this.selectedReason = isOnBreak ? 'BREAK' : isOnExternalService ? 'EXTERNAL_SERVICE' : 'STANDARD';

    const ICONS = {
      login: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>',
      logout: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
      clock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      plusClock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',
      coffee: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>',
      building: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><line x1="9" y1="6" x2="9.01" y2="6"/><line x1="15" y1="6" x2="15.01" y2="6"/><line x1="9" y1="10" x2="9.01" y2="10"/><line x1="15" y1="10" x2="15.01" y2="10"/><line x1="9" y1="14" x2="9.01" y2="14"/><line x1="15" y1="14" x2="15.01" y2="14"/></svg>',
      shift: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
      star: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
    };

    const mainBtnClass = isInside ? 'btn-kiosk-main-out' : 'btn-kiosk-main-in';
    const mainBtnIcon = isInside ? ICONS.logout : ICONS.login;
    const mainBtnLabel = isInside
      ? 'CONFERMA USCITA'
      : isOnBreak
        ? 'RIENTRO DA PAUSA'
        : isOnExternalService
          ? 'RIENTRO DA SERVIZIO ESTERNO'
          : 'CONFERMA INGRESSO';

    const statusText = isInside
      ? 'Attualmente IN SERVIZIO'
      : isOnBreak
        ? 'Attualmente IN PAUSA'
        : isOnExternalService
          ? 'Attualmente IN SERVIZIO ESTERNO'
          : 'Attualmente FUORI SERVIZIO';

    const variationButtons = isInside
      ? [
          { dir: 'OUT', reason: 'EARLY_OUT', cls: 'kiosk-var-amber', icon: ICONS.clock, label: 'Uscita Anticipata / Permesso' },
          { dir: 'OUT', reason: 'OVERTIME', cls: 'kiosk-var-slate', icon: ICONS.plusClock, label: 'Prolungamento / Straordinario' },
          { dir: 'BREAK_OUT', reason: 'BREAK', cls: 'kiosk-var-slate', icon: ICONS.coffee, label: 'Uscita Pausa' },
          { dir: 'OUT', reason: 'EXTERNAL_SERVICE', cls: 'kiosk-var-slate', icon: ICONS.building, label: 'Servizio Esterno / Altro Plesso' },
          { dir: 'OUT', reason: 'INTENSIFICATION', cls: 'kiosk-var-slate', icon: ICONS.star, label: 'Intensificazione' }
        ]
      : [
          { dir: 'IN', reason: 'LATE_IN', cls: 'kiosk-var-amber', icon: ICONS.clock, label: 'Ingresso Posticipato' },
          { dir: 'IN', reason: 'SLIPPED', cls: 'kiosk-var-slate', icon: ICONS.shift, label: 'Orario Scivolato' },
          ...(isOnBreak
            ? [{ dir: 'BREAK_IN', reason: 'BREAK', cls: 'kiosk-var-slate', icon: ICONS.coffee, label: 'Rientro da Pausa' }]
            : []),
          ...(isOnExternalService
            ? [{ dir: 'IN', reason: 'EXTERNAL_SERVICE', cls: 'kiosk-var-slate', icon: ICONS.building, label: 'Rientro da Servizio Esterno' }]
            : [])
        ];

    const isOdd = variationButtons.length % 2 === 1;
    const variationsHtml = variationButtons
      .map((b, idx) => {
        const spanCls = isOdd && idx === variationButtons.length - 1 ? 'kiosk-var-span2' : '';
        return `<button type="button" class="kiosk-var-card ${b.cls} ${spanCls} kiosk-var-btn" data-dir="${b.dir}" data-reason="${b.reason}">
          <span class="kiosk-var-check" aria-hidden="true">✓</span>
          ${b.icon}
          <span>${b.label}</span>
        </button>`;
      })
      .join('');

    this.rootEl.innerHTML = `
      <header class="app-header">
        <div class="brand-area">
          <img src="./icon-192.png" alt="ATALog" class="brand-logo">
          <div class="brand-title">${APP_NAME} — Conferma</div>
        </div>
        <button type="button" id="kiosk-cancel-btn" class="btn btn-sm btn-ghost-white">Annulla</button>
      </header>

      <div class="kiosk-shell">
        <div class="card">
          <div class="flex-between">
            <div>
              <h2 style="margin:0;color:var(--navy);font-size:24px;">${employee.last_name} ${employee.first_name}</h2>
              <p class="text-muted" style="margin:4px 0 0;">${QUALIFICATIONS[employee.qualification] || employee.qualification}</p>
            </div>
            <span class="badge ${isInside ? 'badge-green' : 'badge-neutral'}" style="font-size:14px;padding:6px 12px;">${statusText}</span>
          </div>

          <div id="kiosk-countdown-wrap" class="${autoconfirm_seconds > 0 ? '' : 'hidden'}">
            <div class="countdown-bar"><div id="kiosk-countdown-fill" class="countdown-fill" style="width:100%"></div></div>
            <div id="kiosk-countdown-label" class="text-muted" style="text-align:center;">Auto-conferma tra ${autoconfirm_seconds}s (tocca una variazione per fermare)</div>
          </div>

          <div style="margin-top:14px;">
            <button type="button" id="kiosk-main-submit" class="btn btn-kiosk-main ${mainBtnClass}">
              ${mainBtnIcon}
              <span>${mainBtnLabel}</span>
            </button>
          </div>

          <h3 style="margin:18px 0 8px;font-size:14px;color:var(--text-muted);text-transform:uppercase;">Oppure seleziona una variazione / causale</h3>
          <div class="kiosk-actions-grid">
            ${variationsHtml}
          </div>

          <div class="form-group" style="margin-top:16px;">
            <label for="kiosk-note-input">Nota rapida (opzionale)</label>
            <input type="text" id="kiosk-note-input" placeholder="Es. Sostituzione collega, visita medica, plesso Nord...">
          </div>

          <div class="flex-between">
            <button type="button" id="kiosk-cancel-btn-2" class="btn btn-outline">Annulla e torna allo scanner</button>
            <span id="kiosk-selected-badge" class="badge badge-green">Azione: ${mainBtnLabel} (${PUNCH_REASONS[this.selectedReason].label})</span>
          </div>
        </div>
      </div>
    `;

    const stopCountdown = () => {
      if (this.autoTimer) {
        clearInterval(this.autoTimer);
        this.autoTimer = null;
      }
      const wrap = document.getElementById('kiosk-countdown-wrap');
      if (wrap) wrap.classList.add('hidden');
    };

    document.getElementById('kiosk-cancel-btn').addEventListener('click', () => this.renderScanScreen());
    document.getElementById('kiosk-cancel-btn-2').addEventListener('click', () => this.renderScanScreen());
    document.getElementById('kiosk-note-input').addEventListener('focus', stopCountdown);

    document.getElementById('kiosk-main-submit').addEventListener('click', () => {
      stopCountdown();
      this._submitPunch();
    });

    document.querySelectorAll('.kiosk-var-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopCountdown();
        document.querySelectorAll('.kiosk-var-btn').forEach((el) => el.classList.remove('selected'));
        btn.classList.add('selected');
        if (btn.dataset.reason === 'INTENSIFICATION') {
          this._openKioskIntensificationModal();
          return;
        }
        this.selectedDirection = btn.dataset.dir;
        this.selectedReason = btn.dataset.reason;
        this._submitPunch();
      });
    });

    if (autoconfirm_seconds > 0) {
      const totalMs = autoconfirm_seconds * 1000;
      const startTs = Date.now();
      this.autoTimer = setInterval(() => {
        const elapsed = Date.now() - startTs;
        const left = Math.max(0, totalMs - elapsed);
        const pct = (left / totalMs) * 100;
        const fill = document.getElementById('kiosk-countdown-fill');
        const lbl = document.getElementById('kiosk-countdown-label');
        if (fill) fill.style.width = `${pct}%`;
        if (lbl) lbl.textContent = `Auto-conferma tra ${Math.ceil(left / 1000)}s (tocca una variazione per fermare)`;
        if (left <= 0) {
          stopCountdown();
          this._submitPunch();
        }
      }, 100);
    }
  }

  _openKioskIntensificationModal() {
    const types = this.currentLookup?.intensification_types || [];
    const colleagues = this.currentLookup?.colleagues || [];
    if (types.length === 0) {
      this._showFeedback('error', 'Nessuna tipologia di intensificazione attiva nel catalogo DSGA.');
      return;
    }

    const typeOpts = types
      .map((t) => `<option value="${t.id}" data-req="${t.requires_colleague ? '1' : '0'}">${t.name} (+${t.minutes} min)</option>`)
      .join('');
    const colOpts = colleagues
      .map((c) => `<option value="${c.id}">${c.last_name} ${c.first_name}</option>`)
      .join('');

    this.onOpenModal(
      'Registra Intensificazione + Uscita',
      `<form id="kiosk-int-form">
        <div class="form-group">
          <label for="ki-type">Mansione svolta (Piano DSGA)</label>
          <select id="ki-type">${typeOpts}</select>
        </div>
        <div class="form-group ${types[0].requires_colleague ? '' : 'hidden'}" id="ki-col-wrap">
          <label for="ki-colleague">Collega sostituito (obbligatorio)</label>
          <select id="ki-colleague"><option value="">-- Seleziona collega --</option>${colOpts}</select>
        </div>
        <div class="form-group">
          <label for="ki-note">Nota (opzionale)</label>
          <input type="text" id="ki-note" placeholder="Dettaglio attività...">
        </div>
        <div id="ki-err"></div>
        <button type="submit" class="btn btn-primary btn-lg" style="width:100%;">Conferma Uscita e Intensificazione</button>
      </form>`,
      () => {
        const typeSel = document.getElementById('ki-type');
        const colWrap = document.getElementById('ki-col-wrap');
        const colSel = document.getElementById('ki-colleague');
        const syncReq = () => {
          const req = typeSel.selectedOptions[0]?.dataset?.req === '1';
          colWrap.classList.toggle('hidden', !req);
          colSel.required = req;
        };
        typeSel.addEventListener('change', syncReq);
        syncReq();

        document.getElementById('kiosk-int-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const req = typeSel.selectedOptions[0]?.dataset?.req === '1';
          if (req && !colSel.value) {
            document.getElementById('ki-err').innerHTML = '<div class="error-box">Seleziona il collega sostituito.</div>';
            return;
          }
          const nowIso = new Date().toISOString();
          const noteVal = document.getElementById('ki-note').value.trim();
          const empName = `${this.currentLookup.employee.last_name} ${this.currentLookup.employee.first_name}`;
          try {
            await this.repo.adapter.kioskSubmitPunch({
              device_token: this.kioskCreds.device_token,
              client_event_id: crypto.randomUUID(),
              qr_token: this.currentLookup.qr_token,
              direction: 'OUT',
              reason: 'STANDARD',
              note: noteVal,
              punched_at: nowIso
            });
            await this.repo.adapter.kioskSubmitIntensification({
              device_token: this.kioskCreds.device_token,
              client_event_id: crypto.randomUUID(),
              qr_token: this.currentLookup.qr_token,
              type_id: typeSel.value,
              replaced_employee_id: req ? colSel.value : null,
              note: noteVal,
              punched_at: nowIso
            });
            this.closeModal();
            playTone('success');
            this.renderScanScreen();
            this._showFeedback('success', `Uscita e Intensificazione registrate per ${empName} (in attesa validazione DSGA).`);
          } catch (err) {
            document.getElementById('ki-err').innerHTML = `<div class="error-box">${err.message}</div>`;
          }
        });
      }
    );
  }

  async _submitPunch() {
    const note = document.getElementById('kiosk-note-input')?.value?.trim() || '';
    const payload = {
      device_token: this.kioskCreds.device_token,
      client_event_id: crypto.randomUUID(),
      qr_token: this.currentLookup.qr_token,
      direction: this.selectedDirection,
      reason: this.selectedReason,
      note,
      punched_at: new Date().toISOString()
    };

    const empName = `${this.currentLookup.employee.last_name} ${this.currentLookup.employee.first_name}`;
    const reasonLabel = PUNCH_REASONS[this.selectedReason]?.label || this.selectedReason;

    try {
      if (!navigator.onLine) {
        throw new Error('OFFLINE');
      }
      await this.repo.adapter.kioskSubmitPunch(payload);
      playTone('success');
      this.renderScanScreen();
      this._showFeedback('success', `Timbratura registrata per ${empName} (${this.selectedDirection} • ${reasonLabel}).`);
    } catch (err) {
      // Salva in coda offline su IndexedDB in caso di assenza rete o timeout
      await enqueuePunch(payload);
      await this._refreshQueueBadge();
      playTone('success');
      this.renderScanScreen();
      this._showFeedback(
        'success',
        `Rete assente (${err.message}). Timbratura di ${empName} salvata in coda offline su IndexedDB e verrà sincronizzata automaticamente.`
      );
    }
  }

  _showFeedback(type, message) {
    const el = document.getElementById('kiosk-feedback');
    if (!el) return;
    el.innerHTML = `<div class="${type === 'error' ? 'error-box' : 'success-box'}">${message}</div>`;
    setTimeout(() => {
      if (el) el.innerHTML = '';
    }, 6000);
  }

  _promptExitPin() {
    this.onOpenModal(
      'Sblocco Postazione Kiosk',
      `<form id="kiosk-pin-form">
        <p class="text-muted">Inserisci il PIN amministrativo del tablet per uscire dalla modalità Kiosk.</p>
        <div class="form-group">
          <label for="kiosk-pin-input">PIN Amministrativo</label>
          <input type="password" id="kiosk-pin-input" inputmode="numeric" required autofocus>
        </div>
        <div id="kiosk-pin-error"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Sblocca e torna al Login</button>
      </form>`,
      () => {
        document.getElementById('kiosk-pin-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const pin = document.getElementById('kiosk-pin-input').value.trim();
          const errEl = document.getElementById('kiosk-pin-error');
          try {
            const ok = await this.repo.adapter.kioskVerifyPin(this.kioskCreds.device_token, pin);
            if (!ok) {
              errEl.innerHTML = '<div class="error-box">PIN errato.</div>';
              return;
            }
            this.closeModal();
            this.onExitKiosk();
          } catch (err) {
            errEl.innerHTML = `<div class="error-box">${err.message}</div>`;
          }
        });
      }
    );
  }
}
