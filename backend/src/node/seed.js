import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { start, today } from './inputs.js';
import { addDays } from './catalog.js';

function workDay(base, offset) {
  let value = base;
  while (new Date(`${value}T12:00:00Z`).getUTCDay() === 0) value = addDays(value, 1);
  for (let index = 0; index < offset; index++) {
    value = addDays(value, 1);
    if (new Date(`${value}T12:00:00Z`).getUTCDay() === 0) value = addDays(value, 1);
  }
  return value;
}

/** An explicit fixture for a separate development database. Existing records are never replaced. */
export async function seedDemo(db, auth, catalog, config) {
  if (!config.demoData) return false;
  if (['production', 'prod'].includes(config.env)) throw new Error('Demo seed is unavailable in production.');
  const password = config.demoPassword ?? '';
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) throw new Error('Set CLINIC_DEMO_PASSWORD to at least 8 characters and at most 72 UTF-8 bytes before enabling demo data.');
  const passwordHash = await bcrypt.hash(password, 12);
  return db.transaction(async () => {
    if (await db.get("SELECT id FROM patient_accounts WHERE email='patient001@demo.example.com'")) return false;
    if (Number((await db.get('SELECT COUNT(*) AS total FROM appointments')).total) > 0) throw new Error('Demo seed requires a separate empty database; existing appointments are preserved.');
    const services = await catalog.services(), doctors = await catalog.doctors(), groups = await catalog.departments();
    if (services.length !== 30 || doctors.length !== 5) throw new Error('Demo seed expects the packaged catalog of 5 doctors and 30 services.');
    const create = async (name, phone, email, role, doctorId) => {
      const account = await auth.createAccount({ name, phone, email, passwordHash, role, doctorId });
      return typeof account === 'string' ? account : account.id;
    };
    const patients = [], doctorAccounts = new Map();
    for (let index = 0; index < 300; index++) {
      patients.push(await create(`Khách hàng mẫu ${String(index + 1).padStart(3, '0')}`, `090${String(index + 1).padStart(7, '0')}`, `patient${String(index + 1).padStart(3, '0')}@demo.example.com`, 'patient'));
    }
    await create('Lễ tân mẫu', '0910000001', 'reception@demo.example.com', 'receptionist');
    await create('Quản trị mẫu', '0910000002', 'admin@demo.example.com', 'admin');
    for (let index = 0; index < doctors.length; index++) {
      const doctor = doctors[index];
      doctorAccounts.set(doctor.id, await create(doctor.name, `092${String(index + 1).padStart(7, '0')}`, `doctor${index + 1}@demo.example.com`, 'doctor', doctor.id));
    }
    const now = Date.now(), currentDate = today(now), createdAt = new Date(now).toISOString(), times = ['08:30', '10:00', '13:30', '15:00'];
    for (let index = 0; index < 800; index++) {
      const completed = index < 400, confirmed = index >= 400 && index < 580, pending = index >= 580 && index < 720;
      const group = completed ? index : confirmed || pending ? index - 400 : index - 720;
      const base = completed ? addDays(currentDate, -60) : confirmed || pending ? addDays(currentDate, 1) : addDays(currentDate, -25);
      const workDate = workDay(base, Math.floor(group / 20)), time = times[Math.floor(group / 5) % 4], doctor = doctors[group % 5];
      const eligible = services.filter(service => groups.some(department => department.id === service.category && department.doctorIds.includes(doctor.id)));
      if (!eligible.length) throw new Error(`Doctor ${doctor.id} has no eligible demo services.`);
      const service = eligible[Math.floor(index / 5) % eligible.length], patientIndex = index % 300, patientId = patients[patientIndex], id = randomUUID();
      const from = start(workDate, time), to = from + service.durationMinutes * 60000, hold = pending ? now + 30 * 60000 : null;
      const status = completed ? 'completed' : confirmed ? 'confirmed' : pending ? 'pending' : 'cancelled';
      const item = { id, doctorId: doctor.id, patientId, patientName: `Khách hàng mẫu ${String(patientIndex + 1).padStart(3, '0')}`, patientPhone: `090${String(patientIndex + 1).padStart(7, '0')}`, service: 'in-person', serviceId: service.id, serviceName: service.name, date: workDate, time, durationMinutes: service.durationMinutes, fee: service.price, reason: 'Dữ liệu mô phỏng phục vụ đánh giá đồ án nha khoa.', status, createdAt: from < now ? new Date(from - 2 * 86400000).toISOString() : createdAt };
      if (hold !== null) item.holdExpiresAt = new Date(hold).toISOString();
      if (completed) item.checkedInAt = new Date(from - 600000).toISOString();
      if (status === 'cancelled') { item.cancelReason = 'Khách yêu cầu hủy lịch mẫu.'; item.cancelledAt = createdAt; }
      await db.run('INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,hold_expires_at,appointment_json) VALUES(?,?,?,?,?,?,?,?)', [id, patientId, doctor.id, from, to, status, hold, JSON.stringify(item)]);
      if (confirmed || pending) {
        for (let tick = from; tick < to; tick += 5 * 60000) await db.run('INSERT INTO appointment_slots(doctor_id,starts_at,appointment_id) VALUES(?,?,?)', [doctor.id, tick, id]);
      }
      if (completed) {
        const treatmentId = randomUUID(), invoiceId = randomUUID(), encounterAt = new Date(to).toISOString();
        await db.run('INSERT INTO treatments(id,appointment_id,doctor_id,diagnosis,tooth_numbers,notes,follow_up,created_at) VALUES(?,?,?,?,?,?,?,?)', [treatmentId, id, doctor.id, 'Phiếu điều trị mô phỏng cho đồ án', '', 'Nội dung giả lập, không phải hồ sơ người bệnh thật.', 'Theo chỉ định của bác sĩ', encounterAt]);
        await db.run('INSERT INTO treatment_services(treatment_id,service_id) VALUES(?,?)', [treatmentId, service.id]);
        await db.run('INSERT INTO treatment_service_terms(treatment_id,service_id,service_name,quantity,unit_price) VALUES(?,?,?,?,?)', [treatmentId, service.id, service.name, 1, service.price]);
        await db.run('INSERT INTO record_audit(id,actor_id,treatment_id,action,occurred_at) VALUES(?,?,?,?,?)', [randomUUID(), doctorAccounts.get(doctor.id), treatmentId, 'seed', createdAt]);
        const paid = index % 10 !== 0;
        await db.run('INSERT INTO invoices(id,appointment_id,status,created_at,paid_at) VALUES(?,?,?,?,?)', [invoiceId, id, paid ? 'paid' : 'unpaid', encounterAt, paid ? new Date(to + 300000).toISOString() : null]);
        await db.run('INSERT INTO invoice_items(invoice_id,service_id,service_name,quantity,unit_price) VALUES(?,?,?,?,?)', [invoiceId, service.id, service.name, 1, service.price]);
      }
    }
    return true;
  });
}
