import type {
  PendingOfflineApontamento,
  RegistrarApontamentoInput,
  SnapshotDadosErp,
} from '../types/erp';
import { generateUuid } from './format';

const DB_NAME = 'agrocontrol_offline_db';
const DB_VERSION = 1;
const STORE_QUEUE = 'pending_apontamentos';
const STORE_SNAPSHOT = 'reference_snapshot';
const SNAPSHOT_KEY = 'current';

const LS_QUEUE_KEY = 'agrocontrol_pending_apontamentos_v1';
const LS_SNAPSHOT_KEY = 'agrocontrol_reference_snapshot_v1';

// Fallback em memória caso IndexedDB e localStorage estejam indisponíveis (ex.: testes Node)
const memoryQueue = new Map<string, PendingOfflineApontamento>();
let memorySnapshot: SnapshotDadosErp | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'client_uuid' });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOT)) {
        db.createObjectStore(STORE_SNAPSHOT);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir IndexedDB'));
  });
}

function readLsQueue(): PendingOfflineApontamento[] {
  if (!hasLocalStorage()) {
    return Array.from(memoryQueue.values());
  }
  try {
    const raw = localStorage.getItem(LS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLsQueue(items: PendingOfflineApontamento[]): void {
  if (!hasLocalStorage()) {
    memoryQueue.clear();
    items.forEach((item) => memoryQueue.set(item.client_uuid, item));
    return;
  }
  try {
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // quota exceeded ou storage bloqueado
  }
}

export async function enqueueApontamento(
  payload: RegistrarApontamentoInput,
): Promise<PendingOfflineApontamento> {
  const client_uuid = payload.client_uuid || generateUuid();
  const entry: PendingOfflineApontamento = {
    client_uuid,
    created_at: new Date().toISOString(),
    payload: { ...payload, client_uuid },
    tentativas: 0,
  };

  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return entry;
    } catch {
      // Fallback para localStorage
    }
  }

  const queue = readLsQueue().filter((i) => i.client_uuid !== client_uuid);
  queue.push(entry);
  writeLsQueue(queue);
  return entry;
}

export async function listPendingApontamentos(): Promise<PendingOfflineApontamento[]> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      const items = await new Promise<PendingOfflineApontamento[]>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve((req.result as PendingOfflineApontamento[]) ?? []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return items.sort((a, b) => a.created_at.localeCompare(b.created_at));
    } catch {
      // Fallback
    }
  }

  return readLsQueue().sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function removePendingApontamento(clientUuid: string): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).delete(clientUuid);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      // Fallback
    }
  }

  const queue = readLsQueue().filter((i) => i.client_uuid !== clientUuid);
  writeLsQueue(queue);
}

export async function updatePendingError(clientUuid: string, erro: string): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        const store = tx.objectStore(STORE_QUEUE);
        const getReq = store.get(clientUuid);
        getReq.onsuccess = () => {
          const item = getReq.result as PendingOfflineApontamento | undefined;
          if (item) {
            item.tentativas += 1;
            item.ultimo_erro = erro;
            store.put(item);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      // Fallback
    }
  }

  const queue = readLsQueue().map((i) =>
    i.client_uuid === clientUuid
      ? { ...i, tentativas: i.tentativas + 1, ultimo_erro: erro }
      : i,
  );
  writeLsQueue(queue);
}

export async function saveReferenceSnapshot(snapshot: SnapshotDadosErp): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOT, 'readwrite');
        tx.objectStore(STORE_SNAPSHOT).put(snapshot, SNAPSHOT_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      // Fallback
    }
  }

  if (hasLocalStorage()) {
    try {
      localStorage.setItem(LS_SNAPSHOT_KEY, JSON.stringify(snapshot));
      return;
    } catch {
      // Fallback em memória
    }
  }
  memorySnapshot = snapshot;
}

export async function loadReferenceSnapshot(): Promise<SnapshotDadosErp | null> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      const result = await new Promise<SnapshotDadosErp | null>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOT, 'readonly');
        const req = tx.objectStore(STORE_SNAPSHOT).get(SNAPSHOT_KEY);
        req.onsuccess = () => resolve((req.result as SnapshotDadosErp) ?? null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (result) return result;
    } catch {
      // Fallback
    }
  }

  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem(LS_SNAPSHOT_KEY);
      if (raw) return JSON.parse(raw) as SnapshotDadosErp;
    } catch {
      return null;
    }
  }
  return memorySnapshot;
}
