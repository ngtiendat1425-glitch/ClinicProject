import nodemailer from 'nodemailer';
import { start } from './inputs.js';

const REMINDER_WINDOW_MS = 24 * 60 * 60_000;
const isUpcoming = (appointment, now = Date.now()) => {
  const begins = start(appointment.date, appointment.time);
  return begins > now && begins <= now + REMINDER_WINDOW_MS;
};

export class AppointmentJobs {
  constructor(db, appointments, catalog, config, { transport } = {}) {
    this.db = db;
    this.appointments = appointments;
    this.catalog = catalog;
    this.config = config;
    const smtp = config.smtp ?? {};
    const secure = smtp.secure === true || smtp.port === 465;
    this.transport = transport ?? (smtp.host && smtp.from ? nodemailer.createTransport({
      host: smtp.host, port: smtp.port ?? (secure ? 465 : 587), secure, requireTLS: !secure,
      ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 5000, logger: false, debug: false,
    }) : null);
    this.currentTask = null;
    this.timer = null;
  }

  process() {
    if (this.currentTask) return Promise.resolve({ skipped: true });
    this.currentTask = this.run().finally(() => { this.currentTask = null; });
    return this.currentTask;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.process().catch(() => { console.warn('Appointment background task failed; it will retry.'); });
    }, this.config.jobsDelayMs ?? 60_000);
    this.timer.unref();
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.currentTask;
  }

  async run() {
    const result = { reminders: 0, sent: 0, failed: 0 };
    await this.db.run('DELETE FROM access_tokens WHERE expires_at<=?', [Date.now()]);
    for (const doctor of await this.catalog.doctors()) await this.db.transaction(async () => {
      await this.db.get('SELECT id FROM doctor_locks WHERE id=? FOR UPDATE', [doctor.id]);
      await this.appointments.expireDoctor(doctor.id);
    });
    const now = Date.now();
    const reminders = await this.db.all("SELECT a.id FROM appointments a WHERE a.status='confirmed' AND a.starts_at>? AND a.starts_at<=? AND NOT EXISTS (SELECT 1 FROM email_outbox e WHERE e.appointment_id=a.id AND e.kind='reminder')", [now, now + REMINDER_WINDOW_MS]);
    for (const row of reminders) await this.db.transaction(async () => {
      const appointment = await this.appointments.lockAppointment(row.id);
      // A reschedule can happen between selecting the candidate and taking the lock.
      if (appointment.status !== 'confirmed' || !isUpcoming(appointment)) return;
      await this.appointments.queueEmail(appointment, 'reminder', 'Nhắc lịch khám nha khoa trong 24 giờ',
        `Bạn có lịch khám nha khoa lúc ${appointment.time}, ngày ${appointment.date}. Vui lòng đến trước giờ hẹn 10 phút.`);
      result.reminders += 1;
    });
    if (!this.transport || !this.config.smtp?.from) return result;
    const emails = await this.db.all('SELECT id FROM email_outbox WHERE sent_at IS NULL AND next_attempt_at<=? ORDER BY next_attempt_at LIMIT 30', [now]);
    for (const email of emails) await this.db.transaction(async () => {
      const reference = await this.db.get('SELECT appointment_id FROM email_outbox WHERE id=?', [email.id]);
      if (!reference) return;
      // Preserve doctor -> appointment -> outbox lock order used by cancellation and rescheduling.
      const appointment = await this.appointments.lockAppointment(reference.appointment_id);
      const row = await this.db.get('SELECT recipient,subject,body,attempts,sent_at,appointment_id,kind,next_attempt_at FROM email_outbox WHERE id=? FOR UPDATE', [email.id]);
      if (!row || row.sent_at || Number(row.next_attempt_at) > Date.now()) return;
      if (['cancelled', 'expired', 'completed'].includes(appointment.status)
        || (row.kind === 'reminder' && (appointment.status !== 'confirmed' || !isUpcoming(appointment)))) {
        await this.db.run('DELETE FROM email_outbox WHERE id=?', [email.id]);
        return;
      }
      const attempts = Number(row.attempts);
      try {
        await this.transport.sendMail({ from: this.config.smtp.from, to: row.recipient, subject: row.subject, text: row.body });
      } catch {
        const delay = Math.min(3_600_000, 60_000 * 2 ** Math.min(attempts, 6));
        await this.db.run('UPDATE email_outbox SET attempts=?,next_attempt_at=? WHERE id=?', [attempts + 1, Date.now() + delay, email.id]);
        result.failed += 1;
        return;
      }
      await this.db.run('UPDATE email_outbox SET sent_at=?,attempts=? WHERE id=?', [new Date().toISOString(), attempts + 1, email.id]);
      result.sent += 1;
    });
    return result;
  }
}
