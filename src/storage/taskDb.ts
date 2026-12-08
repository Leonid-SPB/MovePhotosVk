import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { APP_CONFIG } from '../config/constants';
import type { TaskCheckpoint, UndoRecord } from '../domain/types';

interface MovePhotosDbSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: TaskCheckpoint;
    indexes: {
      by_updatedAt: number;
    };
  };
  undoHistory: {
    key: string;
    value: UndoRecord;
    indexes: {
      by_createdAt: number;
    };
  };
}

export interface TaskDb {
  saveCheckpoint(checkpoint: TaskCheckpoint): Promise<void>;
  getCheckpoint(id: string): Promise<TaskCheckpoint | null>;
  listCheckpoints(ownerId?: number): Promise<TaskCheckpoint[]>;
  deleteCheckpoint(id: string): Promise<void>;
  clearCheckpoints(): Promise<void>;

  pushUndoRecord(record: UndoRecord): Promise<UndoRecord[]>;
  listUndoRecords(ownerId?: number): Promise<UndoRecord[]>;
  deleteUndoRecord(id: string): Promise<void>;
  clearUndoRecords(ownerId?: number): Promise<void>;
}

export function createMemoryTaskDb(
  maxUndoEntries: number = APP_CONFIG.UNDO_HISTORY_LIMIT,
): TaskDb {
  const checkpoints = new Map<string, TaskCheckpoint>();
  const undoRecords = new Map<string, UndoRecord>();

  function getSortedUndo(ownerId?: number): UndoRecord[] {
    return Array.from(undoRecords.values())
      .filter((r) => ownerId === undefined || r.ownerId === ownerId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  return {
    async saveCheckpoint(checkpoint: TaskCheckpoint): Promise<void> {
      checkpoints.set(checkpoint.id, structuredClone(checkpoint));
    },

    async getCheckpoint(id: string): Promise<TaskCheckpoint | null> {
      const found = checkpoints.get(id);
      return found ? structuredClone(found) : null;
    },

    async listCheckpoints(ownerId?: number): Promise<TaskCheckpoint[]> {
      return Array.from(checkpoints.values())
        .filter((c) => ownerId === undefined || c.ownerId === ownerId)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((c) => structuredClone(c));
    },

    async deleteCheckpoint(id: string): Promise<void> {
      checkpoints.delete(id);
    },

    async clearCheckpoints(): Promise<void> {
      checkpoints.clear();
    },

    async pushUndoRecord(record: UndoRecord): Promise<UndoRecord[]> {
      undoRecords.set(record.id, structuredClone(record));
      const all = getSortedUndo();
      if (all.length > maxUndoEntries) {
        for (const stale of all.slice(maxUndoEntries)) {
          undoRecords.delete(stale.id);
        }
      }
      return getSortedUndo().map((r) => structuredClone(r));
    },

    async listUndoRecords(ownerId?: number): Promise<UndoRecord[]> {
      return getSortedUndo(ownerId).map((r) => structuredClone(r));
    },

    async deleteUndoRecord(id: string): Promise<void> {
      undoRecords.delete(id);
    },

    async clearUndoRecords(ownerId?: number): Promise<void> {
      if (ownerId === undefined) {
        undoRecords.clear();
        return;
      }
      for (const [id, rec] of undoRecords.entries()) {
        if (rec.ownerId === ownerId) {
          undoRecords.delete(id);
        }
      }
    },
  };
}

export function createIndexedDbTaskDb(
  dbName: string = APP_CONFIG.IDB_NAME,
  maxUndoEntries: number = APP_CONFIG.UNDO_HISTORY_LIMIT,
): TaskDb {
  let dbPromise: Promise<IDBPDatabase<MovePhotosDbSchema>> | null = null;

  function getDb(): Promise<IDBPDatabase<MovePhotosDbSchema>> {
    if (!dbPromise) {
      dbPromise = openDB<MovePhotosDbSchema>(dbName, APP_CONFIG.IDB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('checkpoints')) {
            const cpStore = db.createObjectStore('checkpoints', { keyPath: 'id' });
            cpStore.createIndex('by_updatedAt', 'updatedAt');
          }
          if (!db.objectStoreNames.contains('undoHistory')) {
            const undoStore = db.createObjectStore('undoHistory', { keyPath: 'id' });
            undoStore.createIndex('by_createdAt', 'createdAt');
          }
        },
      });
    }
    return dbPromise;
  }

  return {
    async saveCheckpoint(checkpoint: TaskCheckpoint): Promise<void> {
      const db = await getDb();
      await db.put('checkpoints', checkpoint);
    },

    async getCheckpoint(id: string): Promise<TaskCheckpoint | null> {
      const db = await getDb();
      return (await db.get('checkpoints', id)) ?? null;
    },

    async listCheckpoints(ownerId?: number): Promise<TaskCheckpoint[]> {
      const db = await getDb();
      const all = await db.getAll('checkpoints');
      return all
        .filter((c) => ownerId === undefined || c.ownerId === ownerId)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async deleteCheckpoint(id: string): Promise<void> {
      const db = await getDb();
      await db.delete('checkpoints', id);
    },

    async clearCheckpoints(): Promise<void> {
      const db = await getDb();
      await db.clear('checkpoints');
    },

    async pushUndoRecord(record: UndoRecord): Promise<UndoRecord[]> {
      const db = await getDb();
      const tx = db.transaction('undoHistory', 'readwrite');
      await tx.store.put(record);
      const all = (await tx.store.getAll()).sort((a, b) => b.createdAt - a.createdAt);
      if (all.length > maxUndoEntries) {
        for (const stale of all.slice(maxUndoEntries)) {
          await tx.store.delete(stale.id);
        }
      }
      await tx.done;
      return all.slice(0, maxUndoEntries);
    },

    async listUndoRecords(ownerId?: number): Promise<UndoRecord[]> {
      const db = await getDb();
      const all = await db.getAll('undoHistory');
      return all
        .filter((r) => ownerId === undefined || r.ownerId === ownerId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    async deleteUndoRecord(id: string): Promise<void> {
      const db = await getDb();
      await db.delete('undoHistory', id);
    },

    async clearUndoRecords(ownerId?: number): Promise<void> {
      const db = await getDb();
      if (ownerId === undefined) {
        await db.clear('undoHistory');
        return;
      }
      const tx = db.transaction('undoHistory', 'readwrite');
      const all = await tx.store.getAll();
      for (const rec of all) {
        if (rec.ownerId === ownerId) {
          await tx.store.delete(rec.id);
        }
      }
      await tx.done;
    },
  };
}

export function createTaskDb(maxUndoEntries: number = APP_CONFIG.UNDO_HISTORY_LIMIT): TaskDb {
  if (typeof indexedDB === 'undefined') {
    return createMemoryTaskDb(maxUndoEntries);
  }
  const idb = createIndexedDbTaskDb(APP_CONFIG.IDB_NAME, maxUndoEntries);
  const fallback = createMemoryTaskDb(maxUndoEntries);
  let useFallback = false;

  async function withFallback<T>(op: (db: TaskDb) => Promise<T>): Promise<T> {
    if (useFallback) return op(fallback);
    try {
      return await op(idb);
    } catch {
      useFallback = true;
      return op(fallback);
    }
  }

  return {
    saveCheckpoint: (cp) => withFallback((db) => db.saveCheckpoint(cp)),
    getCheckpoint: (id) => withFallback((db) => db.getCheckpoint(id)),
    listCheckpoints: (oid) => withFallback((db) => db.listCheckpoints(oid)),
    deleteCheckpoint: (id) => withFallback((db) => db.deleteCheckpoint(id)),
    clearCheckpoints: () => withFallback((db) => db.clearCheckpoints()),
    pushUndoRecord: (rec) => withFallback((db) => db.pushUndoRecord(rec)),
    listUndoRecords: (oid) => withFallback((db) => db.listUndoRecords(oid)),
    deleteUndoRecord: (id) => withFallback((db) => db.deleteUndoRecord(id)),
    clearUndoRecords: (oid) => withFallback((db) => db.clearUndoRecords(oid)),
  };
}
