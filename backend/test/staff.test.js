import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { AppointmentService } from '../src/node/appointments.js';
import { AuthService } from '../src/node/auth.js';
import { CatalogService } from '../src/node/catalog.js';
import { loadConfig } from '../src/node/config.js';
import { migrateDatabase, openDatabase } from '../src/node/db.js';
import { start } from '../src/node/inputs.js';
import { StaffService } from '../src/node/staff.js';

async function fixture(t) {
  const config = loadConfig({ NODE_ENV: 'test', CLINIC_SQLITE_PATH: ':memory:' });
  const db = await openDatabase(config);
  t.after(() => db.close());
  await migrateDatabase(db, config);
  const auth = new AuthService(db, config);
  const catalog = new CatalogService(db, auth, config);
  await catalog.init();
  const appointments = new AppointmentService(db, auth, catalog, config);
  const staff = new StaffService(db, auth, appointments, catalog, config);
  const actors = {};
  for (const [index, role] of ['patient', 'receptionist', 'doctor', 'doctor', 'admin'].entries()) {
    const key = role === 'doctor' && actors.doctor ? 'otherDoctor' : role;
    actors[key] = await auth.createAccount({ name: `Người dùng ${index + 1}`, phone: `090000000${index}`,
      email: `staff-test-${index}@example.com`, passwordHash: 'unused-domain-test-hash', role,
      ...(role === 'doctor' ? { doctorId: key === 'doctor' ? '1' : '2' } : {}) });
  }
  return { config, db, auth, catalog, appointments, staff, actors };
}

async function appointmentFixture(context, changes = {}) {
  const timestamp = Date.now() - 90 * 60000;
  const local = new Date(timestamp + 7 * 3600000).toISOString();
  const item = { id: randomUUID(), doctorId: '1', patientId: context.actors.patient,
    patientName: 'Người dùng 1', patientPhone: '0900000000', service: 'in-person', serviceId: 'sv-01',
    date: local.slice(0, 10), time: local.slice(11, 16), reason: 'Khám răng theo lịch hẹn', status: 'confirmed',
    durationMinutes: 30, fee: 150000, createdAt: new Date(timestamp - 86400000).toISOString(),
    checkedInAt: new Date(timestamp - 600000).toISOString(), ...changes };
  const starts = start(item.date, item.time);
  await context.db.run('INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,appointment_json) VALUES(?,?,?,?,?,?,?)',
    [item.id, item.patientId, item.doctorId, starts, starts + item.durationMinutes * 60000, item.status, JSON.stringify(item)]);
  return item;
}

const clinicalInput = appointment => ({ appointmentId: appointment.id, diagnosis: 'Chẩn đoán kiểm thử riêng tư',
  toothNumbers: '16', notes: 'Ghi nhận điều trị', followUp: 'Tái khám theo chỉ định', serviceIds: ['sv-01', 'sv-02'] });

test('clinical records enforce roles and assigned doctor, then audit permitted reads', async t => {
  const context = await fixture(t);
  const { actors, db, staff } = context;
  const appointment = await appointmentFixture(context);
  await assert.rejects(staff.saveTreatment(actors.receptionist, null, clinicalInput(appointment)), { status: 403 });
  await assert.rejects(staff.saveTreatment(actors.otherDoctor, null, clinicalInput(appointment)), { status: 403 });
  const saved = await staff.saveTreatment(actors.doctor, null, clinicalInput(appointment));
  assert.equal(saved.patientId, actors.patient);
  assert.equal((await db.get('SELECT status FROM appointments WHERE id=?', [appointment.id])).status, 'completed');
  assert.equal((await db.get("SELECT COUNT(*) AS total FROM record_audit WHERE action='write'")).total, 1);
  await assert.rejects(staff.treatments(actors.patient), { status: 403 });
  await assert.rejects(staff.treatments(actors.receptionist), { status: 403 });
  assert.deepEqual(await staff.treatments(actors.otherDoctor), []);
  assert.equal((await staff.treatments(actors.doctor))[0].diagnosis, saved.diagnosis);
  assert.equal((await db.get("SELECT COUNT(*) AS total FROM record_audit WHERE action='view'")).total, 1);
  await assert.rejects(staff.invoices(actors.doctor), { status: 403 });
  await assert.rejects(staff.stats(actors.receptionist), { status: 403 });
});

