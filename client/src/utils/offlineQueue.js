import { authFetch } from './api';

const DB_NAME = 'civicpulse_offline_db';
const STORE_NAME = 'sync_queue';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineItem(item) {
  const db = await openDb();
  const entry = {
    id: 'off-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    createdAt: new Date().toISOString(),
    status: 'pending',
    errorNote: null,
    ...item
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve(entry);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineQueue() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeOfflineItem(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function markOfflineItemFailed(item, errorNote) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ ...item, status: 'failed', errorNote });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function flushOfflineQueue() {
  if (!navigator.onLine) return { synced: 0, failed: 0 };
  const items = await getOfflineQueue();
  const pending = items.filter(i => i.status !== 'failed');
  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      let imageUrl = item.payload?.imageUrl || item.payload?.afterImageUrl;
      if (item.base64Image) {
        const upRes = await authFetch('/api/upload', {
          method: 'POST',
          body: JSON.stringify({
            base64Image: item.base64Image,
            filename: item.filename || `offline-${Date.now()}.jpg`
          })
        });
        const upData = await upRes.json();
        if (!upRes.ok) {
          if (upRes.status >= 400 && upRes.status < 500) {
            await markOfflineItemFailed(item, upData.error || `HTTP ${upRes.status}`);
            failed++;
          }
          continue;
        }
        imageUrl = upData.url;
      }

      const targetUrl =
        item.type === 'worker_resolution'
          ? `/api/complaints/${encodeURIComponent(item.complaintId)}/worker-resolve`
          : '/api/complaints';

      const bodyPayload =
        item.type === 'worker_resolution'
          ? { ...item.payload, afterImageUrl: imageUrl }
          : { ...item.payload, imageUrl };

      const res = await authFetch(targetUrl, {
        method: 'POST',
        body: JSON.stringify(bodyPayload)
      });
      if (res.ok) {
        await removeOfflineItem(item.id);
        synced++;
      } else if (res.status >= 400 && res.status < 500) {
        const errData = await res.json().catch(() => ({}));
        await markOfflineItemFailed(item, errData.error || `HTTP ${res.status}`);
        failed++;
      }
    } catch {
      // Network still unstable; leave pending for next online event
    }
  }
  return { synced, failed };
}
