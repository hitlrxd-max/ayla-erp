import type {Database} from 'sql.js';
import {
  ADMIN_SCHEMA_SQL,
  INITIAL_SCHEMA_SQL,
  INTEGRITY_SCHEMA_SQL,
  SCHOOL_SETTINGS_SCHEMA_SQL,
  WHATSAPP_SCHEMA_SQL,
} from './schema';

function addColumnIfMissing(
  db: Database,
  table: string,
  column: string,
  definition: string
): void {
  const res = db.exec(`PRAGMA table_info("${table}")`);
  const cols = (res[0]?.values ?? []).map((row) => String(row[1]));
  if (!cols.includes(column)) {
    db.run(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
  }
}

export function runMigrations(db: Database): void {
  db.run('PRAGMA foreign_keys = ON;');
  db.run(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );`
  );

  const res = db.exec('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations');
  const currentVersion = Number(res[0]?.values?.[0]?.[0] ?? 0);

  if (currentVersion < 1) {
    db.run(INITIAL_SCHEMA_SQL);
    db.run('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)', [1]);
  }

  if (currentVersion < 2) {
    db.run(WHATSAPP_SCHEMA_SQL);
    db.run('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)', [2]);
  }

  if (currentVersion < 3) {
    db.run(ADMIN_SCHEMA_SQL);
    addColumnIfMissing(db, 'staff', 'uuid', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'staff', 'national_id', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'staff', 'annual_leave_balance', 'INTEGER NOT NULL DEFAULT 30');
    addColumnIfMissing(db, 'staff', 'address', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'staff', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
    addColumnIfMissing(db, 'staff', 'updated_at', "TEXT NOT NULL DEFAULT ''");

    addColumnIfMissing(db, 'audit_logs', 'actor_role', "TEXT NOT NULL DEFAULT 'مدير النظام'");
    addColumnIfMissing(db, 'audit_logs', 'section_label', "TEXT NOT NULL DEFAULT ''");

    addColumnIfMissing(db, 'sync_queue', 'table_name', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'sync_queue', 'record_id', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'sync_queue', 'payload', "TEXT NOT NULL DEFAULT '{}'");

    db.run('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)', [3]);
  }

  if (currentVersion < 4) {
    addColumnIfMissing(db, 'students', 'documents_json', "TEXT NOT NULL DEFAULT '[]'");
    addColumnIfMissing(db, 'installment_payments', 'receipt_no', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'installment_payments', 'uuid', "TEXT NOT NULL DEFAULT ''");
    addColumnIfMissing(db, 'installment_payments', 'updated_at', "TEXT NOT NULL DEFAULT ''");
    db.run('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)', [4]);
  }

  if (currentVersion < 5) {
    db.run(SCHOOL_SETTINGS_SCHEMA_SQL);
    db.run('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)', [5]);
  }

  if (currentVersion < 6) {
    db.run(INTEGRITY_SCHEMA_SQL);
    addColumnIfMissing(db, 'expenses', 'payment_method', "TEXT NOT NULL DEFAULT 'نقدي'");
    addColumnIfMissing(db, 'payroll_payments', 'payment_method', "TEXT NOT NULL DEFAULT 'نقدي'");
    addColumnIfMissing(db, 'service_subscriptions', 'status', "TEXT NOT NULL DEFAULT 'نشط'");

    // Backfill enrollment history for existing students
    db.run(
      `INSERT OR IGNORE INTO student_enrollments
         (student_id, academic_year_id, grade_id, section_id, total_fees, status)
       SELECT id, academic_year_id, grade_id, section_id, total_fees, status
       FROM students
       WHERE academic_year_id IS NOT NULL AND grade_id IS NOT NULL AND section_id IS NOT NULL`
    );

    // Seed permanent counters from existing max IDs/numbers so deleted records never cause collisions
    const seedCounter = (key: string, nextVal: number) => {
      db.run(
        `INSERT INTO id_counters (counter_key, next_val) VALUES (?, ?)
         ON CONFLICT(counter_key) DO UPDATE SET next_val = MAX(next_val, excluded.next_val)`,
        [key, Math.max(1, Math.floor(nextVal))]
      );
    };

    const maxSt = Number(
      db.exec('SELECT COALESCE(MAX(id), 0) FROM students')[0]?.values?.[0]?.[0] ?? 0
    );
    seedCounter('student_code', maxSt + 1);

    const maxTc = Number(
      db.exec('SELECT COALESCE(MAX(id), 0) FROM teachers')[0]?.values?.[0]?.[0] ?? 0
    );
    seedCounter('teacher_code', 100 + maxTc + 1);

    const maxEmp = Number(
      db.exec('SELECT COALESCE(MAX(id), 0) FROM staff')[0]?.values?.[0]?.[0] ?? 0
    );
    seedCounter('staff_code', maxEmp + 1);

    const maxPay = Number(
      db.exec('SELECT COALESCE(MAX(id), 0) FROM installment_payments')[0]?.values?.[0]?.[0] ?? 0
    );
    const currentYear = new Date().getFullYear();
    seedCounter(`receipt_${currentYear}`, maxPay + 1);

    db.run('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)', [6]);
  }
}
