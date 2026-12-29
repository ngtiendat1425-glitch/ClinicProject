import { randomUUID } from 'node:crypto';
import { ApiError, bad, missing } from './errors.js';
import { date, optional, start, text } from './inputs.js';
import { addDays } from './catalog.js';

/** Staff workflows share the same transaction connection as appointment locks. */
export class StaffService {
  constructor(db, auth, appointments, catalog, config = {}) {
    this.db = db;
    this.auth = auth;
    this.appointments = appointments;
    this.catalog = catalog;
    this.config = config;
  }

  async treatments(actor) {
    const account = await this.auth.requireRole(actor, 'doctor', 'admin');
    if (account.role === 'doctor' && !account.doctorId) {
      throw new ApiError(403, 'Tài khoản chưa được gắn với bác sĩ.');
    }
    return this.db.transaction(async () => {
      const rows = account.role === 'doctor'
        ? await this.db.all('SELECT id FROM treatments WHERE doctor_id=? ORDER BY created_at DESC', [account.doctorId])
        : await this.db.all('SELECT id FROM treatments ORDER BY created_at DESC');
      const result = [];
      for (const row of rows) {
        result.push(await this.treatment(row.id));
        await this.auditRecord(actor, row.id, 'view');
      }
      return result;
    });
  }

  async saveTreatment(actor, treatmentId, body) {
    const account = await this.auth.requireRole(actor, 'doctor', 'admin');
    const appointmentId = text(body, 'appointmentId', 1, 36);
    const diagnosis = text(body, 'diagnosis', 3, 2000);
    const toothNumbers = optional(body, 'toothNumbers', 200);
    const notes = optional(body, 'notes', 4000);
    const followUp = optional(body, 'followUp', 500);
    if (!Array.isArray(body.serviceIds) || !body.serviceIds.length || body.serviceIds.length > 30
      || body.serviceIds.some(id => typeof id !== 'string' || !id.length || id.length > 36)
      || new Set(body.serviceIds).size !== body.serviceIds.length) {
      throw bad('Vui lòng chọn từ 1 đến 30 dịch vụ đã thực hiện, không trùng lặp.');
    }
    const serviceIds = [...body.serviceIds];
    const quantities = body.serviceQuantities === undefined ? {} : body.serviceQuantities;
    if (!quantities || typeof quantities !== 'object' || Array.isArray(quantities)
      || Object.entries(quantities).some(([id, count]) => !serviceIds.includes(id) || !Number.isInteger(count) || count < 1 || count > 100)) {
      throw bad('Số lượng dịch vụ phải là số nguyên từ 1 đến 100.');
    }

    return this.db.transaction(async () => {
      const appointment = await this.appointments.lockAppointment(appointmentId);
      if (account.role === 'doctor' && (!account.doctorId || appointment.doctorId !== account.doctorId)) {
        throw new ApiError(403, 'Chỉ bác sĩ phụ trách được cập nhật hồ sơ này.');
      }
      let savedId = treatmentId;
      let previousLines = [];
      if (!savedId) {
        if (appointment.status !== 'confirmed' || !appointment.checkedInAt) {
          throw bad('Khách cần được xác nhận và tiếp đón trước khi ghi phiếu điều trị.');
        }
        if (start(appointment.date, appointment.time) > Date.now()) {
          throw bad('Chưa đến thời gian khám của lịch hẹn.');
        }
        savedId = randomUUID();
        await this.db.run(
          'INSERT INTO treatments(id,appointment_id,doctor_id,diagnosis,tooth_numbers,notes,follow_up,created_at) VALUES(?,?,?,?,?,?,?,?)',
          [savedId, appointmentId, appointment.doctorId, diagnosis, toothNumbers, notes, followUp, new Date().toISOString()],
        );
        appointment.status = 'completed';
        delete appointment.holdExpiresAt;
        await this.appointments.save(appointment);
        await this.db.run('DELETE FROM appointment_slots WHERE appointment_id=?', [appointmentId]);
      } else {
        const previous = await this.treatment(savedId);
        if (previous.appointmentId !== appointmentId) throw bad('Không được thay lịch hẹn của phiếu điều trị.');
        if (await this.db.get('SELECT id FROM invoices WHERE appointment_id=?', [appointmentId])) {
          throw new ApiError(409, 'Phiếu đã lập hóa đơn, không thể thay đổi dịch vụ.');
        }
        previousLines = await this.billingLines(savedId);
        await this.db.run('UPDATE treatments SET diagnosis=?,tooth_numbers=?,notes=?,follow_up=? WHERE id=?',
          [diagnosis, toothNumbers, notes, followUp, savedId]);
        await this.db.run('DELETE FROM treatment_services WHERE treatment_id=?', [savedId]);
      }
      for (const id of serviceIds) {
        const saved = previousLines.find(line => line.serviceId === id);
        const service = saved ?? await this.catalog.service(id);
        await this.db.run('INSERT INTO treatment_services(treatment_id,service_id) VALUES(?,?)', [savedId, id]);
        await this.db.run('INSERT INTO treatment_service_terms(treatment_id,service_id,service_name,quantity,unit_price) VALUES(?,?,?,?,?)',
          [savedId, id, service.name, quantities[id] ?? saved?.quantity ?? 1, saved?.unitPrice ?? service.price]);
      }
      await this.auditRecord(actor, savedId, 'write');
      return this.treatment(savedId);
    });
  }

