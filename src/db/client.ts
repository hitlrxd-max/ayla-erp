import initSqlJs, {type Database, type SqlValue} from 'sql.js';
import {runMigrations} from './migrations';

const IDB_NAME = 'ayla_erp_sqlite_db';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'primary_sqlite_binary';
const IDB_BACKUP_KEY = 'pre_restore_sqlite_binary';
const IDB_BACKUP_META_KEY = 'pre_restore_meta';
const TAB_REV_STORAGE_KEY = 'ayla_erp_db_rev';
const CHANNEL_NAME = 'ayla_erp_db_channel';

const REQUIRED_CORE_TABLES = [
  'schema_migrations',
  'academic_years',
  'grades',
  'sections',
  'students',
  'installments',
  'installment_payments',
];

let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;
let saveTimeout: ReturnType<typeof setTimeout> | null = null;
let hasPendingSave = false;
let transactionDepth = 0;
let transactionDirty = false;
let localRevision = '';
let isStaleTab = false;
let persistenceListenersAttached = false;

type ErrorListener = (message: string) => void;
const errorListeners = new Set<ErrorListener>();
const staleListeners = new Set<(message: string) => void>();

export function onPersistenceError(listener: ErrorListener): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

export function onTabConflict(listener: (message: string) => void): () => void {
  staleListeners.add(listener);
  return () => staleListeners.delete(listener);
}

function emitPersistenceError(msg: string): void {
  errorListeners.forEach((fn) => {
    try {
      fn(msg);
    } catch {
      // ignore listener errors
    }
  });
}

function emitTabConflict(msg: string): void {
  staleListeners.forEach((fn) => {
    try {
      fn(msg);
    } catch {
      // ignore listener errors
    }
  });
}

function makeRevision(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

let broadcastChannel: BroadcastChannel | null = null;

function initCrossTabProtection(): void {
  if (persistenceListenersAttached || typeof window === 'undefined') return;
  persistenceListenersAttached = true;

  try {
    localRevision = localStorage.getItem(TAB_REV_STORAGE_KEY) || '';
  } catch {
    localRevision = '';
  }

  const handleExternalRevision = (incomingRev: string) => {
    if (!incomingRev || !localRevision || incomingRev === localRevision) return;
    isStaleTab = true;
    emitTabConflict(
      'تم تعديل قاعدة البيانات من تبويب آخر. تم إيقاف الكتابة من هذا التبويب لمنع فقدان البيانات — يرجى تحديث الصفحة.'
    );
  };

  window.addEventListener('storage', (e) => {
    if (e.key === TAB_REV_STORAGE_KEY && typeof e.newValue === 'string') {
      handleExternalRevision(e.newValue);
    }
  });

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
      broadcastChannel.onmessage = (ev) => {
        if (ev?.data?.type === 'db_updated' && typeof ev.data.rev === 'string') {
          handleExternalRevision(ev.data.rev);
        }
      };
    } catch {
      broadcastChannel = null;
    }
  }

  const flushIfNeeded = () => {
    if (dbInstance && hasPendingSave && transactionDepth === 0 && !isStaleTab) {
      try {
        if (saveTimeout) {
          clearTimeout(saveTimeout);
          saveTimeout = null;
        }
        hasPendingSave = false;
        const data = dbInstance.export();
        void writeBinaryToIDB(data, IDB_KEY, true);
      } catch (err) {
        emitPersistenceError(
          err instanceof Error
            ? `تعذر حفظ التغييرات عند إغلاق الصفحة: ${err.message}`
            : 'تعذر حفظ التغييرات عند إغلاق الصفحة.'
        );
      }
    }
  };

  window.addEventListener('pagehide', flushIfNeeded);
  window.addEventListener('beforeunload', flushIfNeeded);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushIfNeeded();
  });
}

