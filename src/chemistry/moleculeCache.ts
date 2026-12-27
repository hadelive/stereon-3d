import { ParsedMolecule, QueryMode } from './parsers';

const DB_NAME = 'stereon-molecule-cache';
const STORE_NAME = 'molecules';
const DB_VERSION = 1;
const MAX_ENTRIES = 48;
const TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

interface CachedRecord {
  key: string;
  molecule: ParsedMolecule;
  savedAt: number;
}

/**
 * Preserves SMILES capitalization and query mode in the cache key so case-sensitive SMILES
 * (e.g. "c1ccccc1" aromatic vs "C1CCCCC1" aliphatic, or "Co" vs "CO") never collide.
 */
export function buildCacheKey(rawQuery: string, mode: QueryMode): string {
  const trimmed = rawQuery.trim();
  if (mode === 'smiles') return `smiles:${trimmed}`;
  if (mode === 'cid') return `cid:${trimmed}`;
  return `${mode}:${trimmed}`;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedMolecule(key: string): Promise<ParsedMolecule | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as CachedRecord | undefined;
        if (!rec || Date.now() - rec.savedAt > TTL_MS) {
          resolve(null);
          return;
        }
        resolve(rec.molecule);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putCachedMolecule(key: string, molecule: ParsedMolecule): Promise<void> {
  if (molecule.source !== 'pubchem') return;
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ key, molecule, savedAt: Date.now() } satisfies CachedRecord);

      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const records = (allReq.result as CachedRecord[]) ?? [];
        if (records.length > MAX_ENTRIES) {
          records.sort((a, b) => a.savedAt - b.savedAt);
          const toDelete = records.slice(0, records.length - MAX_ENTRIES);
          for (const rec of toDelete) {
            store.delete(rec.key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
