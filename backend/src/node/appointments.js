import { createHash, randomUUID } from 'node:crypto';
import { ApiError, bad, missing } from './errors.js';
import { text, optional, date, minutes, today, start } from './inputs.js';
import { addDays } from './catalog.js';

const ACTIVE = new Set(['pending', 'confirmed']);
export function withoutClinicalData(source) {
  const result = { ...source };
  for (const key of ['result', 'diagnosis', 'notes', 'treatment', 'followUp']) delete result[key];
  return result;
}

export class AppointmentService {
  constructor(db, auth, catalog, config) { this.db = db; this.auth = auth; this.catalog = catalog; this.config = config; }

  withoutClinicalData(source) { return withoutClinicalData(source); }

  async lockDoctor(id) {
    if (!await this.db.get('SELECT id FROM doctor_locks WHERE id=? FOR UPDATE', [id])) throw missing();
  }

  async lockPatient(id) {
    if (!await this.db.get('SELECT id FROM patient_accounts WHERE id=? FOR UPDATE', [id])) throw missing();
  }

  appointmentData(row) {
    if (!row) throw missing();
    const appointment = JSON.parse(row.appointment_json), patient = JSON.parse(row.patient_json);
    return { ...appointment, patientId: row.account_id, patientName: patient.name, patientPhone: patient.phone };
  }

  async getAppointment(id, lock = false) {
    return this.appointmentData(await this.db.get(`SELECT a.appointment_json,a.account_id,p.patient_json FROM appointments a JOIN patient_accounts p ON p.id=a.account_id WHERE a.id=?${lock ? ' FOR UPDATE' : ''}`, [id]));
  }

  async listAppointments({ patientId, doctorId, date: workDate } = {}) {
    let sql = 'SELECT a.appointment_json,a.account_id,p.patient_json FROM appointments a JOIN patient_accounts p ON p.id=a.account_id WHERE 1=1';
    const args = [];
    if (patientId) { sql += ' AND a.account_id=?'; args.push(patientId); }
    if (doctorId) { sql += ' AND a.doctor_id=?'; args.push(doctorId); }
    if (workDate) { const from = start(date(workDate), '00:00'); sql += ' AND a.starts_at>=? AND a.starts_at<?'; args.push(from, from + 86400000); }
    return (await this.db.all(`${sql} ORDER BY a.starts_at DESC`, args)).map(row => this.appointmentData(row));
  }

  async appointments(actor) {
    await this.auth.requireRole(actor, 'patient');
    return (await this.listAppointments({ patientId: actor })).map(withoutClinicalData);
  }

  async staffAppointments(actor, workDate) {
    const account = await this.auth.requireRole(actor, 'receptionist', 'doctor', 'admin');
    if (workDate) date(workDate);
    if (account.role === 'doctor' && !account.doctorId) throw new ApiError(403, 'Tài khoản chưa được gắn với bác sĩ.');
    return (await this.listAppointments({ doctorId: account.role === 'doctor' ? account.doctorId : undefined, date: workDate || undefined })).map(withoutClinicalData);
  }

  async resolveService(id) {
    if (!id) return null;
    const service = await this.catalog.service(id);
    if (!service.active) throw bad('Dịch vụ tạm ngừng nhận lịch.');
    return service;
  }

  supportsService(doctor, service) {
    return !service || doctor.departmentIds.includes(service.category);
  }

  async availability(actor, doctorId, workDate, service = 'in-person', serviceId) {
    await this.auth.requireRole(actor, 'patient', 'receptionist', 'doctor', 'admin');
    const doctor = await this.catalog.doctor(doctorId), treatment = await this.resolveService(serviceId);
    if (service !== 'in-person' || !this.supportsService(doctor, treatment)) return [];
    return this.freeSlots(actor, doctorId, workDate, treatment?.durationMinutes ?? doctor.durationMinutes);
  }

  async freeSlots(actor, doctorId, workDate, duration) {
    date(workDate);
    if (workDate < today() || workDate > addDays(today(), 90)) return [];
    const now = Date.now(), result = [];
    for (const shift of await this.catalog.schedulesFor(doctorId, workDate)) {
      for (let minute = minutes(shift.startTime); minute + duration <= minutes(shift.endTime); minute += 30) {
        const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
        const starts = start(workDate, time), ends = starts + duration * 60000;
        if (starts <= now) continue;
        const conflict = await this.db.get("SELECT COUNT(*) AS total FROM appointments WHERE starts_at<? AND ends_at>? AND (doctor_id=? OR account_id=?) AND (status='confirmed' OR (status='pending' AND hold_expires_at>?))", [ends, starts, doctorId, actor, now]);
        if (Number(conflict.total) === 0) result.push(time);
      }
    }
    return [...new Set(result)];
  }