function assertTabNotStale(): void {
  if (isStaleTab) {
    throw new Error(
      'تم تحديث البيانات في تبويب آخر مفتوح. يرجى تحديث الصفحة قبل إجراء أي تعديل لمنع فقدان البيانات.'
    );
  }
  try {
    const storedRev = localStorage.getItem(TAB_REV_STORAGE_KEY) || '';
    if (localRevision && storedRev && storedRev !== localRevision) {
      isStaleTab = true;
      emitTabConflict(
        'تم تعديل قاعدة البيانات من تبويب آخر. تم إيقاف الكتابة من هذا التبويب — يرجى تحديث الصفحة.'
      );
      throw new Error(
        'تم تحديث البيانات في تبويب آخر مفتوح. يرجى تحديث الصفحة قبل إجراء أي تعديل لمنع فقدان البيانات.'
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('تبويب آخر')) throw err;
  }
}

function publishRevision(): void {
  const rev = makeRevision();
  localRevision = rev;
  try {
    localStorage.setItem(TAB_REV_STORAGE_KEY, rev);
  } catch {
    // ignore quota errors on revision key
  }
  try {
    broadcastChannel?.postMessage({type: 'db_updated', rev});
  } catch {
    // ignore closed channel
  }
}

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('تعذر فتح تخزين IndexedDB.'));
  });
}

async function readKeyFromIDB<T = unknown>(key: string): Promise<T | undefined> {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error || new Error('تعذر قراءة البيانات من IndexedDB.'));
  });
}

async function writeBinaryToIDB(
  data: Uint8Array,
  key = IDB_KEY,
  bumpRevision = false
): Promise<void> {
  if (key === IDB_KEY) {
    assertTabNotStale();
  }
  const idb = await openIDB();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(data, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('تعذر حفظ قاعدة البيانات في IndexedDB.'));
    tx.onerror = () => reject(tx.error || new Error('فشلت عملية الكتابة في IndexedDB.'));
    tx.onabort = () => reject(tx.error || new Error('تم إلغاء عملية الحفظ في IndexedDB.'));
  });
  if (bumpRevision && key === IDB_KEY) {
    publishRevision();
  }
}

async function writeMetaToIDB(key: string, value: unknown): Promise<void> {
  const idb = await openIDB();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('تعذر حفظ البيانات الوصفية.'));
  });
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

  initCrossTabProtection();

  initPromise = (async () => {
    const SQL = await loadSqlJs();

    // CRITICAL: Distinguish "no snapshot exists yet" from "read failed / corrupt snapshot"
    let saved: Uint8Array | undefined;
    try {
      saved = await readKeyFromIDB<Uint8Array>(IDB_KEY);
    } catch (readErr) {
      initPromise = null;
      const msg =
        readErr instanceof Error
          ? `تعذر قراءة قاعدة البيانات المحفوظة محلياً (${readErr.message}). تم إيقاف التشغيل لحماية بياناتك من الاستبدال بقاعدة فارغة.`
          : 'تعذر قراءة قاعدة البيانات المحفوظة محلياً. تم إيقاف التشغيل لحماية بياناتك.';
      throw new Error(msg);
    }

    let db: Database;
    if (saved !== undefined && saved !== null) {
      if (!(saved instanceof Uint8Array) || saved.byteLength === 0) {
        initPromise = null;
        throw new Error(
          'تم العثور على سجل قاعدة بيانات محلي غير مكتمل أو تالف. لم يتم إنشاء قاعدة فارغة فوق بياناتك.'
        );
      }
      try {
        db = new SQL.Database(saved);
        // Quick integrity check
        db.exec('SELECT 1 FROM sqlite_master LIMIT 1');
      } catch (parseErr) {
        initPromise = null;
        const msg =
          parseErr instanceof Error
            ? `تعذر فتح ملف قاعدة البيانات المحلي (${parseErr.message}). لم يتم استبدال بياناتك.`
            : 'تعذر فتح ملف قاعدة البيانات المحلي. لم يتم استبدال بياناتك.';
        throw new Error(msg);
      }
      runMigrations(db);
      try {
        localRevision = localStorage.getItem(TAB_REV_STORAGE_KEY) || localRevision;
      } catch {
        // ignore
      }
    } else {
      db = new SQL.Database();
      runMigrations(db);
      await writeBinaryToIDB(db.export(), IDB_KEY, true);
    }

    dbInstance = db;
    return db;
  })();

  return initPromise;
}

