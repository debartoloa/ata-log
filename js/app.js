/**
 * ATALog — Entry Point & Orchestratore Principale
 */

import { APP_NAME, APP_VERSION, KIOSK_CREDS_KEY, SESSION_USER_KEY } from './config.js';
import { DataRepository, getBackendConfig, saveBackendConfig } from './api.js';
import { KioskView } from './ui-kiosk.js';
import { AdminView } from './ui-admin.js';
import {
  getSuperVaultStatus,
  initSuperPassword,
  verifySuperPassword,
  rotateSuperPassword
} from './super-auth.js';

const repo = new DataRepository();
const viewRoot = document.getElementById('view-root');
const loadingEl = document.getElementById('global-loading');
const loadingTextEl = document.getElementById('global-loading-text');
const statusBannerEl = document.getElementById('global-status-banner');
const statusTextEl = document.getElementById('global-status-text');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');

let activeView = null;

function setLoading(isLoading, text = 'Elaborazione in corso...') {
  loadingTextEl.textContent = text;
  loadingEl.classList.toggle('hidden', !isLoading);
}

function openModal(title, html, onReady) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modalBackdrop.classList.remove('hidden');
  if (onReady) onReady();
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalBackdrop.querySelector('.modal-box')?.classList.remove('modal-lg');
  modalBody.innerHTML = '';
}

document.getElementById('modal-close-btn').addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});

function updateNetworkBanner() {
  if (!navigator.onLine) {
    statusTextEl.textContent = 'Modalità Offline: le timbrature Kiosk vengono salvate in coda locale su IndexedDB.';
    statusBannerEl.classList.remove('hidden', 'error');
  } else {
    statusBannerEl.classList.add('hidden');
  }
}

window.addEventListener('online', updateNetworkBanner);
window.addEventListener('offline', updateNetworkBanner);
updateNetworkBanner();

// Registrazione Service Worker con percorsi relativi (./)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('Registrazione Service Worker non riuscita:', err);
    });
  });
}

function unmountActiveView() {
  if (activeView && typeof activeView.unmount === 'function') {
    activeView.unmount();
  }
  activeView = null;
}

