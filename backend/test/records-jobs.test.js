import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdtempDisposable, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../src/node/app.js';
import { loadConfig } from '../src/node/config.js';
import { start, today } from '../src/node/inputs.js';
import { AppointmentJobs } from '../src/node/jobs.js';

const pdf = Buffer.from('%PDF-1.4\nTep kiem thu');
const fileInput = { name: 'hồ-sơ.pdf', mimeType: 'application/pdf', dataBase64: pdf.toString('base64') };
const certificateInput = { title: 'Giấy khám thử', issuer: 'Phòng khám thử', purpose: 'employment', examDate: '2020-01-01' };

async function fixture(t, transport) {
  const storage = await mkdtempDisposable(path.join(tmpdir(), 'clinic-records-'));
  let runtime;
  let server;
  t.after(async () => {
    try {
      if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await runtime?.close();
    } finally { await storage.remove(); }
  });
  const config = loadConfig({ NODE_ENV: 'test', CLINIC_SQLITE_PATH: ':memory:', CLINIC_MAIL_FROM: 'test@example.com' }, { uploadsPath: storage.path });
  runtime = await createApp({ config, transport });
  const { auth } = runtime;
  const patientId = await auth.createAccount({ name: 'Khách mẫu', email: 'patient@example.com', phone: '0900000011', passwordHash: 'unused-test-hash' });
  const otherId = await auth.createAccount({ name: 'Khách khác', email: 'other@example.com', phone: '0900000012', passwordHash: 'unused-test-hash' });
  async function serve() {
    server = runtime.app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = (token, route, options = {}) => fetch(origin + route, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } });
    return { request, token: (await auth.response(patientId)).token, otherToken: (await auth.response(otherId)).token };
  }
  return { ...runtime, patientId, otherId, serve };
}

function json(method, value) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
}

