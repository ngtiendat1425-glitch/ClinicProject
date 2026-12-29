import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ApiError, bad, missing } from './errors.js';
import { text, optional, date, minutes, start, today } from './inputs.js';

export const addDays = (value, amount) => new Date(Date.parse(`${value}T12:00:00Z`) + amount * 86400000).toISOString().slice(0, 10);

function integer(body, field, min, max) {
  const value = body[field];
  if (!Number.isSafeInteger(value) || value < min || value > max) throw bad(`Giá trị chưa hợp lệ: ${field}`);
  return value;
}

export class CatalogService {
  constructor(db, auth, config) {
    this.db = db;
    this.auth = auth;
    this.config = config;
    this.groups = [];
  }

  async init() {
    const load = async name => JSON.parse(await readFile(join(this.config.catalogPath, `${name}.json`), 'utf8'));
    const [doctors, groups, services] = await Promise.all([load('doctors'), load('departments'), load('services')]);
    this.groups = groups;
    const currentDate = today();
    await this.db.transaction(async () => {
      for (const doctor of doctors) {
        if (!await this.db.get('SELECT id FROM doctor_locks WHERE id=?', [doctor.id])) await this.db.run('INSERT INTO doctor_locks(id) VALUES(?)', [doctor.id]);
        if (!await this.db.get('SELECT id FROM dental_doctors WHERE id=?', [doctor.id])) await this.db.run('INSERT INTO dental_doctors(id,doctor_json) VALUES(?,?)', [doctor.id, JSON.stringify(doctor)]);
      }
      for (const service of services) {
        if (!await this.db.get('SELECT id FROM dental_services WHERE id=?', [service.id])) await this.insertService(service.id, service);
      }
      // Persist each default shift once; staff edits and existing schedules survive restarts.
      for (const doctor of doctors) {
        await this.db.get('SELECT id FROM doctor_locks WHERE id=? FOR UPDATE', [doctor.id]);
        const overrides = new Set((await this.db.all('SELECT work_date FROM schedule_day_overrides WHERE doctor_id=?', [doctor.id])).map(row => row.work_date));
        for (let offset = 0; offset < 90; offset++) {
          const workDate = addDays(currentDate, offset);
          if (overrides.has(workDate) || new Date(`${workDate}T12:00:00Z`).getUTCDay() === 0) continue;
          for (const [from, to] of [['08:30', '11:30'], ['13:30', '16:30']]) {
            if (!await this.db.get('SELECT id FROM work_schedules WHERE doctor_id=? AND work_date=? AND start_time<? AND end_time>?', [doctor.id, workDate, to, from])) {
              await this.db.run('INSERT INTO work_schedules(id,doctor_id,work_date,start_time,end_time) VALUES(?,?,?,?,?)', [randomUUID(), doctor.id, workDate, from, to]);
            }
          }
        }
      }
    });
  }

  async doctors() {
    return (await this.db.all('SELECT doctor_json FROM dental_doctors ORDER BY id')).map(row => this.doctorData(row));
  }

  doctorData(row) {
    const doctor = JSON.parse(row.doctor_json);
    doctor.departmentIds ??= this.groups.filter(group => group.doctorIds.includes(doctor.id)).map(group => group.id);
    return doctor;
  }

  async departments() {
    const doctors = await this.doctors();
    return this.groups.map(group => ({
      ...group,
      doctorIds: doctors.filter(doctor => doctor.departmentIds.includes(group.id)).map(doctor => doctor.id),
    }));
  }

  async doctor(id) {
    const row = await this.db.get('SELECT doctor_json FROM dental_doctors WHERE id=?', [id]);
    if (!row) throw missing();
    return this.doctorData(row);
  }

  serviceData(row) {
    return { id: row.id, name: row.name, category: row.category, price: Number(row.price), durationMinutes: Number(row.duration_minutes), active: Boolean(row.active) };
  }

  async services(includeInactive = false) {
    return (await this.db.all(`SELECT id,name,category,price,duration_minutes,active FROM dental_services${includeInactive ? '' : ' WHERE active=TRUE'} ORDER BY id`)).map(row => this.serviceData(row));
  }