function getKioskCreds() {
  try {
    const raw = localStorage.getItem(KIOSK_CREDS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getSavedAdminSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function launchAdmin(user, accessToken = null) {
  unmountActiveView();
  if (accessToken && repo.adapter.setAccessToken) {
    repo.adapter.setAccessToken(accessToken);
  }
  sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify({ user, accessToken }));

  // Controllo Wizard una tantum Super Password al primo accesso Admin
  try {
    const vaultStatus = await getSuperVaultStatus(repo);
    if (vaultStatus && !vaultStatus.initialized && user.role === 'DSGA') {
      promptSuperPasswordWizard();
    }
  } catch {
    // Non blocca l'accesso
  }

  activeView = new AdminView({
    rootEl: viewRoot,
    repo,
    user,
    setLoading,
    openModal,
    closeModal,
    onLongPressBrand: openSuperAdminLoginModal,
    onLogout: () => {
      sessionStorage.removeItem(SESSION_USER_KEY);
      renderLoginScreen();
    }
  });
  await activeView.mount();
}

async function launchKiosk(kioskCreds) {
  unmountActiveView();
  localStorage.setItem(KIOSK_CREDS_KEY, JSON.stringify(kioskCreds));
  activeView = new KioskView({
    rootEl: viewRoot,
    repo,
    kioskCreds,
    onOpenModal: openModal,
    closeModal,
    onLongPressBrand: openSuperAdminLoginModal,
    onExitKiosk: () => {
      localStorage.removeItem(KIOSK_CREDS_KEY);
      renderLoginScreen();
    }
  });
  await activeView.mount();
}

function renderLoginScreen() {
  unmountActiveView();
  const cfg = getBackendConfig();
  const isDemo = cfg.mode === 'demo';

  viewRoot.innerHTML = `
    <header class="app-header">
      <div class="brand-area" id="login-brand-btn">
        <img src="./icon-192.png" alt="ATALog" class="brand-logo">
        <div>
          <div class="brand-title">${APP_NAME}</div>
          <div style="font-size:12px;opacity:.85">Presenze Personale ATA</div>
        </div>
        <span class="version-pill">${APP_VERSION}</span>
      </div>
      <button type="button" id="btn-backend-cfg" class="btn btn-sm btn-ghost-white">
        ${isDemo ? 'Modalità: Demo Locale' : 'Modalità: Supabase UE'}
      </button>
    </header>

    <div class="login-wrapper">
      <div class="card">
        <h1 class="card-title">Accesso Amministrativo (DSGA / Segreteria)</h1>
        <form id="admin-login-form">
          <div class="form-group">
            <label for="login-email">Email Istituzionale</label>
            <input type="email" id="login-email" value="${isDemo ? 'dsga@scuola.edu.it' : ''}" required>
          </div>
          <div class="form-group">
            <label for="login-pwd">Password</label>
            <input type="password" id="login-pwd" value="${isDemo ? 'dsga1234' : ''}" required>
          </div>
          <div id="login-error"></div>
          <button type="submit" id="login-submit-btn" class="btn btn-primary btn-lg" style="width:100%;">Accedi alla Dashboard</button>
        </form>
        <div class="flex-between" style="margin-top:12px;">
          <button type="button" id="btn-reset-pwd" class="btn btn-sm btn-outline">Password dimenticata?</button>
          ${isDemo ? '<span class="text-muted">Segreteria: segreteria@scuola.edu.it / segr1234 • Amministrativo: martire@scuola.edu.it / amm1234</span>' : ''}
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Attiva Postazione Kiosk (Tablet Portineria)</h2>
        <form id="kiosk-activate-form">
          <div class="form-group">
            <label for="kiosk-token-input">Token Dispositivo Kiosk</label>
            <input type="text" id="kiosk-token-input" value="${isDemo ? 'KIOSK-MATTEI-01' : ''}" placeholder="KIOSK-..." required>
          </div>
          <div class="form-group">
            <label for="kiosk-plesso-label">Nome Plesso (etichetta locale)</label>
            <input type="text" id="kiosk-plesso-label" value="${isDemo ? 'Sede Principale Mattei' : ''}" placeholder="Es. Sede Principale Mattei">
          </div>
          <div id="kiosk-act-error"></div>
          <button type="submit" class="btn btn-green btn-lg" style="width:100%;">Avvia Modalità Chiosco</button>
        </form>
        ${isDemo ? '<p class="text-muted" style="margin-top:8px;">PIN uscita Kiosk demo: <strong>1234</strong> • Badge QR test: <code>ATA-MATTEI-DEBARTOLO</code></p>' : ''}
      </div>
    </div>
  `;

  // Scorciatoia discreta (pressione prolungata 1.8s su logo/versione)
  const brandEl = document.getElementById('login-brand-btn');
  let pressTimer = null;
  const startPress = () => { pressTimer = setTimeout(openSuperAdminLoginModal, 1800); };
  const cancelPress = () => { if (pressTimer) clearTimeout(pressTimer); };
  brandEl.addEventListener('mousedown', startPress);
  brandEl.addEventListener('touchstart', startPress, { passive: true });
  brandEl.addEventListener('mouseup', cancelPress);
  brandEl.addEventListener('mouseleave', cancelPress);
  brandEl.addEventListener('touchend', cancelPress);

  document.getElementById('btn-backend-cfg').addEventListener('click', openBackendConfigModal);

  document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const pwd = document.getElementById('login-pwd').value;
    const errEl = document.getElementById('login-error');
    const btn = document.getElementById('login-submit-btn');
    errEl.innerHTML = '';
    btn.disabled = true;
    setLoading(true, 'Autenticazione in corso...');
    try {
      const res = await repo.adapter.signIn(email, pwd);
      await launchAdmin(res.user, res.accessToken || null);
    } catch (err) {
      errEl.innerHTML = `<div class="error-box">${err.message}</div>`;
    } finally {
      btn.disabled = false;
      setLoading(false);
    }
  });

  document.getElementById('btn-reset-pwd').addEventListener('click', async () => {
    const email = document.getElementById('login-email').value.trim();
    if (!email) {
      alert('Inserisci prima la tua email nel campo Email Istituzionale.');
      return;
    }
    setLoading(true, 'Invio richiesta ripristino password...');
    try {
      const res = await repo.adapter.resetPassword(email);
      alert(res.message);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  });

  document.getElementById('kiosk-activate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = document.getElementById('kiosk-token-input').value.trim();
    const plessoName = document.getElementById('kiosk-plesso-label').value.trim() || 'Portineria';
    if (!token) return;
    await launchKiosk({ device_token: token, plesso_name: plessoName });
  });
}