  async book(actor, body, requestKey) {
    await this.auth.requireRole(actor, 'patient');
    const doctorId = text(body, 'doctorId', 1, 36), workDate = text(body, 'date', 10, 10), time = text(body, 'time', 5, 5), reason = text(body, 'reason', 5, 1000);
    const service = text(body, 'service', 1, 20), serviceId = optional(body, 'serviceId', 36);
    if (service !== 'in-person') throw bad('Phòng khám nha khoa chỉ nhận lịch khám trực tiếp.');
    if (requestKey !== undefined && !/^[a-z0-9_-]{1,128}$/.test(requestKey)) throw bad('Mã yêu cầu đặt lịch không hợp lệ.');
    const payloadHash = requestKey ? createHash('sha256').update(JSON.stringify([doctorId, workDate, time, reason, service, serviceId])).digest('hex') : null;
    return this.db.transaction(async () => {
      await this.lockDoctor(doctorId);
      await this.lockPatient(actor);
      if (requestKey) {
        const previous = await this.db.get('SELECT payload_hash,appointment_id FROM booking_requests WHERE account_id=? AND request_key=?', [actor, requestKey]);
        if (previous) {
          if (previous.payload_hash !== payloadHash) throw new ApiError(409, 'Mã yêu cầu này đã được dùng cho một yêu cầu khác.');
          return withoutClinicalData(await this.getAppointment(previous.appointment_id));
        }
      }
      await this.expireDoctor(doctorId);
      const doctor = await this.catalog.doctor(doctorId), treatment = await this.resolveService(serviceId);
      if (!this.supportsService(doctor, treatment)) throw bad('Dịch vụ không thuộc chuyên môn của bác sĩ đã chọn.');
      const duration = treatment?.durationMinutes ?? doctor.durationMinutes;
      if (!(await this.freeSlots(actor, doctorId, workDate, duration)).includes(time)) throw new ApiError(409, 'Khung giờ đã được đặt hoặc nằm ngoài ca làm việc. Vui lòng chọn lại.');
      const patient = (await this.auth.account(actor)).patient;
      const now = Date.now(), starts = start(workDate, time), ends = starts + duration * 60000, hold = now + 30 * 60000;
      const item = { id: randomUUID(), doctorId, patientId: actor, patientName: patient.name, patientPhone: patient.phone, service, date: workDate, time, reason, durationMinutes: duration, fee: treatment?.price ?? doctor.fee, status: 'pending', createdAt: new Date(now).toISOString(), holdExpiresAt: new Date(hold).toISOString() };
      if (treatment) { item.serviceId = serviceId; item.serviceName = treatment.name; }
      await this.db.run('INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,hold_expires_at,appointment_json) VALUES(?,?,?,?,?,?,?,?)', [item.id, actor, doctorId, starts, ends, 'pending', hold, JSON.stringify(item)]);
      await this.reserve(item, starts, ends);
      if (requestKey) {
        await this.db.run('INSERT INTO booking_requests(account_id,request_key,payload_hash,appointment_id) VALUES(?,?,?,?)', [actor, requestKey, payloadHash, item.id]);
      }
      await this.notification(actor, item.id, 'Đã gửi yêu cầu đặt lịch', `Phòng khám sẽ xác nhận lịch khám nha khoa lúc ${time}, ngày ${workDate}.`);
      await this.queueEmail(item, 'booking', 'Yêu cầu đặt lịch nha khoa', `Phòng khám đã nhận yêu cầu đặt lịch lúc ${time}, ngày ${workDate}. Lịch đang chờ xác nhận.`);
      return withoutClinicalData(item);
    });
  }

  async reserve(item, from, to) {
    for (let tick = from; tick < to; tick += 5 * 60000) await this.db.run('INSERT INTO appointment_slots(doctor_id,starts_at,appointment_id) VALUES(?,?,?)', [item.doctorId, tick, item.id]);
  }

  async release(id) { await this.db.run('DELETE FROM appointment_slots WHERE appointment_id=?', [id]); }

  async save(item) {
    const from = start(item.date, item.time), hold = item.status === 'pending' ? Date.parse(item.holdExpiresAt) : null;
    await this.db.run('UPDATE appointments SET starts_at=?,ends_at=?,status=?,hold_expires_at=?,appointment_json=? WHERE id=?', [from, from + item.durationMinutes * 60000, item.status, hold, JSON.stringify(item), item.id]);
  }

  async lockAppointment(id) {
    const current = await this.getAppointment(id);
    await this.lockDoctor(current.doctorId); await this.expireDoctor(current.doctorId);
    return this.getAppointment(id, true);
  }

  requireActive(item) { if (!ACTIVE.has(item.status)) throw bad('Lịch hẹn không còn hiệu lực.'); }

  async cancel(actor, id, body, staff = false) {
    await this.auth.requireRole(actor, ...(staff ? ['receptionist', 'admin'] : ['patient']));
    const reason = text(body, 'reason', 5, 500);
    return this.db.transaction(async () => {
      const item = await this.lockAppointment(id);
      if (!staff && item.patientId !== actor) throw missing();
      this.requireActive(item);
      if (item.checkedInAt) throw bad('Khách đã được tiếp đón, không thể hủy lịch.');
      if (!staff && start(item.date, item.time) <= Date.now()) throw bad('Đã đến giờ khám. Vui lòng liên hệ phòng khám.');
      item.status = 'cancelled'; item.cancelReason = reason; item.cancelledAt = new Date().toISOString(); delete item.holdExpiresAt;
      await this.save(item); await this.release(id);
      await this.db.run('DELETE FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL', [id]);
      await this.notification(item.patientId, id, 'Lịch hẹn đã hủy', `Lịch khám ngày ${item.date} đã được hủy.`);
      return withoutClinicalData(item);
    });
  }