  async treatment(id) {
    const row = await this.db.get(
      'SELECT t.id,t.appointment_id,t.doctor_id,t.diagnosis,t.tooth_numbers,t.notes,t.follow_up,t.created_at,a.account_id,p.patient_json FROM treatments t JOIN appointments a ON a.id=t.appointment_id JOIN patient_accounts p ON p.id=a.account_id WHERE t.id=?',
      [id],
    );
    if (!row) throw missing();
    const patient = parseJson(row.patient_json);
    const lines = await this.billingLines(id);
    return {
      id: row.id,
      appointmentId: row.appointment_id,
      patientId: row.account_id,
      patientName: patient.name,
      doctorId: row.doctor_id,
      diagnosis: row.diagnosis,
      toothNumbers: row.tooth_numbers,
      notes: row.notes,
      followUp: row.follow_up,
      serviceIds: lines.map(line => line.serviceId),
      serviceQuantities: Object.fromEntries(lines.map(line => [line.serviceId, line.quantity])),
      createdAt: row.created_at,
    };
  }

  async billingLines(treatmentId) {
    const rows = await this.db.all(
      'SELECT ts.service_id,terms.service_name,terms.quantity,terms.unit_price FROM treatment_services ts LEFT JOIN treatment_service_terms terms ON terms.treatment_id=ts.treatment_id AND terms.service_id=ts.service_id WHERE ts.treatment_id=? ORDER BY ts.service_id',
      [treatmentId],
    );
    const items = [];
    for (const row of rows) {
      // V3 treatments had no snapshot. An existing invoice retains its own original lines.
      const legacyService = row.service_name === null ? await this.catalog.service(row.service_id) : null;
      items.push({ serviceId: row.service_id, name: legacyService?.name ?? row.service_name, quantity: Number(row.quantity ?? 1), unitPrice: Number(legacyService?.price ?? row.unit_price) });
    }
    return items;
  }