export function persistDB(): void {
  if (!dbInstance) return;
  if (transactionDepth > 0) {
    transactionDirty = true;
    return;
  }
  if (isStaleTab) {
    emitTabConflict(
      'تم تعديل قاعدة البيانات من تبويب آخر. يرجى تحديث الصفحة قبل حفظ تعديلات جديدة.'
    );
    return;
  }
  hasPendingSave = true;
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveTimeout = null;
    if (!dbInstance || transactionDepth > 0) return;
    if (isStaleTab) {
      emitTabConflict(
        'تم تعديل قاعدة البيانات من تبويب آخر. يرجى تحديث الصفحة قبل حفظ تعديلات جديدة.'
      );
      return;
    }
    try {
      const data = dbInstance.export();
      hasPendingSave = false;
      void writeBinaryToIDB(data, IDB_KEY, true).catch((err) => {
        hasPendingSave = true;
        emitPersistenceError(
          err instanceof Error
            ? `فشل حفظ قاعدة البيانات: ${err.message}`
            : 'فشل حفظ قاعدة البيانات محلياً.'
        );
      });
    } catch (err) {
      emitPersistenceError(
        err instanceof Error
          ? `فشل تصدير قاعدة البيانات للحفظ: ${err.message}`
          : 'فشل تصدير قاعدة البيانات للحفظ.'
      );
    }
  }, 60);
}

export async function persistDBImmediate(): Promise<void> {
  if (!dbInstance) return;
  if (transactionDepth > 0) {
    transactionDirty = true;
    return;
  }
  if (saveTimeout) {
    clearTimeout(saveTimeout);
    saveTimeout = null;
  }
  assertTabNotStale();
  const data = dbInstance.export();
  hasPendingSave = false;
  try {
    await writeBinaryToIDB(data, IDB_KEY, true);
  } catch (err) {
    hasPendingSave = true;
    const msg =
      err instanceof Error
        ? `فشل حفظ قاعدة البيانات: ${err.message}`
        : 'فشل حفظ قاعدة البيانات محلياً.';
    emitPersistenceError(msg);
    throw new Error(msg);
  }
}

/**
 * Runs multiple SQL writes inside an atomic SQLite transaction (BEGIN / COMMIT / ROLLBACK).
 * Defers `persistDB()` / `db.export()` until the outermost COMMIT completes!
 */
export async function withTransaction<T>(fn: (db: Database) => T | Promise<T>): Promise<T> {
  const db = await getDB();
  assertTabNotStale();

  const isOuter = transactionDepth === 0;
  if (isOuter) {
    db.run('BEGIN TRANSACTION;');
    transactionDirty = false;
  }
  transactionDepth++;

  try {
    const result = await fn(db);
    transactionDepth--;
    if (isOuter) {
      db.run('COMMIT;');
      if (transactionDirty) {
        transactionDirty = false;
        await persistDBImmediate();
      }
    }
    return result;
  } catch (err) {
    transactionDepth = Math.max(0, transactionDepth - 1);
    if (isOuter) {
      transactionDirty = false;
      try {
        db.run('ROLLBACK;');
      } catch {
        // ignore rollback error if SQLite already auto-rolled back
      }
    }
    throw err;
  }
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
  assertTabNotStale();
  db.run(sql, params);
  if (transactionDepth > 0) {
    transactionDirty = true;
  } else {
    persistDB();
  }
}

/** Persistent non-repeating sequential counter stored inside SQLite `id_counters` */
export function nextCounterValue(db: Database, counterKey: string, initialFallback = 1): number {
  const row = queryOne<{next_val: number}>(
    db,
    'SELECT next_val FROM id_counters WHERE counter_key = ?',
    [counterKey]
  );
  const current = row ? Number(row.next_val) : Math.max(1, initialFallback);
  execute(
    db,
    `INSERT INTO id_counters (counter_key, next_val) VALUES (?, ?)
     ON CONFLICT(counter_key) DO UPDATE SET next_val = excluded.next_val`,
    [counterKey, current + 1]
  );
  return current;
}

export function exportSQLiteBinary(): Uint8Array {
  if (!dbInstance) throw new Error('قاعدة البيانات غير جاهزة بعد');
  return dbInstance.export();
}

