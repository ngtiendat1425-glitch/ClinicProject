const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, fileName: filename });
  module._compile(result.outputText, filename);
};
const { transitionAppointment, invoiceItems, validateTreatment, validateSchedule } = require('../src/staff/workflow.ts');
const { parseStaffInvoices, parseStaffAppointments, parseStaffStats, parseStaffTreatments } = require('../src/staff/contracts.ts');
const { createStaffDemo } = require('../src/staff/demo.ts');
const NOW = Date.parse('2026-11-23T07:00:00+07:00');
const appointment = (input = {}) => ({ id: 'a-1', doctorId: '1', date: '2026-11-24', time: '09:00', durationMinutes: 60, status: 'confirmed', ...input });

test('rescheduling rejects overlapping appointments and permits adjacent slots', () => {
  const existing = appointment({ id: 'a-2', time: '10:00' });
  assert.throws(() => transitionAppointment(appointment(), 'reschedule', { date: '2026-11-24', time: '09:30' }, [existing], NOW), /đã có lịch/);
  assert.equal(transitionAppointment(appointment(), 'reschedule', { date: '2026-11-24', time: '09:00' }, [existing], NOW).time, '09:00');
  assert.throws(() => transitionAppointment(appointment(), 'reschedule', { date: '2026-11-22', time: '09:00' }, [], NOW), /tương lai/);
});
test('appointment state transitions reject invalid check-in and closed encounters', () => {
  assert.throws(() => transitionAppointment(appointment({ status: 'pending' }), 'check-in', {}, [], NOW), /xác nhận/);
  const checked = transitionAppointment(appointment(), 'check-in', {}, [], NOW);
  assert.ok(checked.checkedInAt);
  assert.throws(() => transitionAppointment(checked, 'reschedule', { date: '2026-11-24', time: '11:00' }, [], NOW), /tiếp đón/);
  assert.throws(() => transitionAppointment(appointment({ status: 'completed' }), 'cancel', { reason: 'Thay đổi' }, [], NOW), /không còn/);
  assert.throws(() => transitionAppointment(appointment(), 'cancel', { reason: ' ' }, [], NOW), /lý do/);
});
test('billing snapshots service prices and rejects missing performed services', () => {
  const service = { id: 'sv-01', name: 'Khám răng', price: 150000 };
  const items = invoiceItems(['sv-01'], [service]);
  service.price = 200000;
  assert.equal(items[0].unitPrice, 150000);
  assert.throws(() => invoiceItems(['missing'], [service]), /không còn tồn tại/);
});
test('treatments require diagnosis and nonduplicate services; shifts reject inverted times', () => {
  const input = { appointmentId: 'a-1', diagnosis: 'Minh họa', toothNumbers: '36', notes: '', followUp: '', serviceIds: ['sv-01'] };
  assert.equal(validateTreatment(input), null);
  assert.ok(validateTreatment({ ...input, serviceIds: ['sv-01', 'sv-01'] }));
  assert.ok(validateTreatment({ ...input, diagnosis: '' }));
  assert.ok(validateSchedule({ doctorId: '1', date: '2026-11-31', startTime: '08:00', endTime: '11:00' }));
  assert.ok(validateSchedule({ doctorId: '1', date: '2026-11-23', startTime: '11:00', endTime: '08:00' }));
});

test('staff contract rejects malformed nested invoice lines and inconsistent totals before rendering', () => {
  const demo = createStaffDemo(NOW);
  assert.equal(parseStaffInvoices(demo.invoices).length, 1);
  assert.throws(() => parseStaffInvoices([{ ...demo.invoices[0], items: null }]), /không hợp lệ/);
  assert.throws(() => parseStaffInvoices([{ ...demo.invoices[0], total: 1 }]), /không hợp lệ/);
  assert.throws(() => parseStaffInvoices([{ ...demo.invoices[0], items: [{ ...demo.invoices[0].items[0], quantity: -1 }] }]), /không hợp lệ/);
});

test('staff contract validates clinical arrays, patient identities and dashboard metrics', () => {
  const demo = createStaffDemo(NOW);
  assert.equal(parseStaffAppointments(demo.appointments).length, 4);
  assert.equal(parseStaffTreatments(demo.treatments).length, 2);
  assert.throws(() => parseStaffAppointments([{ ...demo.appointments[0], patientName: null }]), /không hợp lệ/);
  assert.throws(() => parseStaffTreatments([{ ...demo.treatments[0], serviceIds: null }]), /không hợp lệ/);
  assert.throws(() => parseStaffStats({ visits: 1, revenue: NaN, pendingAppointments: 0, unpaidInvoices: 0, popularServices: [] }), /không hợp lệ/);
  assert.throws(() => parseStaffStats({ visits: 1, revenue: 0, pendingAppointments: 0, unpaidInvoices: 0, popularServices: null }), /không hợp lệ/);
});