function openBackendConfigModal() {
  const cfg = getBackendConfig();
  openModal('Configurazione Backend (Demo / Supabase UE)', `<form id="cfg-form">
    <div class="form-group">
      <label>Modalità Operativa</label>
      <select id="cfg-mode">
        <option value="demo" ${cfg.mode === 'demo' ? 'selected' : ''}>Demo Locale (IndexedDB offline)</option>
        <option value="supabase" ${cfg.mode === 'supabase' ? 'selected' : ''}>Supabase Cloud (Regione UE)</option>
      </select>
    </div>
    <div id="cfg-sb-fields" class="${cfg.mode === 'supabase' ? '' : 'hidden'}">
      <div class="form-group"><label>Supabase Project URL</label><input type="url" id="cfg-url" value="${cfg.supabaseUrl || ''}" placeholder="https://xyz.supabase.co"></div>
      <div class="form-group"><label>Supabase Anon Key</label><input type="text" id="cfg-key" value="${cfg.supabaseAnonKey || ''}" placeholder="eyJ..."></div>
    </div>
    <button type="submit" class="btn btn-primary" style="width:100%;">Salva Configurazione</button>
  </form>`, () => {
    const modeSel = document.getElementById('cfg-mode');
    const sbFields = document.getElementById('cfg-sb-fields');
    modeSel.addEventListener('change', () => {
      sbFields.classList.toggle('hidden', modeSel.value !== 'supabase');
    });
    document.getElementById('cfg-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const mode = modeSel.value;
      const supabaseUrl = document.getElementById('cfg-url').value.trim();
      const supabaseAnonKey = document.getElementById('cfg-key').value.trim();
      if (mode === 'supabase' && (!supabaseUrl || !supabaseAnonKey)) {
        alert('Inserisci Project URL e Anon Key di Supabase.');
        return;
      }
      saveBackendConfig({ mode, supabaseUrl, supabaseAnonKey });
      repo.reloadAdapter();
      closeModal();
      renderLoginScreen();
    });
  });
}

function promptSuperPasswordWizard() {
  openModal('Setup Iniziale Manutentore (Una Tantum)', `<form id="sp-wizard-form">
    <p class="text-muted">Imposta ora la <strong>Super Password Tecnica / Manutentore</strong> (minimo 8 caratteri) per accessi di emergenza. Dopo il salvataggio questo wizard si bloccherà permanentemente.</p>
    <div class="form-group"><label>Super Password (min 8 caratteri)</label><input type="password" id="spw-1" minlength="8" required></div>
    <div class="form-group"><label>Conferma Super Password</label><input type="password" id="spw-2" minlength="8" required></div>
    <div id="spw-err"></div>
    <div class="flex-gap">
      <button type="submit" class="btn btn-primary" style="flex:1;">Salva e Blocca Wizard</button>
    </div>
  </form>`, () => {
    document.getElementById('sp-wizard-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const p1 = document.getElementById('spw-1').value;
      const p2 = document.getElementById('spw-2').value;
      const errEl = document.getElementById('spw-err');
      if (p1 !== p2) {
        errEl.innerHTML = '<div class="error-box">Le password non coincidono.</div>';
        return;
      }
      try {
        await initSuperPassword(repo, p1);
        closeModal();
        alert('Super Password Tecnica salvata con successo (hash+salt isolato).');
      } catch (err) {
        errEl.innerHTML = `<div class="error-box">${err.message}</div>`;
      }
    });
  });
}

