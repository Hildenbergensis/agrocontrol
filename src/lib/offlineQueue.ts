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

const LS_QUEUE_KEY = 'agrocontrol_pending_apontamentos_v1';
const LS_SNAPSHOT_PREFIX = 'agrocontrol_reference_snapshot_v2:';
const LEGACY_LS_SNAPSHOT_KEY = 'agrocontrol_reference_snapshot_v1';

// Fallback em memória caso IndexedDB e localStorage estejam indisponíveis (ex.: testes Node)
const memoryQueue = new Map<string, PendingOfflineApontamento>();
const memorySnapshots = new Map<string, SnapshotDadosErp>();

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

function snapshotStorageKey(orgId: string): string {
  return `snapshot:${orgId}`;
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
  organizacaoId: string,
): Promise<PendingOfflineApontamento> {
  const client_uuid = payload.client_uuid || generateUuid();
  const entry: PendingOfflineApontamento = {
    client_uuid,
    organizacao_id: organizacaoId,
    created_at: new Date().toISOString(),
    payload: { ...payload, client_uuid, origem_offline: true },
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

export async function listPendingApontamentos(
  organizacaoId?: string | null,
): Promise<PendingOfflineApontamento[]> {
  let items: PendingOfflineApontamento[] = [];

  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      items = await new Promise<PendingOfflineApontamento[]>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve((req.result as PendingOfflineApontamento[]) ?? []);
        req.onerror = () => reject(req.error);
      });
      db.close();
    } catch {
      items = readLsQueue();
    }
  } else {
    items = readLsQueue();
  }

  const filtered = organizacaoId
    ? items.filter((item) => item.organizacao_id === organizacaoId)
    : items;

  return filtered.sort((a, b) => a.created_at.localeCompare(b.created_at));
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

export async function saveReferenceSnapshot(
  organizacaoId: string,
  snapshot: SnapshotDadosErp,
): Promise<void> {
  if (!organizacaoId) return;
  const key = snapshotStorageKey(organizacaoId);

  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOT, 'readwrite');
        tx.objectStore(STORE_SNAPSHOT).put(snapshot, key);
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
      localStorage.setItem(`${LS_SNAPSHOT_PREFIX}${organizacaoId}`, JSON.stringify(snapshot));
      return;
    } catch {
      // Fallback em memória
    }
  }
  memorySnapshots.set(key, snapshot);
}

export async function loadReferenceSnapshot(
  organizacaoId: string,
): Promise<SnapshotDadosErp | null> {
  if (!organizacaoId) return null;
  const key = snapshotStorageKey(organizacaoId);

  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      const result = await new Promise<SnapshotDadosErp | null>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOT, 'readonly');
        const req = tx.objectStore(STORE_SNAPSHOT).get(key);
        req.onsuccess = () => resolve((req.result as SnapshotDadosErp) ?? null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (result && (!result.organizacao || result.organizacao.id === organizacaoId)) {
        return result;
      }
    } catch {
      // Fallback
    }
  }

  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem(`${LS_SNAPSHOT_PREFIX}${organizacaoId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as SnapshotDadosErp;
        if (!parsed.organizacao || parsed.organizacao.id === organizacaoId) {
          return parsed;
        }
      }
    } catch {
      return null;
    }
  }
  return memorySnapshots.get(key) ?? null;
}

/**
 * Remove snapshots cacheados localmente (usado no logout para evitar vazamento cross-tenant
 * em dispositivos compartilhados).
 */
export async function clearReferenceSnapshot(organizacaoId?: string | null): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOT, 'readwrite');
        const store = tx.objectStore(STORE_SNAPSHOT);
        if (organizacaoId) {
          store.delete(snapshotStorageKey(organizacaoId));
        } else {
          store.clear();
        }
        store.delete('current'); // limpa eventual chave legada
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // continua limpando localStorage/memória
    }
  }

  if (hasLocalStorage()) {
    try {
      localStorage.removeItem(LEGACY_LS_SNAPSHOT_KEY);
      if (organizacaoId) {
        localStorage.removeItem(`${LS_SNAPSHOT_PREFIX}${organizacaoId}`);
      } else {
        const toDelete: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(LS_SNAPSHOT_PREFIX)) toDelete.push(k);
        }
        toDelete.forEach((k) => localStorage.removeItem(k));
      }
    } catch {
      // ignora
    }
  }

  if (organizacaoId) {
    memorySnapshots.delete(snapshotStorageKey(organizacaoId));
  } else {
    memorySnapshots.clear();
  }
}
