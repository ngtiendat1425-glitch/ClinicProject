import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/node/app.js';
import { addDays } from '../src/node/catalog.js';
import { loadConfig } from '../src/node/config.js';
import { today } from '../src/node/inputs.js';

const demoPassword = ' Dental-test-pass ';
let runtime, server, origin, uploadsPath;

before(async () => {
  uploadsPath = await mkdtemp(path.join(tmpdir(), 'antam-api-'));
  const config = loadConfig({ NODE_ENV: 'test', CLINIC_SQLITE_PATH: ':memory:', CLINIC_DEMO_DATA: 'true', CLINIC_DEMO_PASSWORD: demoPassword }, { uploadsPath });
  runtime = await createApp({ config });
  server = runtime.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await runtime?.close();
  if (uploadsPath) await rm(uploadsPath, { recursive: true, force: true });
});

async function request(route, { token, method = 'GET', body, headers } = {}) {
  const response = await fetch(`${origin}${route}`, { method, signal: AbortSignal.timeout(10000),
    headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, data: response.status === 204 ? undefined : await response.json(), headers: response.headers };
}
const api = (route, options) => request(`/api/v1${route}`, options);
const post = (route, token, body) => api(route, { token, body, method: 'POST' });
async function login(identifier) {
  const result = await post('/auth/login', undefined, { identifier, password: demoPassword });
  assert.equal(result.status, 200, result.data?.detail);
  return result.data;
}
function workDate(offset) {
  const future = addDays(today(), offset);
  return new Date(`${future}T12:00:00Z`).getUTCDay() === 0 ? addDays(future, 1) : future;
}

test('production-shaped API presents catalogs and loads rubric-scale development fixtures', async () => {
  assert.deepEqual((await request('/actuator/health')).data, { status: 'UP' });
  for (const [route, count] of [['/doctors', 5], ['/departments', 6], ['/services', 30]]) {
    const result = await api(route);
    assert.equal(result.status, 200);
    assert.equal(result.data.length, count);
  }
  assert.equal((await api('/openapi.json')).data.openapi, '3.1.0');
  assert.equal((await api('/appointments')).status, 401);
  assert.equal((await api('/doctors', { headers: { Origin: 'http://localhost:8081' } })).headers.get('access-control-allow-origin'), 'http://localhost:8081');
  assert.equal((await api('/doctors', { headers: { Origin: 'https://outside.example' } })).status, 403);
  for (const [table, count] of [['appointments', 800], ['treatments', 400], ['invoices', 400]]) {
    assert.equal((await runtime.db.get(`SELECT COUNT(*) AS total FROM ${table}`)).total, count);
  }
  assert.equal((await runtime.db.get("SELECT COUNT(*) AS total FROM patient_accounts WHERE role='patient'")).total, 300);
  const schedule = await runtime.db.get('SELECT COUNT(DISTINCT doctor_id) AS doctors, MAX(work_date) AS last_date FROM work_schedules');
  assert.equal(schedule.doctors, 5);
  assert.ok(schedule.last_date >= addDays(today(), 88));
});

test('registration fixes the patient role and revoked sessions cannot read the API', async () => {
  const body = { name: 'Khách thử API', phone: '0930000001', email: 'register@example.test', birthDate: '2000-01-15',
    password: demoPassword, confirmPassword: demoPassword, acceptedTerms: true, role: 'admin', doctorId: '1' };
  const signup = await post('/auth/register', undefined, body);
  assert.equal(signup.status, 201, signup.data?.detail);
  assert.equal(signup.data.account.role, 'patient');
  assert.equal(signup.data.account.doctorId, undefined);
  const { token } = await login(body.phone);
  assert.equal((await api('/staff/treatments', { token })).status, 403);
  assert.equal((await api('/auth/me', { token })).data.id, signup.data.account.id);
  assert.equal((await post('/auth/logout', token)).status, 204);
  assert.equal((await api('/auth/me', { token })).status, 401);
});

test('concurrent bookings create one reservation, then cancellation frees every segment', async () => {
  const [a, b] = await Promise.all([login('patient280@demo.example.com'), login('patient281@demo.example.com')]);
  const date = workDate(35), time = '08:30';
  const input = { doctorId: '1', service: 'in-person', serviceId: 'sv-01', date, time, reason: 'Kiểm tra răng định kỳ', fee: 1 };
  const availability = await api(`/doctors/1/availability?date=${date}&serviceId=sv-01`, { token: a.token });
  assert.ok(availability.data.includes(time));
  const results = await Promise.all([a, b].map(account => post('/appointments', account.token, input)));
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  const winner = results.findIndex(result => result.status === 201);
  const booking = results[winner].data;
  assert.equal(booking.fee, 150000);
  const token = [a, b][winner].token, other = [a, b][1 - winner].token;
  assert.equal((await post(`/appointments/${booking.id}/cancel`, other, { reason: 'Yêu cầu hủy thử' })).status, 404);
  assert.equal((await runtime.db.get('SELECT COUNT(*) AS total FROM appointment_slots WHERE appointment_id=?', [booking.id])).total, 6);
  assert.equal((await post(`/appointments/${booking.id}/cancel`, token, { reason: 'Khách yêu cầu hủy lịch' })).status, 200);
  assert.equal((await runtime.db.get('SELECT COUNT(*) AS total FROM appointment_slots WHERE appointment_id=?', [booking.id])).total, 0);
  assert.equal((await post('/appointments', other, input)).status, 201);
});

test('clinic roles preserve clinical privacy and rescheduling uses the original duration', async () => {
  const patient = await login('patient277@demo.example.com');
  const receptionist = await login('reception@demo.example.com');
  const doctor = await login('doctor1@demo.example.com');
  const admin = await login('admin@demo.example.com');
  for (const account of [patient, receptionist]) assert.equal((await api('/staff/treatments', { token: account.token })).status, 403);
  assert.equal((await api('/staff/invoices', { token: doctor.token })).status, 403);
  const stats = await api('/staff/stats', { token: admin.token });
  assert.equal(stats.status, 200);
  assert.equal(stats.data.visits, 400);
  const date = workDate(52);
  const booked = await post('/appointments', patient.token, { doctorId: '2', service: 'in-person', serviceId: 'sv-19', date, time: '13:30', reason: 'Kiểm tra thời lượng buổi khám' });
  assert.equal(booked.status, 201, booked.data?.detail);
  assert.equal(booked.data.durationMinutes, 90);
  const old = (await api('/staff/services', { token: admin.token })).data.find(service => service.id === 'sv-19');
  const change = body => api('/staff/services/sv-19', { token: admin.token, method: 'PUT', body });
  assert.equal((await change({ ...old, durationMinutes: 30 })).status, 200);
  try {
    const move = time => post(`/staff/appointments/${booked.data.id}/reschedule`, receptionist.token, { date, time });
    assert.equal((await move('16:00')).status, 409);
    const saved = await move('15:00');
    assert.equal(saved.status, 200, saved.data?.detail);
    assert.equal(saved.data.durationMinutes, 90);
    const outbox = await runtime.db.all('SELECT kind,body FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL', [saved.data.id]);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].kind, 'reschedule');
    assert.match(outbox[0].body, /15:00/);
  } finally { assert.equal((await change(old)).status, 200); }
});

