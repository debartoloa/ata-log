/**
 * ATALog — Super Password Tecnica / Manutentore (Web Crypto PBKDF2-SHA256)
 * Archiviazione isolata in IndexedDB (Demo) o tech_vault RPC (Supabase),
 * esclusa dai backup/export e protetta da anti brute-force.
 */

const VAULT_DB_NAME = 'atalog_tech_vault';
const VAULT_STORE = 'vault';
const PBKDF2_ITERATIONS = 100000;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateSaltHex(byteLen = 16) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function deriveKeyHashHex(password, saltHex, iterations = PBKDF2_ITERATIONS) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function openVaultDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE)) {
        db.createObjectStore(VAULT_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function localGetVault() {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VAULT_STORE, 'readonly');
    const req = tx.objectStore(VAULT_STORE).get(1);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function localSaveVault(record) {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VAULT_STORE, 'readwrite');
    tx.objectStore(VAULT_STORE).put({ id: 1, ...record });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSuperVaultStatus(repo) {
  if (repo.mode === 'supabase') {
    return repo.adapter.rpc('tech_vault_status', {});
  }
  const v = await localGetVault();
  if (!v) return { initialized: false, locked: false };
  return {
    initialized: true,
    salt_hex: v.salt_hex,
    iterations: v.iterations,
    locked: Boolean(v.locked_until && v.locked_until > Date.now()),
    locked_until: v.locked_until
  };
}

export async function initSuperPassword(repo, password) {
  if (!password || password.length < 8) {
    throw new Error('La Super Password deve contenere almeno 8 caratteri.');
  }
  const saltHex = generateSaltHex(16);
  const hashHex = await deriveKeyHashHex(password, saltHex, PBKDF2_ITERATIONS);

  if (repo.mode === 'supabase') {
    const res = await repo.adapter.rpc('tech_vault_init', {
      p_salt_hex: saltHex,
      p_hash_hex: hashHex,
      p_iterations: PBKDF2_ITERATIONS
    });
    if (!res?.ok) throw new Error(res?.error || 'Wizard Super Password già completato.');
    return res;
  }

  const existing = await localGetVault();
  if (existing) throw new Error('Wizard Super Password già completato e bloccato.');
  await localSaveVault({
    salt_hex: saltHex,
    hash_hex: hashHex,
    iterations: PBKDF2_ITERATIONS,
    failed_attempts: 0,
    locked_until: null,
    initialized_at: new Date().toISOString()
  });
  return { ok: true };
}

export async function verifySuperPassword(repo, password) {
  const status = await getSuperVaultStatus(repo);
  if (!status?.initialized) {
    throw new Error('Super Password non ancora configurata. Completa il Wizard iniziale.');
  }
  if (status.locked) {
    throw new Error('Accesso temporaneamente bloccato per troppi tentativi errati. Riprova tra qualche minuto.');
  }

  const candidateHash = await deriveKeyHashHex(password, status.salt_hex, status.iterations || PBKDF2_ITERATIONS);

  if (repo.mode === 'supabase') {
    const res = await repo.adapter.rpc('tech_vault_verify', { p_hash_hex: candidateHash });
    if (!res?.ok) throw new Error(res?.error || 'Super Password non valida.');
    return true;
  }

  const v = await localGetVault();
  if (constantTimeEqual(v.hash_hex, candidateHash)) {
    await localSaveVault({ ...v, failed_attempts: 0, locked_until: null });
    return true;
  }

  const attempts = (v.failed_attempts || 0) + 1;
  const lockedUntil = attempts >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : null;
  await localSaveVault({ ...v, failed_attempts: attempts, locked_until: lockedUntil });
  throw new Error(`Super Password errata (${attempts}/${MAX_ATTEMPTS}).`);
}

export async function rotateSuperPassword(repo, currentPassword, newPassword) {
  if (!newPassword || newPassword.length < 8) {
    throw new Error('La nuova Super Password deve contenere almeno 8 caratteri.');
  }
  const status = await getSuperVaultStatus(repo);
  if (!status?.initialized) throw new Error('Vault non inizializzato.');

  const curHash = await deriveKeyHashHex(currentPassword, status.salt_hex, status.iterations || PBKDF2_ITERATIONS);
  const newSalt = generateSaltHex(16);
  const newHash = await deriveKeyHashHex(newPassword, newSalt, PBKDF2_ITERATIONS);

  if (repo.mode === 'supabase') {
    const res = await repo.adapter.rpc('tech_vault_rotate', {
      p_current_hash_hex: curHash,
      p_new_salt_hex: newSalt,
      p_new_hash_hex: newHash,
      p_new_iterations: PBKDF2_ITERATIONS
    });
    if (!res?.ok) throw new Error(res?.error || 'Rotazione non riuscita.');
    return true;
  }

  const v = await localGetVault();
  if (!constantTimeEqual(v.hash_hex, curHash)) {
    throw new Error('Super Password attuale errata.');
  }
  await localSaveVault({
    ...v,
    salt_hex: newSalt,
    hash_hex: newHash,
    iterations: PBKDF2_ITERATIONS,
    failed_attempts: 0,
    locked_until: null,
    updated_at: new Date().toISOString()
  });
  return true;
}