test('treatment creation rejects missing reception, future visits and duplicate services without writes', async t => {
  const context = await fixture(t);
  const { actors, db, staff } = context;
  const unchecked = await appointmentFixture(context, { checkedInAt: undefined });
  await assert.rejects(staff.saveTreatment(actors.doctor, null, clinicalInput(unchecked)), { status: 400 });
  const future = new Date(Date.now() + 86400000 + 7 * 3600000).toISOString();
  const upcoming = await appointmentFixture(context, { date: future.slice(0, 10), time: future.slice(11, 16) });
  await assert.rejects(staff.saveTreatment(actors.doctor, null, clinicalInput(upcoming)), { status: 400 });
  await assert.rejects(staff.saveTreatment(actors.doctor, null, { ...clinicalInput(upcoming), serviceIds: ['sv-01', 'sv-01'] }), { status: 400 });
  assert.equal((await db.get('SELECT COUNT(*) AS total FROM treatments')).total, 0);
  assert.equal((await db.get('SELECT COUNT(*) AS total FROM record_audit')).total, 0);
});

test('invoices ignore client totals, preserve price snapshots and pay once in revenue', async t => {
  const context = await fixture(t);
  const { actors, catalog, db, staff } = context;
  const appointment = await appointmentFixture(context);
  const treatment = await staff.saveTreatment(actors.doctor, null, { ...clinicalInput(appointment), serviceQuantities: { 'sv-02': 2 } });
  const service = await catalog.service('sv-01');
  await catalog.saveService(actors.admin, service.id, { ...service, price: 999000 });
  const preview = await staff.billingPreview(actors.receptionist, appointment.id);
  assert.equal(preview[0].unitPrice, service.price);
  assert.equal(preview[1].quantity, 2);
  assert.equal(Object.hasOwn(preview[0], 'diagnosis'), false);
  await assert.rejects(staff.billingPreview(actors.doctor, appointment.id), { status: 403 });
  const invoice = await staff.createInvoice(actors.receptionist, { appointmentId: appointment.id, total: 1 });
  const amount = preview.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  assert.equal(invoice.total, amount);
  assert.equal(invoice.items.length, 2);
  await assert.rejects(staff.createInvoice(actors.receptionist, { appointmentId: appointment.id }), { status: 409 });
  assert.equal((await staff.invoices(actors.receptionist))[0].total, amount);
  await assert.rejects(staff.saveTreatment(actors.doctor, treatment.id, { ...clinicalInput(appointment), notes: 'Sửa phiếu đã lập hóa đơn' }), { status: 409 });
  assert.equal((await staff.stats(actors.admin)).revenue, 0);
  const first = await staff.payInvoice(actors.receptionist, invoice.id);
  const repeated = await staff.payInvoice(actors.receptionist, invoice.id);
  assert.equal(first.status, 'paid');
  assert.equal(repeated.paidAt, first.paidAt);
  assert.equal((await staff.stats(actors.admin)).revenue, amount);
  await db.run('UPDATE treatments SET created_at=? WHERE id=?', ['2026-11-01T16:59:59.000Z', treatment.id]);
  await db.run('UPDATE invoices SET paid_at=? WHERE id=?', ['2026-11-01T17:00:00.000Z', invoice.id]);
  const firstDay = await staff.stats(actors.admin, { from: '2026-11-01', to: '2026-11-01' });
  const nextDay = await staff.stats(actors.admin, { from: '2026-11-02', to: '2026-11-02' });
  assert.deepEqual([firstDay.visits, firstDay.revenue, nextDay.visits, nextDay.revenue], [1, 0, 0, amount]);
});

test('an invoice failure after inserting a line rolls back the entire bill', async t => {
  const context = await fixture(t);
  const { actors, catalog, config, db, auth, appointments, staff } = context;
  const appointment = await appointmentFixture(context);
  await staff.saveTreatment(actors.doctor, null, clinicalInput(appointment));
  const failingDb = {
    ...db,
    async run(sql, params) {
      if (sql.startsWith('INSERT INTO invoice_items') && params[1] === 'sv-02') throw new Error('Simulated database write failure');
      return db.run(sql, params);
    },
  };
  const interrupted = new StaffService(failingDb, auth, appointments, catalog, config);
  await assert.rejects(interrupted.createInvoice(actors.receptionist, { appointmentId: appointment.id }), /Simulated database write failure/);
  assert.equal((await db.get('SELECT COUNT(*) AS total FROM invoices')).total, 0);
  assert.equal((await db.get('SELECT COUNT(*) AS total FROM invoice_items')).total, 0);
  assert.equal((await staff.createInvoice(actors.receptionist, { appointmentId: appointment.id })).total, 300000);
});