  async service(id) {
    const row = await this.db.get('SELECT id,name,category,price,duration_minutes,active FROM dental_services WHERE id=?', [id]);
    if (!row) throw missing();
    return this.serviceData(row);
  }

  async insertService(id, item) {
    await this.db.run('INSERT INTO dental_services(id,name,category,price,duration_minutes,active) VALUES(?,?,?,?,?,?)', [id, item.name, item.category, item.price, item.durationMinutes, item.active === false ? 0 : 1]);
  }

  async staffServices(actor) { await this.auth.requireRole(actor, 'admin'); return this.services(true); }

  async saveService(actor, id, body) {
    await this.auth.requireRole(actor, 'admin');
    const item = { name: text(body, 'name', 2, 160), category: text(body, 'category', 2, 80), price: integer(body, 'price', 0, 1000000000), durationMinutes: integer(body, 'durationMinutes', 5, 240), active: body.active ?? true };
    if (!this.groups.some(group => group.id === item.category)) throw bad('Nhóm dịch vụ không tồn tại.');
    if (item.durationMinutes % 5 !== 0) throw bad('Thời lượng dịch vụ phải là bội số của 5 phút.');
    if (typeof item.active !== 'boolean') throw bad('Trạng thái dịch vụ không hợp lệ.');
    return this.db.transaction(async () => {
      if (!id) { id = randomUUID(); await this.insertService(id, item); }
      else {
        await this.service(id);
        await this.db.run('UPDATE dental_services SET name=?,category=?,price=?,duration_minutes=?,active=? WHERE id=?', [item.name, item.category, item.price, item.durationMinutes, item.active ? 1 : 0, id]);
      }
      return this.service(id);
    });
  }

  async schedulesFor(doctorId, workDate) {
    let sql = 'SELECT id,doctor_id,work_date,start_time,end_time FROM work_schedules WHERE 1=1';
    const args = [];
    if (doctorId) { sql += ' AND doctor_id=?'; args.push(doctorId); }
    if (workDate) { sql += ' AND work_date=?'; args.push(workDate); }
    return (await this.db.all(`${sql} ORDER BY work_date,doctor_id,start_time`, args)).map(row => ({ id: row.id, doctorId: row.doctor_id, date: row.work_date, startTime: row.start_time, endTime: row.end_time }));
  }

  async schedules(actor) { await this.auth.requireRole(actor, 'admin'); return this.schedulesFor(); }

  async addSchedule(actor, body, scheduleId) {
    await this.auth.requireRole(actor, 'admin');
    const doctorId = text(body, 'doctorId', 1, 36);
    const workDate = date(text(body, 'date', 10, 10));
    const from = text(body, 'startTime', 5, 5), to = text(body, 'endTime', 5, 5);
    const fromMinutes = minutes(from), toMinutes = minutes(to);
    if (fromMinutes >= toMinutes || fromMinutes % 5 !== 0 || toMinutes % 5 !== 0) throw bad('Ca làm việc cần giờ kết thúc sau giờ bắt đầu, theo bước 5 phút.');
    if (start(workDate, from) <= Date.now()) throw bad('Giờ bắt đầu ca phải ở trong tương lai.');
    return this.db.transaction(async () => {
      if (!await this.db.get('SELECT id FROM doctor_locks WHERE id=? FOR UPDATE', [doctorId])) throw missing();
      const shifts = await this.schedulesFor(doctorId, workDate);
      const previous = shifts.find(item => item.id === scheduleId);
      if (scheduleId && !previous) throw missing();
      if (shifts.some(item => item.id !== scheduleId && fromMinutes < minutes(item.endTime) && toMinutes > minutes(item.startTime))) throw new ApiError(409, 'Ca làm việc bị trùng.');
      const id = scheduleId ?? randomUUID();
      await this.recordScheduleOverride(doctorId, workDate);
      if (previous) {
        await this.ensureScheduleEditable(previous, { from, to });
        await this.db.run('UPDATE work_schedules SET start_time=?,end_time=? WHERE id=?', [from, to, id]);
      } else {
        await this.db.run('INSERT INTO work_schedules(id,doctor_id,work_date,start_time,end_time) VALUES(?,?,?,?,?)', [id, doctorId, workDate, from, to]);
      }
      return { id, doctorId, date: workDate, startTime: from, endTime: to };
    });
  }

