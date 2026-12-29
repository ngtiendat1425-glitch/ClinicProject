import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createApp } from '../src/node/app.js';
import { addDays } from '../src/node/catalog.js';
import { loadConfig } from '../src/node/config.js';
import { today } from '../src/node/inputs.js';

const [, , output, seconds = '300'] = process.argv;
const duration = Number(seconds);
if (!output || !Number.isInteger(duration) || duration < 1 || duration > 1800) {
  throw new Error('Usage: node backend/scripts/report-evidence.js <output.json> [seconds=300]');
}
const url = process.env.CLINIC_REPORT_MYSQL_URL;
if (url && !/^\/clinic_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
  throw new Error('CLINIC_REPORT_MYSQL_URL must point to a dedicated empty clinic_test_* database.');
}
const uploadsPath = await mkdtemp(path.join(os.tmpdir(), 'clinic-report-'));
const password = randomUUID();
const config = loadConfig({
  NODE_ENV: 'test', CLINIC_DATABASE_URL: url, CLINIC_SQLITE_PATH: ':memory:',
  CLINIC_DEMO_DATA: 'true', CLINIC_DEMO_PASSWORD: password, CLINIC_AUTH_RATE_LIMIT: '100',
}, { uploadsPath });
let db, runtime, server;
try {
  const { openDatabase } = await import('../src/node/db.js');
  db = await openDatabase(config);
  if (url) {
    assert.equal(Number((await db.get('SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()')).total), 0, 'Start with an empty database.');
  }
  runtime = await createApp({ config, db });
  server = runtime.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  async function request(route, { token, body, key } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (key) headers['Idempotency-Key'] = key;
    if (body) headers['Content-Type'] = 'application/json';
    const result = await fetch(base + route, { method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    return { status: result.status, data: await result.json() };
  }
  async function login(identifier) {
    const result = await request('/auth/login', { body: { identifier, password } });
    assert.equal(result.status, 200, result.data?.detail);
    return result.data.token;
  }
  async function count(sql, params = []) { return Number((await db.get(sql, params)).total); }

  const snapshot = {
    doctors: await count('SELECT COUNT(*) AS total FROM dental_doctors'),
    services: await count('SELECT COUNT(*) AS total FROM dental_services'),
    patients: await count("SELECT COUNT(*) AS total FROM patient_accounts WHERE role='patient'"),
    shiftsByMonth: await db.all('SELECT SUBSTR(work_date,1,7) AS month,COUNT(*) AS shifts,COUNT(DISTINCT doctor_id) AS doctors FROM work_schedules GROUP BY SUBSTR(work_date,1,7) ORDER BY month'),
    appointments: await db.all('SELECT status,COUNT(*) AS total FROM appointments GROUP BY status ORDER BY status'),
    treatments: await count('SELECT COUNT(*) AS total FROM treatments'),
    invoices: await db.all('SELECT status,COUNT(*) AS total FROM invoices GROUP BY status ORDER BY status'),
    completeChains: await count("SELECT COUNT(*) AS total FROM appointments a JOIN treatments t ON t.appointment_id=a.id JOIN invoices i ON i.appointment_id=a.id WHERE a.status='completed'"),
    overlaps: await count("SELECT COUNT(*) AS total FROM appointments a JOIN appointments b ON a.id<b.id AND (a.doctor_id=b.doctor_id OR a.account_id=b.account_id) AND a.starts_at<b.ends_at AND a.ends_at>b.starts_at WHERE a.status IN ('pending','confirmed') AND b.status IN ('pending','confirmed')"),
    revenueByMonth: await db.all("SELECT SUBSTR(paid_at,1,7) AS month,COUNT(DISTINCT i.id) AS paid, SUM(ii.quantity*ii.unit_price) AS revenue FROM invoices i JOIN invoice_items ii ON ii.invoice_id=i.id WHERE i.status='paid' GROUP BY SUBSTR(paid_at,1,7) ORDER BY month"),
  };
  const [admin, ...tokens] = await Promise.all([
    login('admin@demo.example.com'),
    ...Array.from({ length: 20 }, (_, i) => login(`patient${String(i + 1).padStart(3, '0')}@demo.example.com`)),
  ]);
  const stats = await request('/staff/stats', { token: admin });
  assert.equal(stats.status, 200);
  assert.equal(stats.data.revenue, snapshot.revenueByMonth.reduce((total, row) => total + Number(row.revenue), 0));
  const periodStats = [];
  for (const row of snapshot.revenueByMonth) {
    const [year, month] = row.month.split('-').map(Number);
    const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const result = await request(`/staff/stats?from=${row.month}-01&to=${monthEnd}`, { token: admin });
    assert.equal(result.status, 200);
    assert.equal(result.data.revenue, Number(row.revenue));
    periodStats.push({ month: row.month, visits: result.data.visits, paidRevenue: result.data.revenue });
  }
  assert.deepEqual([snapshot.doctors, snapshot.services, snapshot.patients, snapshot.treatments, snapshot.completeChains, snapshot.overlaps], [5, 30, 300, 400, 400, 0]);
  assert.deepEqual(Object.fromEntries(snapshot.appointments.map(row => [row.status, Number(row.total)])), { cancelled: 80, completed: 400, confirmed: 180, pending: 140 });
  assert.deepEqual(Object.fromEntries(snapshot.invoices.map(row => [row.status, Number(row.total)])), { paid: 360, unpaid: 40 });

  let workDate = addDays(today(), 25);
  if (new Date(`${workDate}T12:00:00Z`).getUTCDay() === 0) workDate = addDays(workDate, 1);
  const availability = `/doctors/1/availability?date=${workDate}&serviceId=sv-01`;
  const slot = await request(availability, { token: tokens[0] });
  assert.equal(slot.status, 200);
  assert.ok(slot.data.length);
  const body = { doctorId: '1', service: 'in-person', serviceId: 'sv-01', date: workDate, time: slot.data[0], reason: 'Đặt lịch kiểm thử đồ án' };
  const keys = tokens.map(() => randomUUID());
  const contenders = await Promise.all(tokens.map((token, index) => request('/appointments', { token, body, key: keys[index] })));
  assert.equal(contenders.filter(result => result.status === 201).length, 1);
  assert.equal(contenders.filter(result => result.status === 409).length, 19);
  const winningIndex = contenders.findIndex(result => result.status === 201);
  const winningId = contenders[winningIndex].data.id;
  const replay = await request('/appointments', { token: tokens[winningIndex], body, key: keys[winningIndex] });
  assert.equal(replay.data.id, winningId);
  const changed = await request('/appointments', { token: tokens[winningIndex], body: { ...body, reason: 'Nội dung khác với yêu cầu đầu' }, key: keys[winningIndex] });
  assert.equal(changed.status, 409);
  const bookingEmails = await count("SELECT COUNT(*) AS total FROM email_outbox WHERE appointment_id=? AND kind='booking'", [winningId]);
  assert.equal(bookingEmails, 1);

  console.error(`Seed and 20-booking verification passed. Starting ${duration}s HTTP load test.`);
  const latencies = [];
  let errors = 0;
  const begin = performance.now();
  await Promise.all(tokens.map(async token => {
    while (performance.now() - begin < duration * 1000) {
      const sentAt = performance.now();
      try {
        const response = await request(availability, { token });
        if (response.status !== 200 || !Array.isArray(response.data)) errors += 1;
      } catch { errors += 1; }
      latencies.push(performance.now() - sentAt);
    }
  }));
  const elapsedSeconds = (performance.now() - begin) / 1000;
  latencies.sort((a, b) => a - b);
  const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1];
  const databaseVersion = url ? (await db.get('SELECT VERSION() AS version')).version : (await db.get('SELECT sqlite_version() AS version')).version;
  const result = {
    capturedAt: new Date().toISOString(), node: process.versions.node, operatingSystem: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0].model, logicalCpus: os.cpus().length, ramGiB: Math.round(os.totalmem() / 2 ** 30),
    database: config.dialect, databaseVersion, snapshot, periodStats,
    bookingRace: { clients: tokens.length, created: 1, conflicts: 19, bookingEmails, replaySameId: true, changedPayloadStatus: changed.status },
    load: { users: tokens.length, durationSeconds: elapsedSeconds, samples: latencies.length, errors, p95Ms: Number(p95.toFixed(2)) },
  };
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result.load));
  assert.ok(p95 <= 2000 && errors === 0, 'The load test did not meet the report target.');
} finally {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await runtime?.close();
  await db?.close();
  await rm(uploadsPath, { recursive: true, force: true });
}