test('file endpoints accept both upload formats and keep record attachments private', async t => {
  const { serve, config } = await fixture(t);
  const { request, token, otherToken } = await serve();
  const uploaded = await request(token, '/attachments', json('POST', fileInput));
  assert.equal(uploaded.status, 201);
  const attachment = await uploaded.json();
  assert.equal(attachment.uri, `/files/${attachment.id}`);
  assert.equal((await request(otherToken, attachment.uri)).status, 404);
  const ours = await request(token, attachment.uri);
  assert.equal(ours.status, 200);
  assert.match(ours.headers.get('content-disposition'), /attachment;.*h%E1%BB%93-s%C6%A1\.pdf/);
  assert.equal(ours.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await ours.arrayBuffer()), pdf);

  const multipart = new FormData();
  multipart.append('file', new Blob([pdf], { type: 'application/pdf' }), 'check.pdf');
  const formResponse = await request(token, '/files', { method: 'POST', body: multipart });
  assert.equal(formResponse.status, 201, await formResponse.clone().text());
  const formFile = await formResponse.json();
  assert.equal(formFile.name, 'check.pdf');
  assert.equal((await request(token, formFile.uri, { method: 'DELETE' })).status, 204);

  const untrusted = { id: attachment.id, uri: '/spoofed', name: 'pretend.pdf' };
  const created = await request(token, '/certificates', json('POST', { ...certificateInput, attachment: untrusted }));
  assert.equal(created.status, 201);
  const certificate = await created.json();
  assert.deepEqual(certificate.attachment, attachment);
  assert.equal(certificate.status, 'unverified');
  assert.equal((await request(token, attachment.uri, { method: 'DELETE' })).status, 409);
  assert.equal((await request(otherToken, `/certificates/${certificate.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await request(token, `/certificates/${certificate.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await request(token, attachment.uri)).status, 404);
  assert.deepEqual(await readdir(config.uploadsPath), []);
});

test('failed transactions clean new files and preserve files of a rolled-back record deletion', async t => {
  const { files, records, patientId, db, config } = await fixture(t);
  await assert.rejects(files.upload(patientId, { ...fileInput, dataBase64: '%invalid%' }), { status: 400 });
  await assert.rejects(files.upload(patientId, { ...fileInput, dataBase64: Buffer.from('not a PDF').toString('base64') }), { status: 400 });
  await assert.rejects(db.transaction(async () => {
    await files.upload(patientId, fileInput);
    throw new Error('roll back upload');
  }), /roll back upload/);
  assert.deepEqual(await readdir(config.uploadsPath), []);
  const attachment = await files.upload(patientId, fileInput);
  const record = await records.addCertificate(patientId, { ...certificateInput, attachment });
  await assert.rejects(db.transaction(async () => {
    await records.deleteCertificate(patientId, record.id);
    throw new Error('roll back deletion');
  }), /roll back deletion/);
  await access(path.join(config.uploadsPath, `${attachment.id}.pdf`));
  assert.equal((await records.certificates(patientId))[0].id, record.id);
  assert.deepEqual((await files.download(patientId, attachment.id)).bytes, pdf);
});

async function appointmentFixture(runtime, status, offsetHours) {
  const { db, appointments, patientId } = runtime;
  const wallClock = new Date(Date.now() + (offsetHours + 7) * 3600000).toISOString();
  const date = today(Date.now() + offsetHours * 3600000);
  const time = wallClock.slice(11, 16);
  const id = randomUUID();
  const holdExpiresAt = status === 'pending' ? new Date(Date.now() - 60000).toISOString() : undefined;
  const item = { id, patientId, doctorId: '1', date, time, status, durationMinutes: 30, fee: 150000,
    patientName: 'Khách mẫu', patientPhone: '0900000011', service: 'in-person', serviceId: 'sv-01',
    reason: 'Lịch thử email', createdAt: new Date().toISOString(), ...(holdExpiresAt ? { holdExpiresAt } : {}) };
  const begins = start(date, time);
  await db.transaction(async () => {
    await db.run('INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,hold_expires_at,appointment_json) VALUES(?,?,?,?,?,?,?,?)',
      [id, patientId, '1', begins, begins + 30 * 60000, status, holdExpiresAt ? Date.parse(holdExpiresAt) : null, JSON.stringify(item)]);
    await appointments.reserve(item, begins, begins + 30 * 60000);
  });
  return item;
}

test('jobs expire holds and retry one scheduled reminder with a fake mail backend', async t => {
  const deliveries = [];
  const runtime = await fixture(t, { async sendMail(message) {
    deliveries.push(message);
    if (deliveries.length === 1) throw new Error('simulated SMTP downtime');
  } });
  const { db, jobs, appointments } = runtime;
  const expiredToken = '0'.repeat(64);
  await db.run('INSERT INTO access_tokens(token_hash,account_id,expires_at) VALUES(?,?,?)', [expiredToken, runtime.patientId, Date.now() - 60_000]);
  const expired = await appointmentFixture(runtime, 'pending', 48);
  await appointments.queueEmail(expired, 'booking', 'Old booking', 'Must not send');
  const soon = await appointmentFixture(runtime, 'confirmed', 5);
  const later = await appointmentFixture(runtime, 'confirmed', 60);
  assert.equal((await jobs.process()).failed, 1);
  assert.equal(await db.get('SELECT token_hash FROM access_tokens WHERE token_hash=?', [expiredToken]), undefined);
  assert.equal((await appointments.getAppointment(expired.id)).status, 'expired');
  assert.equal((await db.get('SELECT COUNT(*) AS total FROM appointment_slots WHERE appointment_id=?', [expired.id])).total, 0);
  assert.equal(await db.get('SELECT id FROM email_outbox WHERE appointment_id=?', [expired.id]), undefined);
  assert.equal(await db.get('SELECT id FROM email_outbox WHERE appointment_id=?', [later.id]), undefined);
  const reminder = await db.get('SELECT id, attempts, sent_at, next_attempt_at FROM email_outbox WHERE appointment_id=?', [soon.id]);
  assert.equal(reminder.attempts, 1);
  assert.equal(reminder.sent_at, null);
  assert.ok(reminder.next_attempt_at > Date.now());
  await jobs.process();
  assert.equal(deliveries.length, 1);
  await db.run('UPDATE email_outbox SET next_attempt_at=0 WHERE id=?', [reminder.id]);
  assert.equal((await jobs.process()).sent, 1);
  await jobs.process();
  assert.equal(deliveries.length, 2);
  assert.equal(deliveries[1].to, 'patient@example.com');
  const rows = await db.all('SELECT id, attempts, sent_at FROM email_outbox WHERE appointment_id=?', [soon.id]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, reminder.id);
  assert.equal(rows[0].attempts, 2);
  assert.ok(rows[0].sent_at);
});

test('a reminder candidate moved outside the window before locking does not queue mail', async t => {
  const runtime = await fixture(t);
  const { db, appointments, catalog, config } = runtime;
  const soon = await appointmentFixture(runtime, 'confirmed', 5);
  const racing = Object.create(appointments);
  racing.lockAppointment = async id => {
    const current = await appointments.lockAppointment(id);
    current.date = today(Date.now() + 3 * 24 * 3600000);
    await appointments.save(current);
    return current;
  };
  const jobs = new AppointmentJobs(db, racing, catalog, config);
  await jobs.process();
  assert.equal(await db.get('SELECT id FROM email_outbox WHERE appointment_id=?', [soon.id]), undefined);
});
