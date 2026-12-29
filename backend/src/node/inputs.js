import { bad } from './errors.js';

export function text(body, key, min, max) {
  if (!body || typeof body[key] !== 'string') throw bad(`Thiếu hoặc sai trường dữ liệu: ${key}`);
  const value = body[key].trim();
  if (value.length < min || value.length > max) throw bad(`Độ dài trường dữ liệu chưa hợp lệ: ${key}`);
  return value;
}
export function optional(body, key, max) { return body?.[key] == null ? '' : text(body, key, 0, max); }
export function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad('Ngày cần theo định dạng YYYY-MM-DD.');
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) throw bad('Ngày chưa hợp lệ.');
  return value;
}
export function today(now = Date.now()) { return new Date(now + 7 * 3600000).toISOString().slice(0, 10); }
export function minutes(time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad('Giờ cần theo định dạng HH:mm.');
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
export function start(day, time) { date(day); minutes(time); return Date.parse(`${day}T${time}:00+07:00`); }
export function phone(value) {
  const clean = value.replace(/[\s.-]/g, '').replace(/^\+84(?=\d{9}$)/, '0');
  if (!/^0\d{9}$/.test(clean)) throw bad('Số điện thoại chưa hợp lệ.');
  return clean;
}
export function email(value) {
  const clean = value.trim().toLowerCase();
  if (clean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw bad('Email chưa hợp lệ.');
  return clean;
}
export function password(body) {
  const value = body?.password;
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value, 'utf8') > 72) throw bad('Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte UTF-8.');
  return value;
}
export function patient(body) {
  const birthDate = date(text(body, 'birthDate', 10, 10));
  if (birthDate < '1900-01-01' || birthDate > today()) throw bad('Ngày sinh chưa hợp lệ.');
  const gender = text(body, 'gender', 1, 30);
  if (!['Nam', 'Nữ', 'Khác', 'Chưa cung cấp'].includes(gender)) throw bad('Giới tính chưa hợp lệ.');
  return { name: text(body, 'name', 2, 80), phone: phone(text(body, 'phone', 10, 25)), email: email(text(body, 'email', 3, 254)),
    birthDate, gender, address: optional(body, 'address', 300), allergies: optional(body, 'allergies', 500) };
}
