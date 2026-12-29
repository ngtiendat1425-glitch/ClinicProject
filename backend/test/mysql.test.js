import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';
import { AppointmentService } from '../src/node/appointments.js';
import { AuthService } from '../src/node/auth.js';
import { addDays, CatalogService } from '../src/node/catalog.js';
import { loadConfig } from '../src/node/config.js';
import { migrateDatabase, openDatabase } from '../src/node/db.js';
import { today } from '../src/node/inputs.js';

const databaseUrl = process.env.CLINIC_MYSQL_TEST_URL;
const legacyDatabaseUrl = process.env.CLINIC_MYSQL_LEGACY_TEST_URL;

function testConfig(url) {
  assert.match(new URL(url).pathname.slice(1), /^clinic_test_[a-z0-9_]+$/, 'Use a separate, empty clinic_test_* database.');
  return loadConfig({ NODE_ENV: 'test', CLINIC_DATABASE_URL: url });
}

async function assertEmptyDatabase(db) {
  const tables = await db.get('SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()');
  assert.equal(Number(tables.total), 0, 'Start with an empty MySQL test database.');
}

test('MySQL migrations and database locks enforce booking across two connection pools', { skip: !databaseUrl, timeout: 30000 }, async t => {
  const config = testConfig(databaseUrl);
  const firstDb = await openDatabase(config);
  let secondDb;
  try {
    await assertEmptyDatabase(firstDb);
    t.diagnostic(`MySQL server ${String((await firstDb.get('SELECT VERSION() AS version')).version).replace(/[^\w.-]/g, '')}`);
    secondDb = await openDatabase(config);
    await Promise.all([migrateDatabase(firstDb, config), migrateDatabase(secondDb, config)]);
    assert.equal(Number((await firstDb.get('SELECT COUNT(*) AS total FROM clinic_schema_migrations')).total), 5);

    const firstAuth = new AuthService(firstDb, config);
    const secondAuth = new AuthService(secondDb, config);
    const firstCatalog = new CatalogService(firstDb, firstAuth, config);
    const secondCatalog = new CatalogService(secondDb, secondAuth, config);
    await firstCatalog.init();
    await secondCatalog.init();
    const firstAppointments = new AppointmentService(firstDb, firstAuth, firstCatalog, config);
    const secondAppointments = new AppointmentService(secondDb, secondAuth, secondCatalog, config);
    const passwordHash = await bcrypt.hash(randomUUID(), 4);
    const firstPatient = await firstAuth.createAccount({ name: 'Khách kiểm thử một', email: 'test1@example.invalid', phone: '0900000001', passwordHash });
    const secondPatient = await firstAuth.createAccount({ name: 'Khách kiểm thử hai', email: 'test2@example.invalid', phone: '0900000002', passwordHash });
    let workDate = addDays(today(), 1);
    if (new Date(`${workDate}T12:00:00Z`).getUTCDay() === 0) workDate = addDays(workDate, 1);
    const booking = { doctorId: '1', serviceId: 'sv-01', service: 'in-person', date: workDate, time: '08:30', reason: 'Khám kiểm thử MySQL' };

    const outcomes = await Promise.allSettled([firstAppointments.book(firstPatient, booking), secondAppointments.book(secondPatient, booking)]);
    const fulfilled = outcomes.filter(result => result.status === 'fulfilled');
    const rejected = outcomes.filter(result => result.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.status, 409);
    const winner = fulfilled[0].value;
    const slots = await firstDb.get('SELECT COUNT(*) AS total FROM appointment_slots WHERE appointment_id=?', [winner.id]);
    assert.equal(Number(slots.total), Math.ceil(winner.durationMinutes / 5));

    await secondAppointments.cancel(winner.patientId, winner.id, { reason: 'Giải phóng giờ kiểm thử' });
    assert.equal(Number((await firstDb.get('SELECT COUNT(*) AS total FROM appointment_slots WHERE appointment_id=?', [winner.id])).total), 0);
    const replacement = await firstAppointments.book(firstPatient, booking);
    assert.notEqual(replacement.id, winner.id);
  } finally {
    try { await secondDb?.close(); } finally { await firstDb.close(); }
  }
});

test('MySQL accepts complete Flyway V1–V3 tables and preserves an existing patient', { skip: !legacyDatabaseUrl, timeout: 30000 }, async () => {
  const config = testConfig(legacyDatabaseUrl);
  const db = await openDatabase(config);
  try {
    await assertEmptyDatabase(db);
    await db.run('CREATE TABLE flyway_schema_history (version VARCHAR(50) PRIMARY KEY, success BOOLEAN NOT NULL)');
    const files = (await readdir(config.migrationsPath)).filter(name => /^V[123]__.*\.sql$/.test(name)).sort();
    assert.equal(files.length, 3);
    for (const [index, name] of files.entries()) {
      const sql = await readFile(path.join(config.migrationsPath, name), 'utf8');
      for (const statement of sql.replace(/^\s*--.*$/gm, '').split(';').map(value => value.trim()).filter(Boolean)) await db.run(statement);
      await db.run('INSERT INTO flyway_schema_history(version,success) VALUES(?,?)', [String(index + 1), true]);
    }
    const auth = new AuthService(db, config);
    const passwordHash = await bcrypt.hash(randomUUID(), 4);
    const id = await auth.createAccount({ name: 'Hồ sơ chuyển đổi', email: 'legacy@example.invalid', phone: '0900010000', passwordHash });
    const before = await auth.account(id);
    await migrateDatabase(db, config);
    await migrateDatabase(db, config);
    assert.deepEqual(await auth.account(id), before);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS total FROM clinic_schema_migrations')).total), 5);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS total FROM flyway_schema_history')).total), 3);
  } finally { await db.close(); }
});
