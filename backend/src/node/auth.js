import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ApiError, bad, missing } from './errors.js';
import * as inputs from './inputs.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const ROLES = ['patient', 'receptionist', 'doctor', 'admin'];
export class AuthService {
  constructor(db, config) { this.db = db; this.config = config; this.dummyHash = bcrypt.hashSync(randomUUID(), 12); }
  async account(id) {
    const row = await this.db.get('SELECT id,patient_json,role,doctor_id,created_at FROM patient_accounts WHERE id=?', [id]);
    if (!row) throw missing();
    if (!ROLES.includes(row.role)) throw new ApiError(403, 'Tài khoản chưa được cấp vai trò hợp lệ.');
    return { id: row.id, patient: JSON.parse(row.patient_json), role: row.role, ...(row.doctor_id ? { doctorId: row.doctor_id } : {}), createdAt: row.created_at };
  }
  async requireRole(id, ...roles) {
    const account = await this.account(typeof id === 'string' ? id : id?.id);
    if (!roles.includes(account.role)) throw new ApiError(403, 'Bạn không có quyền thực hiện thao tác này.');
    return account;
  }
  async createAccount({ name, phone, email, passwordHash, role = 'patient', doctorId = null, patient }) {
    if (!ROLES.includes(role)) throw bad('Vai trò chưa hợp lệ.');
    const id = randomUUID();
    const profile = patient || { name, phone, email, birthDate: '1990-01-01', gender: 'Chưa cung cấp', address: 'Thái Nguyên', allergies: 'Chưa khai báo' };
    await this.db.run('INSERT INTO patient_accounts(id,phone,email,password_hash,patient_json,created_at,role,doctor_id) VALUES(?,?,?,?,?,?,?,?)', [id, phone, email, passwordHash, JSON.stringify(profile), new Date().toISOString(), role, doctorId]);
    return id;
  }
  async response(id) {
    const account = await this.account(id);
    const token = jwt.sign({ role: account.role }, this.config.jwtSecret, { algorithm: 'HS256', subject: id, issuer: 'an-tam-dental', audience: 'clinic-mobile', expiresIn: this.config.tokenHours * 3600, jwtid: randomUUID() });
    const claims = jwt.decode(token);
    await this.db.run('INSERT INTO access_tokens(token_hash,account_id,expires_at) VALUES(?,?,?)', [digest(token), id, claims.exp * 1000]);
    return { token, account };
  }
  async register(body) {
    const password = inputs.password(body);
    if (body.confirmPassword !== password || body.acceptedTerms !== true) throw bad('Vui lòng xác nhận mật khẩu và điều khoản sử dụng.');
    const patient = inputs.patient({ ...body, gender: 'Chưa cung cấp', address: '', allergies: 'Chưa khai báo' });
    // Password hashing stays outside database locks.
    const passwordHash = await bcrypt.hash(password, 12);
    return this.db.transaction(async () => {
      if (await this.db.get('SELECT id FROM patient_accounts WHERE phone=? OR email=?', [patient.phone, patient.email])) throw new ApiError(409, 'Số điện thoại hoặc email đã được sử dụng.');
      const id = await this.createAccount({ ...patient, patient, passwordHash, role: 'patient' });
      return this.response(id);
    });
  }
  async login(body) {
    let identifier = inputs.text(body, 'identifier', 3, 254).toLowerCase();
    if (!identifier.includes('@')) identifier = inputs.phone(identifier);
    const password = body?.password;
    if (typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 72) throw new ApiError(401, 'Thông tin đăng nhập chưa chính xác.');
    const row = await this.db.get('SELECT id,password_hash FROM patient_accounts WHERE phone=? OR email=?', [identifier, identifier]);
    const matches = await bcrypt.compare(password, row?.password_hash || this.dummyHash);
    if (!row || !matches) throw new ApiError(401, 'Thông tin đăng nhập chưa chính xác.');
    return this.response(row.id);
  }
  async authenticate(token) {
    if (typeof token !== 'string' || token.length > 2048) return null;
    let claims;
    try { claims = jwt.verify(token, this.config.jwtSecret, { algorithms: ['HS256'], issuer: 'an-tam-dental', audience: 'clinic-mobile' }); }
    catch { return null; }
    if (!claims || typeof claims.sub !== 'string' || !/^[a-f0-9-]{36}$/i.test(claims.sub)) return null;
    const row = await this.db.get('SELECT account_id FROM access_tokens WHERE token_hash=? AND account_id=? AND expires_at>?', [digest(token), claims.sub, Date.now()]);
    return row ? this.account(row.account_id) : null;
  }
  async logout(token) { await this.db.run('DELETE FROM access_tokens WHERE token_hash=?', [digest(token)]); }
  async updatePatient(actor, body) {
    const profile = inputs.patient(body);
    await this.db.run('UPDATE patient_accounts SET phone=?,email=?,patient_json=? WHERE id=?', [profile.phone, profile.email, JSON.stringify(profile), actor]);
    return profile;
  }
  async createStaff(actor, body, catalog) {
    await this.requireRole(actor, 'admin');
    const role = inputs.text(body, 'role', 3, 20);
    if (!['receptionist', 'doctor', 'admin'].includes(role)) throw bad('Vai trò nhân viên chưa hợp lệ.');
    const doctorId = role === 'doctor' ? inputs.text(body, 'doctorId', 1, 36) : null;
    if (doctorId) await catalog.doctor(doctorId);
    const passwordHash = await bcrypt.hash(inputs.password(body), 12);
    const id = await this.createAccount({ name: inputs.text(body, 'name', 2, 80), phone: inputs.phone(inputs.text(body, 'phone', 10, 25)), email: inputs.email(inputs.text(body, 'email', 3, 254)), role, doctorId, passwordHash });
    return this.account(id);
  }
  async bootstrap() {
    const { adminEmail, adminPassword } = this.config;
    if (!adminEmail && !adminPassword) return;
    if (!adminEmail || !adminPassword) throw new Error('Configure both CLINIC_ADMIN_EMAIL and CLINIC_ADMIN_PASSWORD');
    inputs.password({ password: adminPassword });
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await this.db.transaction(async () => {
      if (await this.db.get("SELECT id FROM patient_accounts WHERE role='admin'")) return;
      await this.createAccount({ name: 'Quản trị Nha khoa An Tâm', phone: '0000000000', email: inputs.email(adminEmail), passwordHash, role: 'admin' });
    });
  }
}