test('administrators can assign new doctors and edit future shifts without displacing a booking', async () => {
  const { token } = await login('admin@demo.example.com');
  const patient = await login('patient276@demo.example.com');
  const created = await post('/staff/doctors', token, { name: 'Nha sĩ kiểm thử', title: 'BS.', specialty: 'Nha khoa', departmentIds: ['general'] });
  assert.equal(created.status, 201, created.data?.detail);
  const doctorId = created.data.id;
  assert.ok((await api('/departments')).data.find(group => group.id === 'general').doctorIds.includes(doctorId));
  const date = workDate(50);
  const input = { doctorId, date, startTime: '08:30', endTime: '11:30' };
  const shift = await post('/staff/schedules', token, input);
  assert.equal(shift.status, 201, shift.data?.detail);
  const route = `/staff/schedules/${shift.data.id}`;
  const revised = { ...input, startTime: '09:00' };
  const update = body => api(route, { method: 'PUT', token, body });
  assert.equal((await update(revised)).status, 200);
  const booking = await post('/appointments', patient.token, { doctorId, service: 'in-person', serviceId: 'sv-01', date, time: '09:00', reason: 'Đặt lịch xác minh ca làm' });
  assert.equal(booking.status, 201, booking.data?.detail);
  assert.equal((await update({ ...revised, startTime: '10:00' })).status, 409);
  assert.equal((await api(route, { method: 'DELETE', token })).status, 409);
  const cancelled = await post(`/appointments/${booking.data.id}/cancel`, patient.token, { reason: 'Kết thúc phép kiểm thử' });
  assert.equal(cancelled.status, 200);
  assert.equal((await api(route, { method: 'DELETE', token })).status, 204);
  await runtime.catalog.init();
  assert.deepEqual((await api(`/doctors/${doctorId}/availability?date=${date}&serviceId=sv-01`, { token: patient.token })).data, []);
  const defaultShift = (await runtime.catalog.schedulesFor('1', date))[0];
  assert.equal((await api(`/staff/schedules/${defaultShift.id}`, { method: 'DELETE', token })).status, 204);
  await runtime.catalog.init();
  assert.equal((await runtime.catalog.schedulesFor('1', date)).some(item => item.startTime === defaultShift.startTime), false);
});