async function openSuperAdminLoginModal() {
  const status = await getSuperVaultStatus(repo).catch(() => ({ initialized: false }));
  if (!status.initialized) {
    promptSuperPasswordWizard();
    return;
  }

  openModal('Accesso Manutentore Tecnico', `<form id="sp-login-form">
    <div class="form-group"><label>Super Password Tecnica</label><input type="password" id="spl-pwd" required autofocus></div>
    <div id="spl-err"></div>
    <button type="submit" class="btn btn-primary" style="width:100%;">Verifica ed Entra</button>
  </form>`, () => {
    document.getElementById('sp-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pwd = document.getElementById('spl-pwd').value;
      const errEl = document.getElementById('spl-err');
      try {
        await verifySuperPassword(repo, pwd);
        openSuperAdminPanel(pwd);
      } catch (err) {
        errEl.innerHTML = `<div class="error-box">${err.message}</div>`;
      }
    });
  });
}

function openSuperAdminPanel(currentSuperPwd) {
  openModal('Console Manutentore (SUPERADMIN)', `
    <div class="card">
      <h3 class="card-title">Azioni Rapide di Ripristino</h3>
      <div class="flex-gap">
        <button type="button" id="sa-unlock-kiosk" class="btn btn-amber btn-sm">Sblocca Kiosk Locale</button>
        ${repo.mode === 'demo' ? '<button type="button" id="sa-enter-dsga" class="btn btn-green btn-sm">Apri Dashboard SUPERADMIN (Demo)</button>' : ''}
      </div>
    </div>

    ${repo.mode === 'demo' ? `<div class="card">
      <h3 class="card-title">Reimposta Password Utente (Demo)</h3>
      <form id="sa-reset-form">
        <div class="form-group"><label>Email Utente</label><input type="email" id="sa-email" value="dsga@scuola.edu.it" required></div>
        <div class="form-group"><label>Nuova Password</label><input type="text" id="sa-newpwd" value="dsga1234" required></div>
        <button type="submit" class="btn btn-primary btn-sm">Aggiorna Password</button>
      </form>
    </div>` : ''}

    <div class="card">
      <h3 class="card-title">Ruota Super Password</h3>
      <form id="sa-rotate-form">
        <div class="form-group"><label>Nuova Super Password (min 8 caratteri)</label><input type="password" id="sa-rot-pwd" minlength="8" required></div>
        <button type="submit" class="btn btn-outline btn-sm">Ruota Super Password</button>
      </form>
    </div>
  `, () => {
    document.getElementById('sa-unlock-kiosk').addEventListener('click', () => {
      localStorage.removeItem(KIOSK_CREDS_KEY);
      closeModal();
      renderLoginScreen();
    });

    document.getElementById('sa-enter-dsga')?.addEventListener('click', async () => {
      closeModal();
      await launchAdmin({ id: 'superadmin', email: 'manutentore@local', full_name: 'Manutentore Tecnico', role: 'SUPERADMIN' });
    });

    document.getElementById('sa-reset-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await repo.adapter.resetDemoAdminPassword(
          document.getElementById('sa-email').value.trim(),
          document.getElementById('sa-newpwd').value
        );
        alert('Password aggiornata.');
      } catch (err) {
        alert(err.message);
      }
    });

    document.getElementById('sa-rotate-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await rotateSuperPassword(repo, currentSuperPwd, document.getElementById('sa-rot-pwd').value);
        alert('Super Password ruotata con successo.');
        closeModal();
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

// Avvio applicazione
(async function bootstrap() {
  const kioskCreds = getKioskCreds();
  if (kioskCreds?.device_token) {
    await launchKiosk(kioskCreds);
    return;
  }
  const saved = getSavedAdminSession();
  if (saved?.user) {
    await launchAdmin(saved.user, saved.accessToken || null);
    return;
  }
  renderLoginScreen();
})();
