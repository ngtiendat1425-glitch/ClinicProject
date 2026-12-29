import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import { loadConfig } from './config.js';
import { openDatabase, migrateDatabase } from './db.js';
import { AuthService } from './auth.js';
import { CatalogService } from './catalog.js';
import { AppointmentService } from './appointments.js';
import { StaffService } from './staff.js';
import { FileService } from './files.js';
import { RecordService } from './records.js';
import { AppointmentJobs } from './jobs.js';
import { createOpenApi } from './openapi.js';
import { seedDemo } from './seed.js';
import { ApiError, bad, missing, problem } from './errors.js';

export async function createApp({ config = loadConfig(), db: providedDb, startJobs = false, transport } = {}) {
  const db = providedDb || await openDatabase(config);
  let jobs;
  try {
    await migrateDatabase(db, config);
    const auth = new AuthService(db, config);
    const catalog = new CatalogService(db, auth, config);
    await catalog.init();
    await auth.bootstrap();
    await seedDemo(db, auth, catalog, config);
    const appointments = new AppointmentService(db, auth, catalog, config);
    const staff = new StaffService(db, auth, appointments, catalog, config);
    const files = new FileService(db, config);
    await files.init();
    const records = new RecordService(db, files);
    jobs = new AppointmentJobs(db, appointments, catalog, config, { transport });
    const app = express();
    app.disable('x-powered-by');
    app.use((_req, res, next) => { res.set('X-Request-Id', randomUUID()); res.set('Cache-Control', 'no-store'); next(); });
    app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
    app.use(cors({ origin(origin, callback) { callback(origin && !config.corsOrigins.includes(origin) ? new ApiError(403, 'Nguồn truy cập không được cho phép.') : null, !origin || config.corsOrigins.includes(origin)); },
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'], allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'], exposedHeaders: ['X-Request-Id', 'Content-Disposition'], credentials: false, maxAge: 600 }));
    app.use(express.json({ limit: '5mb' }));
    const windows = new Map();
    app.use('/api/v1/auth', (req, res, next) => {
      if (req.method !== 'POST' || !['/login', '/register'].includes(req.path)) return next();
      const now = Date.now(), key = req.ip;
      if (windows.size >= 10000) for (const [ip, value] of windows) if (value.until <= now) windows.delete(ip);
      if (!windows.has(key) && windows.size >= 10000) { res.set('Retry-After', '60'); return next(new ApiError(429, 'Có quá nhiều yêu cầu đăng nhập. Vui lòng thử lại sau.')); }
      let window = windows.get(key);
      if (!window || window.until <= now) { window = { until: now + 60000, count: 0 }; windows.set(key, window); }
      if (++window.count > config.authRateLimit) { res.set('Retry-After', String(Math.ceil((window.until - now) / 1000))); return next(new ApiError(429, 'Có quá nhiều yêu cầu đăng nhập. Vui lòng thử lại sau.')); }
      next();
    });
    app.get('/actuator/health', async (_req, res) => { await db.get('SELECT 1 AS healthy'); res.json({ status: 'UP' }); });
    const api = express.Router();
    api.use(async (req, _res, next) => {
      const authorization = req.get('Authorization');
      if (authorization) {
        const account = authorization.startsWith('Bearer ') ? await auth.authenticate(authorization.slice(7)) : null;
        if (!account) throw new ApiError(401, 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.');
        req.actor = account.id;
      }
      next();
    });
    const handle = (status, operation) => async (req, res) => {
      const result = await operation(req);
      if (status === 204) res.status(204).end(); else res.status(status).json(result);
    };
    api.post('/auth/register', handle(201, req => auth.register(req.body)));
    api.post('/auth/login', handle(200, req => auth.login(req.body)));
    api.get('/doctors', handle(200, () => catalog.doctors()));
    api.get('/departments', handle(200, () => catalog.departments()));
    api.get('/services', handle(200, () => catalog.services()));
    api.get('/openapi.json', handle(200, () => createOpenApi()));
    api.use((req, _res, next) => { if (!req.actor) throw new ApiError(401, 'Vui lòng đăng nhập để tiếp tục.'); next(); });
    api.get('/auth/me', handle(200, req => auth.account(req.actor)));
    api.post('/auth/logout', handle(204, req => auth.logout(req.get('Authorization').slice(7))));
    api.put('/profile', handle(200, req => auth.updatePatient(req.actor, req.body)));
    api.get('/doctors/:id/availability', handle(200, req => appointments.availability(req.actor, req.params.id, req.query.date, req.query.service || 'in-person', req.query.serviceId)));
    api.get('/appointments', handle(200, req => appointments.appointments(req.actor)));
    api.post('/appointments', handle(201, req => appointments.book(req.actor, req.body, req.get('Idempotency-Key'))));
    api.post('/appointments/:id/cancel', handle(200, req => appointments.cancel(req.actor, req.params.id, req.body, false)));
    api.get('/notifications', handle(200, req => appointments.notifications(req.actor)));
    api.post('/notifications/read-all', handle(204, req => appointments.readNotifications(req.actor, null)));
    api.post('/notifications/:id/read', handle(204, req => appointments.readNotifications(req.actor, req.params.id)));
    api.get('/staff/appointments', handle(200, req => appointments.staffAppointments(req.actor, req.query.date)));
    api.post('/staff/appointments/:id/confirm', handle(200, req => appointments.confirm(req.actor, req.params.id)));
    api.post('/staff/appointments/:id/check-in', handle(200, req => appointments.checkIn(req.actor, req.params.id)));
    api.post('/staff/appointments/:id/cancel', handle(200, req => appointments.cancel(req.actor, req.params.id, req.body, true)));
    api.post('/staff/appointments/:id/reschedule', handle(200, req => appointments.reschedule(req.actor, req.params.id, req.body)));
    api.get('/staff/treatments', handle(200, req => staff.treatments(req.actor)));
    api.post('/staff/treatments', handle(201, req => staff.saveTreatment(req.actor, null, req.body)));
    api.put('/staff/treatments/:id', handle(200, req => staff.saveTreatment(req.actor, req.params.id, req.body)));
    api.get('/staff/appointments/:id/billing', handle(200, req => staff.billingPreview(req.actor, req.params.id)));
    api.get('/staff/invoices', handle(200, req => staff.invoices(req.actor)));
    api.post('/staff/invoices', handle(201, req => staff.createInvoice(req.actor, req.body)));
    api.post('/staff/invoices/:id/pay', handle(200, req => staff.payInvoice(req.actor, req.params.id)));
    api.get('/staff/stats', handle(200, req => staff.stats(req.actor, req.query)));
    api.get('/staff/audit', handle(200, req => staff.audit(req.actor)));
    api.get('/staff/services', handle(200, req => catalog.staffServices(req.actor)));
    api.post('/staff/services', handle(201, req => catalog.saveService(req.actor, null, req.body)));
    api.put('/staff/services/:id', handle(200, req => catalog.saveService(req.actor, req.params.id, req.body)));
    api.post('/staff/doctors', handle(201, req => catalog.updateDoctor(req.actor, null, req.body)));
    api.put('/staff/doctors/:id', handle(200, req => catalog.updateDoctor(req.actor, req.params.id, req.body)));
    api.get('/staff/schedules', handle(200, req => catalog.schedules(req.actor)));
    api.post('/staff/schedules', handle(201, req => catalog.addSchedule(req.actor, req.body)));
    api.put('/staff/schedules/:id', handle(200, req => catalog.addSchedule(req.actor, req.body, req.params.id)));
    api.delete('/staff/schedules/:id', handle(204, req => catalog.removeSchedule(req.actor, req.params.id)));
    api.post('/staff/accounts', handle(201, req => auth.createStaff(req.actor, req.body, catalog)));
    api.get('/insurance', handle(200, req => records.insurance(req.actor)));
    api.put('/insurance', handle(200, req => records.saveInsurance(req.actor, req.body)));
    api.delete('/insurance', handle(204, req => records.deleteInsurance(req.actor)));
    api.get('/certificates', handle(200, req => records.certificates(req.actor)));
    api.post('/certificates', handle(201, req => records.addCertificate(req.actor, req.body)));
    api.delete('/certificates/:id', handle(204, req => records.deleteCertificate(req.actor, req.params.id)));
    api.post('/attachments', handle(201, req => files.upload(req.actor, req.body)));
    const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 0, parts: 1 } });
    api.post('/files', upload.single('file'), handle(201, req => {
      if (!req.file) throw bad('Vui lòng chọn tệp đính kèm.');
      return files.uploadMultipart(req.actor, { name: req.file.originalname, mimeType: req.file.mimetype, bytes: req.file.buffer });
    }));
    const download = async (req, res) => {
      const result = await files.download(req.actor, req.params.id);
      res.type(result.mimeType).set('Content-Length', String(result.bytes.length))
        .set('Content-Disposition', `attachment; filename="document"; filename*=UTF-8''${encodeURIComponent(result.name).replace(/['()*]/g, value => `%${value.charCodeAt(0).toString(16).toUpperCase()}`)}`).send(result.bytes);
    };
    api.get('/files/:id', download); api.get('/attachments/:id', download);
    api.delete('/files/:id', handle(204, req => files.deleteOrphan(req.actor, req.params.id)));
    api.delete('/attachments/:id', handle(204, req => files.deleteOrphan(req.actor, req.params.id)));
    app.use('/api/v1', api);
    app.use(() => { throw missing(); });
    app.use((error, _req, res, _next) => { const body = problem(error, res.get('X-Request-Id')); res.status(body.status).type('application/problem+json').json({ type: 'about:blank', title: 'Yêu cầu không thành công', ...body }); });
    if (startJobs) jobs.start();
    return { app, db, auth, catalog, appointments, staff, files, records, jobs, config,
      async close() { await jobs.stop(); if (!providedDb) await db.close(); } };
  } catch (error) { await jobs?.stop(); if (!providedDb) await db.close(); throw error; }
}
