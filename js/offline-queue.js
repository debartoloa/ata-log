/**
 * ATALog — Coda offline resiliente su IndexedDB per timbrature Kiosk
 * Garantisce idempotenza tramite client_event_id UUID e sincronizzazione automatica al ritorno online.
 */

const QUEUE_DB_NAME = 'atalog_offline_queue';
const QUEUE_STORE = 'pending_punches';

function openQueueDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'client_event_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueuePunch(punchPayload) {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).put({
      ...punchPayload,
      queued_at: new Date().toISOString()
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingPunches() {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const req = tx.objectStore(QUEUE_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removeQueuedPunch(clientEventId) {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).delete(clientEventId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function flushOfflineQueue(submitFn) {
  if (!navigator.onLine) return { synced: 0, remaining: (await getPendingPunches()).length };
  const items = await getPendingPunches();
  let synced = 0;
  for (const item of items) {
    try {
      await submitFn(item);
      await removeQueuedPunch(item.client_event_id);
      synced += 1;
    } catch {
      // Mantiene in coda per il prossimo tentativo
      break;
    }
  }
  const remaining = (await getPendingPunches()).length;
  return { synced, remaining };
}