  async billingPreview(actor, appointmentId) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    return this.db.transaction(async () => {
      const treatment = await this.db.get('SELECT id FROM treatments WHERE appointment_id=?', [appointmentId]);
      if (!treatment) throw missing();
      const invoice = await this.db.get('SELECT id FROM invoices WHERE appointment_id=?', [appointmentId]);
      if (invoice) return (await this.invoice(invoice.id)).items;
      return this.billingLines(treatment.id);
    });
  }

  async invoices(actor) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    const rows = await this.db.all('SELECT id FROM invoices ORDER BY created_at DESC');
    const result = [];
    for (const row of rows) result.push(await this.invoice(row.id));
    return result;
  }

  async createInvoice(actor, body) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    const appointmentId = text(body, 'appointmentId', 1, 36);
    return this.db.transaction(async () => {
      const appointment = await this.appointments.lockAppointment(appointmentId);
      if (appointment.status !== 'completed') {
        throw bad('Chỉ lập hóa đơn sau khi bác sĩ hoàn tất phiếu điều trị.');
      }
      const treatment = await this.db.get('SELECT id FROM treatments WHERE appointment_id=?', [appointmentId]);
      if (!treatment) throw bad('Chưa có phiếu điều trị.');
      if (await this.db.get('SELECT id FROM invoices WHERE appointment_id=?', [appointmentId])) {
        throw new ApiError(409, 'Lịch hẹn đã có hóa đơn.');
      }
      const performed = await this.billingLines(treatment.id);
      if (!performed.length) throw bad('Phiếu điều trị chưa có dịch vụ đã thực hiện.');
      const id = randomUUID();
      await this.db.run('INSERT INTO invoices(id,appointment_id,status,created_at) VALUES(?,?,?,?)',
        [id, appointmentId, 'unpaid', new Date().toISOString()]);
      for (const line of performed) {
        await this.db.run('INSERT INTO invoice_items(invoice_id,service_id,service_name,quantity,unit_price) VALUES(?,?,?,?,?)',
          [id, line.serviceId, line.name, line.quantity, line.unitPrice]);
      }
      return this.invoice(id);
    });
  }

  async payInvoice(actor, id) {
    await this.auth.requireRole(actor, 'receptionist', 'admin');
    return this.db.transaction(async () => {
      const row = await this.db.get('SELECT status FROM invoices WHERE id=? FOR UPDATE', [id]);
      if (!row) throw missing();
      if (row.status === 'unpaid') {
        await this.db.run('UPDATE invoices SET status=?,paid_at=? WHERE id=?', ['paid', new Date().toISOString(), id]);
      } else if (row.status !== 'paid') {
        throw new ApiError(409, 'Trạng thái hóa đơn không phù hợp để thanh toán.');
      }
      return this.invoice(id);
    });
  }

  async invoice(id) {
    const row = await this.db.get(
      'SELECT i.id,i.appointment_id,i.status,i.created_at,i.paid_at,p.patient_json FROM invoices i JOIN appointments a ON a.id=i.appointment_id JOIN patient_accounts p ON p.id=a.account_id WHERE i.id=?',
      [id],
    );
    if (!row) throw missing();
    const lines = await this.db.all('SELECT service_id,service_name,quantity,unit_price FROM invoice_items WHERE invoice_id=? ORDER BY service_id', [id]);
    const items = lines.map(line => ({
      serviceId: line.service_id,
      name: line.service_name,
      quantity: Number(line.quantity),
      unitPrice: Number(line.unit_price),
    }));
    const total = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    if (!Number.isSafeInteger(total) || total < 0) throw new Error('Invalid stored invoice total');
    return {
      id: row.id,
      appointmentId: row.appointment_id,
      patientName: parseJson(row.patient_json).name,
      items,
      total,
      status: row.status,
      createdAt: row.created_at,
      ...(row.paid_at ? { paidAt: row.paid_at } : {}),
    };
  }

  async stats(actor, { from, to } = {}) {
    await this.auth.requireRole(actor, 'admin');
    const filtered = from !== undefined || to !== undefined;
    const startAt = filtered ? new Date(start(date(from), '00:00')).toISOString() : null;
    const endAt = filtered ? new Date(start(addDays(date(to), 1), '00:00')).toISOString() : null;
    if (filtered && from > to) throw bad('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
    const period = column => filtered ? ` AND ${column}>=? AND ${column}<?` : '';
    const args = filtered ? [startAt, endAt] : [];
    return this.db.transaction(async () => {
      const revenue = await this.db.get(`SELECT COALESCE(SUM(ii.quantity*ii.unit_price),0) AS value FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE i.status='paid'${period('i.paid_at')}`, args);
      const popular = await this.db.all(`SELECT ds.name,SUM(COALESCE(terms.quantity,1)) AS usage_count FROM treatment_services ts JOIN dental_services ds ON ds.id=ts.service_id JOIN treatments t ON t.id=ts.treatment_id LEFT JOIN treatment_service_terms terms ON terms.treatment_id=ts.treatment_id AND terms.service_id=ts.service_id WHERE 1=1${period('t.created_at')} GROUP BY ds.id,ds.name ORDER BY usage_count DESC,ds.name`, args);
      const visits = filtered
        ? await this.db.get(`SELECT COUNT(*) AS value FROM treatments t WHERE 1=1${period('t.created_at')}`, args)
        : await this.db.get("SELECT COUNT(*) AS value FROM appointments WHERE status='completed'");
      const pending = await this.db.get("SELECT COUNT(*) AS value FROM appointments WHERE status='pending' AND hold_expires_at>?", [Date.now()]);
      const unpaid = await this.db.get("SELECT COUNT(*) AS value FROM invoices WHERE status='unpaid'");
      return {
        visits: Number(visits.value),
        revenue: Number(revenue.value),
        popularServices: popular.map(item => ({ name: item.name, count: Number(item.usage_count) })),
        pendingAppointments: Number(pending.value),
        unpaidInvoices: Number(unpaid.value),
      };
    });
  }

  async audit(actor) {
    await this.auth.requireRole(actor, 'admin');
    const rows = await this.db.all('SELECT id,actor_id,treatment_id,action,occurred_at FROM record_audit ORDER BY occurred_at DESC');
    return rows.map(row => ({ id: row.id, actorId: row.actor_id, treatmentId: row.treatment_id, action: row.action, occurredAt: row.occurred_at }));
  }

  async auditRecord(actor, treatmentId, action) {
    await this.db.run('INSERT INTO record_audit(id,actor_id,treatment_id,action,occurred_at) VALUES(?,?,?,?,?)',
      [randomUUID(), actor, treatmentId, action, new Date().toISOString()]);
  }
}

function parseJson(value) {
  return typeof value === 'string' ? JSON.parse(value) : value;
}