  async confirm(actor, id) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    return this.db.transaction(async () => {
      const item = await this.lockAppointment(id); this.requireActive(item);
      if (item.status !== 'pending') throw bad('Chỉ xác nhận lịch đang chờ.');
      item.status = 'confirmed'; delete item.holdExpiresAt; await this.save(item);
      await this.notification(item.patientId, id, 'Lịch hẹn đã xác nhận', `Hẹn bạn lúc ${item.time}, ngày ${item.date} tại Nha khoa An Tâm.`);
      await this.queueEmail(item, 'confirmation', 'Xác nhận lịch khám nha khoa', `Lịch khám của bạn đã được xác nhận vào ${item.time}, ngày ${item.date}.`);
      return withoutClinicalData(item);
    });
  }

  async checkIn(actor, id) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    return this.db.transaction(async () => {
      const item = await this.lockAppointment(id);
      if (item.status !== 'confirmed') throw bad('Chỉ tiếp đón lịch đã xác nhận.');
      if (item.date !== today()) throw bad('Chỉ tiếp đón khách có lịch trong ngày hôm nay.');
      if (!item.checkedInAt) { item.checkedInAt = new Date().toISOString(); await this.save(item); }
      return withoutClinicalData(item);
    });
  }

  async reschedule(actor, id, body) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    const workDate = text(body, 'date', 10, 10), time = text(body, 'time', 5, 5);
    return this.db.transaction(async () => {
      const item = await this.lockAppointment(id); this.requireActive(item);
      if (item.checkedInAt) throw bad('Khách đã được tiếp đón, không thể đổi lịch.');
      await this.lockPatient(item.patientId);
      const from = start(workDate, time), to = from + item.durationMinutes * 60000;
      await this.db.run("UPDATE appointments SET status='rescheduling' WHERE id=?", [id]); await this.release(id);
      if (!(await this.freeSlots(item.patientId, item.doctorId, workDate, item.durationMinutes)).includes(time)) throw new ApiError(409, 'Khung giờ đã được đặt hoặc nằm ngoài ca làm việc.');
      item.date = workDate; item.time = time; item.status = 'confirmed'; delete item.holdExpiresAt;
      await this.save(item); await this.reserve(item, from, to);
      await this.db.run("DELETE FROM email_outbox WHERE appointment_id=? AND (sent_at IS NULL OR kind IN ('reminder','reschedule'))", [id]);
      await this.queueEmail(item, 'reschedule', 'Xác nhận đổi lịch khám nha khoa', `Lịch khám mới của bạn: ${time}, ngày ${workDate} tại Nha khoa An Tâm.`);
      await this.notification(item.patientId, id, 'Lịch hẹn đã thay đổi', `Lịch khám mới: ${time}, ngày ${workDate}.`);
      return withoutClinicalData(item);
    });
  }

  async expireDoctor(doctorId) {
    const rows = await this.db.all("SELECT appointment_json FROM appointments WHERE doctor_id=? AND status='pending' AND hold_expires_at<=?", [doctorId, Date.now()]);
    for (const row of rows) {
      const item = JSON.parse(row.appointment_json); item.status = 'expired'; delete item.holdExpiresAt;
      await this.save(item); await this.release(item.id);
      await this.db.run('DELETE FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL', [item.id]);
    }
  }

  async notifications(actor) {
    return (await this.db.all('SELECT notification_json FROM clinic_notifications WHERE account_id=? ORDER BY id DESC', [actor])).map(row => JSON.parse(row.notification_json));
  }

  async readNotifications(actor, id = null) {
    return this.db.transaction(async () => {
      for (const item of await this.notifications(actor)) {
        if (id === null || item.id === id) { item.read = true; await this.db.run('UPDATE clinic_notifications SET notification_json=? WHERE id=? AND account_id=?', [JSON.stringify(item), item.id, actor]); }
      }
    });
  }

  async notification(patientId, appointmentId, title, body) {
    const item = { id: randomUUID(), appointmentId, title, body, createdAt: new Date().toISOString(), read: false };
    await this.db.run('INSERT INTO clinic_notifications(id,account_id,notification_json) VALUES(?,?,?)', [item.id, patientId, JSON.stringify(item)]);
  }

  async queueEmail(item, kind, subject, body) {
    if (await this.db.get('SELECT id FROM email_outbox WHERE appointment_id=? AND kind=?', [item.id, kind])) return;
    const recipient = (await this.auth.account(item.patientId)).patient.email;
    if (!recipient) return;
    await this.db.run('INSERT INTO email_outbox(id,appointment_id,kind,recipient,subject,body) VALUES(?,?,?,?,?,?)', [randomUUID(), item.id, kind, recipient, subject, body]);
  }
}