  async recordScheduleOverride(doctorId, workDate) {
    if (!await this.db.get('SELECT doctor_id FROM schedule_day_overrides WHERE doctor_id=? AND work_date=?', [doctorId, workDate])) {
      await this.db.run('INSERT INTO schedule_day_overrides(doctor_id,work_date) VALUES(?,?)', [doctorId, workDate]);
    }
  }

  async ensureScheduleEditable(previous, next) {
    const now = Date.now();
    const from = start(previous.date, previous.startTime), to = start(previous.date, previous.endTime);
    if (from <= now) throw bad('Chỉ điều chỉnh được ca chưa bắt đầu.');
    const active = await this.db.all("SELECT id,starts_at,ends_at FROM appointments WHERE doctor_id=? AND starts_at<? AND ends_at>? AND (status='confirmed' OR (status='pending' AND hold_expires_at>?))", [previous.doctorId, to, from, now]);
    const affected = next ? active.filter(item => Number(item.starts_at) < start(previous.date, next.from) || Number(item.ends_at) > start(previous.date, next.to)) : active;
    if (affected.length) throw new ApiError(409, `Ca có ${affected.length} lịch cần điều phối trước khi thay đổi. Mã lịch: ${affected.slice(0, 3).map(item => item.id).join(', ')}.`);
  }

  async removeSchedule(actor, id) {
    await this.auth.requireRole(actor, 'admin');
    return this.db.transaction(async () => {
      const row = await this.db.get('SELECT doctor_id,work_date FROM work_schedules WHERE id=?', [id]);
      if (!row) throw missing();
      await this.db.get('SELECT id FROM doctor_locks WHERE id=? FOR UPDATE', [row.doctor_id]);
      const previous = (await this.schedulesFor(row.doctor_id, row.work_date)).find(item => item.id === id);
      if (!previous) throw missing();
      await this.ensureScheduleEditable(previous);
      await this.recordScheduleOverride(row.doctor_id, row.work_date);
      await this.db.run('DELETE FROM work_schedules WHERE id=?', [id]);
    });
  }

  async updateDoctor(actor, id, body) {
    await this.auth.requireRole(actor, 'admin');
    return this.db.transaction(async () => {
      if (id) await this.db.get('SELECT id FROM doctor_locks WHERE id=? FOR UPDATE', [id]);
      const doctor = id ? await this.doctor(id) : {
        id: randomUUID(), rating: 0, reviewCount: 0, experience: 0, color: '#087E70', bio: '', fee: 0, durationMinutes: 30, education: [], languages: ['Tiếng Việt'], supportsOnline: false,
      };
      for (const field of ['name', 'specialty', 'title']) if (Object.hasOwn(body, field)) doctor[field] = text(body, field, 2, 160);
      if (Object.hasOwn(body, 'bio')) doctor.bio = optional(body, 'bio', 2000);
      if (!doctor.name || !doctor.specialty || !doctor.title) throw bad('Vui lòng nhập tên, chức danh và chuyên môn.');
      doctor.initials = doctor.name.split(/\s+/).slice(-2).map(word => [...word][0]).join('').toUpperCase();
      if (Object.hasOwn(body, 'fee')) doctor.fee = integer(body, 'fee', 0, 1000000000);
      if (Object.hasOwn(body, 'experience')) doctor.experience = integer(body, 'experience', 0, 70);
      if (!id || Object.hasOwn(body, 'departmentIds')) {
        const groups = body.departmentIds;
        if (!Array.isArray(groups) || !groups.length || new Set(groups).size !== groups.length
          || groups.some(groupId => !this.groups.some(group => group.id === groupId))) throw bad('Vui lòng chọn ít nhất một nhóm dịch vụ hợp lệ.');
        doctor.departmentIds = groups;
      }
      if (id) await this.db.run('UPDATE dental_doctors SET doctor_json=? WHERE id=?', [JSON.stringify(doctor), id]);
      else {
        await this.db.run('INSERT INTO doctor_locks(id) VALUES(?)', [doctor.id]);
        await this.db.run('INSERT INTO dental_doctors(id,doctor_json) VALUES(?,?)', [doctor.id, JSON.stringify(doctor)]);
      }
      return doctor;
    });
  }
}
