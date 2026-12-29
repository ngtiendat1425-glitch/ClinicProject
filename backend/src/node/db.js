import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';

const migrations = [
  { version: 1, tables: ['patient_accounts', 'access_tokens', 'doctor_locks', 'appointments', 'insurance_cards', 'certificates'] },
  { version: 2, tables: ['record_files', 'record_file_links'] },
  { version: 3, tables: ['dental_doctors', 'dental_services', 'work_schedules', 'appointment_slots', 'clinic_notifications', 'treatments', 'treatment_services', 'invoices', 'invoice_items', 'record_audit', 'email_outbox'] },
  { version: 4, tables: ['booking_requests', 'treatment_service_terms'] },
  { version: 5, tables: ['schedule_day_overrides'] },
];

export async function openDatabase(config) {
  const context = new AsyncLocalStorage();
  let pool, sqlite;
  let queue = Promise.resolve();
  const dialect = config.dialect;
  if (dialect === 'mysql') {
    const url = new URL(config.databaseUrl);
    pool = mysql.createPool({ host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password), database: decodeURIComponent(url.pathname.slice(1)),
      connectionLimit: 10, waitForConnections: true, charset: 'utf8mb4', timezone: 'Z',
      supportBigNumbers: true, bigNumberStrings: false, multipleStatements: false,
      // Older MySQL 8.0 servers can negotiate query attributes but hang on prepared execution.
      flags: ['-CLIENT_QUERY_ATTRIBUTES'], connectTimeout: 10000,
      ...(config.databaseSsl ? { ssl: { rejectUnauthorized: true } } : {}) });
    try { await pool.query('SELECT 1'); } catch (error) { await pool.end(); throw error; }
  } else {
    if (config.sqlitePath !== ':memory:') await mkdir(path.dirname(config.sqlitePath), { recursive: true });
    const { DatabaseSync } = await import('node:sqlite');
    sqlite = new DatabaseSync(config.sqlitePath, { timeout: 10000 });
    sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000;');
  }
  const serial = operation => {
    const pending = queue.then(operation);
    queue = pending.catch(() => {});
    return pending;
  };
  const normalize = params => params.map(value => value === undefined ? null : typeof value === 'boolean' ? Number(value) : value);
  async function execute(method, sql, params = []) {
    const transaction = context.getStore();
    const operation = async () => {
      if (dialect === 'mysql') {
        const [rows] = await (transaction?.connection || pool).execute({ sql, timeout: 15000 }, normalize(params));
        if (method === 'run') return { changes: rows.affectedRows, lastInsertRowid: rows.insertId };
        return method === 'get' ? rows[0] : rows;
      }
      const statement = sqlite.prepare(sql.replace(/\s+FOR UPDATE\b/gi, ''));
      const value = statement[method](...normalize(params));
      if (method === 'run') return { changes: Number(value.changes), lastInsertRowid: Number(value.lastInsertRowid) };
      return method === 'get' ? value && { ...value } : value.map(row => ({ ...row }));
    };
    return dialect === 'sqlite' && !transaction ? serial(operation) : operation();
  }
  const db = { dialect, all: (sql, params) => execute('all', sql, params), get: (sql, params) => execute('get', sql, params), run: (sql, params) => execute('run', sql, params),
    async withMigrationLock(operation) {
      if (!pool) return db.transaction(operation);
      const connection = await pool.getConnection();
      try {
        const [[row]] = await connection.query("SELECT GET_LOCK('an_tam_clinic_migration',30) AS acquired");
        if (Number(row?.acquired) !== 1) throw new Error('Another migration is running');
        // MySQL commits DDL separately. Keep this connection until all metadata writes finish.
        try { return await context.run({ connection }, operation); }
        finally { await connection.query("SELECT RELEASE_LOCK('an_tam_clinic_migration')"); }
      } finally { connection.release(); }
    },
    afterCommit(callback) { const transaction = context.getStore(); if (transaction) transaction.commitHooks.push(callback); else return Promise.resolve().then(callback); },
    afterRollback(callback) { const transaction = context.getStore(); if (transaction) transaction.rollbackHooks.push(callback); },
    async transaction(operation) {
      if (context.getStore()) return operation(db);
      const perform = async () => {
        const transaction = { connection: pool ? await pool.getConnection() : null, commitHooks: [], rollbackHooks: [] };
        let committed = false;
        try {
          if (transaction.connection) { await transaction.connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'); await transaction.connection.beginTransaction(); }
          else sqlite.exec('BEGIN IMMEDIATE');
          const result = await context.run(transaction, () => operation(db));
          if (transaction.connection) await transaction.connection.commit(); else sqlite.exec('COMMIT');
          committed = true;
          for (const hook of transaction.commitHooks) await hook();
          return result;
        } catch (error) {
          if (!committed) {
            try { if (transaction.connection) await transaction.connection.rollback(); else sqlite.exec('ROLLBACK'); } catch { /* Retain original failure. */ }
            for (const hook of transaction.rollbackHooks) { try { await hook(); } catch { /* Cleanup must not hide the original failure. */ } }
          }
          throw error;
        } finally { transaction.connection?.release(); }
      };
      return dialect === 'sqlite' ? serial(perform) : perform();
    },
    async close() { await queue; if (pool) await pool.end(); else sqlite.close(); },
  };
  return db;
}

export async function migrateDatabase(db, config) {
  // A named MySQL lock serializes migrations, including nontransactional DDL.
  // It must be held on a dedicated connection, not a pooled one-off query.
  const run = async () => {
    await db.run('CREATE TABLE IF NOT EXISTS clinic_schema_migrations (version INT PRIMARY KEY, checksum VARCHAR(64) NOT NULL, applied_at VARCHAR(40) NOT NULL)');
    const files = await readdir(config.migrationsPath);
    for (const migration of migrations) {
      const name = files.find(file => file.startsWith(`V${migration.version}__`) && file.endsWith('.sql'));
      if (!name) throw new Error(`Missing migration version ${migration.version}`);
      const source = await readFile(path.join(config.migrationsPath, name), 'utf8');
      const checksum = createHash('sha256').update(source.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '')).digest('hex');
      const existing = await db.get('SELECT checksum FROM clinic_schema_migrations WHERE version=?', [migration.version]);
      if (existing) { if (existing.checksum !== checksum) throw new Error(`Migration V${migration.version} changed after application`); continue; }
      const tableExists = async name => db.dialect === 'mysql'
        ? !!await db.get('SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?', [name])
        : !!await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [name]);
      const tablesPresent = await Promise.all(migration.tables.map(tableExists));
      if (tablesPresent.some(Boolean)) {
        // Adopt an existing schema only when Flyway has a matching successful version.
        const legacy = db.dialect === 'mysql' && await tableExists('flyway_schema_history')
          ? await db.get('SELECT version FROM flyway_schema_history WHERE version=? AND success=1', [String(migration.version)]) : undefined;
        if (!legacy || !tablesPresent.every(Boolean)) throw new Error(`Existing schema V${migration.version} is not a complete Flyway migration; export/verify it before switching. No data was overwritten.`);
      } else {
        const statements = source.replace(/^\uFEFF/, '').replace(/^\s*--.*$/gm, '').split(';').map(value => value.trim()).filter(Boolean);
        for (const statement of statements) await db.run(statement);
      }
      await db.run('INSERT INTO clinic_schema_migrations(version,checksum,applied_at) VALUES(?,?,?)', [migration.version, checksum, new Date().toISOString()]);
    }
  };
  return db.withMigrationLock(run);
}
