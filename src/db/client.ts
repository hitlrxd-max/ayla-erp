import initSqlJs, {type Database, type SqlValue} from 'sql.js';
import {runMigrations} from './migrations';

const IDB_NAME = 'ayla_erp_sqlite_db';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'primary_sqlite_binary';

let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;
let saveTimeout: ReturnType<typeof setTimeout> | null = null;

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readBinaryFromIDB(): Promise<Uint8Array | null> {
  try {
    const idb = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as Uint8Array) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeBinaryToIDB(data: Uint8Array): Promise<void> {
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(data, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Could not persist SQLite snapshot to IndexedDB', err);
  }
}

async function loadSqlJs() {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return initSqlJs({
    locateFile: (file: string) => {
      if (file.endsWith('.wasm')) return `${normalizedBase}sql-wasm-browser.wasm`;
      return `${normalizedBase}${file}`;
    },
  });
}

export async function getDB(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const SQL = await loadSqlJs();

    const saved = await readBinaryFromIDB();
    const db = saved && saved.byteLength > 0 ? new SQL.Database(saved) : new SQL.Database();
    runMigrations(db);
    if (!saved || saved.byteLength === 0) {
      await writeBinaryToIDB(db.export());
    }
    dbInstance = db;
    return db;
  })();

  return initPromise;
}

export function persistDB(): void {
  if (!dbInstance) return;
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    if (!dbInstance) return;
    const data = dbInstance.export();
    void writeBinaryToIDB(data);
  }, 80);
}

export async function persistDBImmediate(): Promise<void> {
  if (!dbInstance) return;
  if (saveTimeout) clearTimeout(saveTimeout);
  await writeBinaryToIDB(dbInstance.export());
}

export function queryAll<T = Record<string, SqlValue>>(
  db: Database,
  sql: string,
  params: SqlValue[] = []
): T[] {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as unknown as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne<T = Record<string, SqlValue>>(
  db: Database,
  sql: string,
  params: SqlValue[] = []
): T | null {
  const rows = queryAll<T>(db, sql, params);
  return rows[0] ?? null;
}

export function execute(db: Database, sql: string, params: SqlValue[] = []): void {
  db.run(sql, params);
  persistDB();
}

export function exportSQLiteBinary(): Uint8Array {
  if (!dbInstance) throw new Error('قاعدة البيانات غير جاهزة بعد');
  return dbInstance.export();
}

export async function importSQLiteBinary(bytes: Uint8Array): Promise<void> {
  const SQL = await loadSqlJs();
  const newDb = new SQL.Database(bytes);
  runMigrations(newDb);
  if (dbInstance) dbInstance.close();
  dbInstance = newDb;
  initPromise = Promise.resolve(newDb);
  await writeBinaryToIDB(bytes);
}

export async function clearAllData(): Promise<void> {
  const SQL = await loadSqlJs();
  const fresh = new SQL.Database();
  runMigrations(fresh);
  if (dbInstance) dbInstance.close();
  dbInstance = fresh;
  initPromise = Promise.resolve(fresh);
  await writeBinaryToIDB(fresh.export());
}

export function exportJSONSnapshot(): string {
  if (!dbInstance) throw new Error('قاعدة البيانات غير جاهزة بعد');
  const tables = queryAll<{name: string}>(
    dbInstance,
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
  );
  const snapshot: Record<string, Record<string, SqlValue>[]> = {};
  for (const t of tables) {
    snapshot[t.name] = queryAll(dbInstance, `SELECT * FROM "${t.name}"`);
  }
  return JSON.stringify(
    {
      app: 'آيلا | Ayla ERP',
      exported_at: new Date().toISOString(),
      tables: snapshot,
    },
    null,
    2
  );
}