export async function getPreRestoreBackupMeta(): Promise<{savedAt: string} | null> {
  try {
    const meta = await readKeyFromIDB<{savedAt: string}>(IDB_BACKUP_META_KEY);
    return meta?.savedAt ? meta : null;
  } catch {
    return null;
  }
}

export async function importSQLiteBinary(bytes: Uint8Array): Promise<void> {
  assertTabNotStale();
  if (!bytes || bytes.byteLength < 100) {
    throw new Error('الملف المختار فارغ أو صغير جداً وليس قاعدة بيانات SQLite صالحة.');
  }

  const SQL = await loadSqlJs();
  let candidateDb: Database;
  try {
    candidateDb = new SQL.Database(bytes);
  } catch {
    throw new Error('الملف المختار غير صالح كقاعدة بيانات SQLite.');
  }

  // Validate required Ayla ERP core tables BEFORE replacing live data
  try {
    const tablesRes = candidateDb.exec(
      "SELECT name FROM sqlite_master WHERE type='table'"
    );
    const tableNames = new Set(
      (tablesRes[0]?.values ?? []).map((r) => String(r[0]))
    );
    const missing = REQUIRED_CORE_TABLES.filter((t) => !tableNames.has(t));
    if (missing.length > 0) {
      candidateDb.close();
      throw new Error(
        `هذه القاعدة لا تخص نظام آيلا (تنقصها الجداول الأساسية: ${missing.join('، ')}). تم إلغاء الاستعادة وحماية بياناتك الحالية.`
      );
    }
    runMigrations(candidateDb);
  } catch (err) {
    try {
      candidateDb.close();
    } catch {
      // already closed
    }
    throw err;
  }

  // Take automatic safety backup of the current DB before replacing it
  if (dbInstance) {
    try {
      const safetyBytes = dbInstance.export();
      await writeBinaryToIDB(safetyBytes, IDB_BACKUP_KEY, false);
      await writeMetaToIDB(IDB_BACKUP_META_KEY, {savedAt: new Date().toISOString()});
    } catch (backupErr) {
      candidateDb.close();
      throw new Error(
        backupErr instanceof Error
          ? `تعذر أخذ نسخة أمان تلقائية قبل الاستعادة: ${backupErr.message}`
          : 'تعذر أخذ نسخة أمان تلقائية قبل الاستعادة.'
      );
    }
  }

  const exportedMigrated = candidateDb.export();
  await writeBinaryToIDB(exportedMigrated, IDB_KEY, true);

  if (dbInstance) dbInstance.close();
  dbInstance = candidateDb;
  initPromise = Promise.resolve(candidateDb);
  hasPendingSave = false;
  if (saveTimeout) {
    clearTimeout(saveTimeout);
    saveTimeout = null;
  }
}

export async function restorePreRestoreBackup(): Promise<void> {
  assertTabNotStale();
  const backup = await readKeyFromIDB<Uint8Array>(IDB_BACKUP_KEY);
  if (!backup || backup.byteLength === 0) {
    throw new Error('لا توجد نسخة أمان تلقائية محفوظة قبل آخر عملية استعادة.');
  }
  const SQL = await loadSqlJs();
  const restored = new SQL.Database(backup);
  runMigrations(restored);
  await writeBinaryToIDB(restored.export(), IDB_KEY, true);
  if (dbInstance) dbInstance.close();
  dbInstance = restored;
  initPromise = Promise.resolve(restored);
  hasPendingSave = false;
}

export async function clearAllData(): Promise<void> {
  assertTabNotStale();
  const SQL = await loadSqlJs();
  const fresh = new SQL.Database();
  runMigrations(fresh);
  if (dbInstance) {
    try {
      await writeBinaryToIDB(dbInstance.export(), IDB_BACKUP_KEY, false);
      await writeMetaToIDB(IDB_BACKUP_META_KEY, {savedAt: new Date().toISOString()});
    } catch {
      // allow clear if user explicitly confirmed
    }
    dbInstance.close();
  }
  dbInstance = fresh;
  initPromise = Promise.resolve(fresh);
  hasPendingSave = false;
  await writeBinaryToIDB(fresh.export(), IDB_KEY, true);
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
