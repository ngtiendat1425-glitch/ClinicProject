import { isValidDate } from '../data/date';
import type { Doctor } from '../data/types';
import { parseAppointment } from '../services/contracts';
import type { ClinicStats, DentalService, Invoice, StaffAppointment, Treatment, WorkSchedule } from './types';

const invalid = (): never => { throw new Error('Dữ liệu phòng khám từ máy chủ không hợp lệ. Vui lòng tải lại.'); };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 10000): value is string => typeof value === 'string' && value.length <= max;
const id = (value: unknown): value is string => text(value, 100) && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value);
const money = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
const integer = (value: unknown, max = 1e9): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
const timestamp = (value: unknown): value is string => text(value, 50) && Number.isFinite(Date.parse(value));
const date = (value: unknown): value is string => text(value, 10) && isValidDate(value);
const time = (value: unknown): value is string => text(value, 5) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

function list<T>(value: unknown, check: (item: unknown) => boolean): T[] {
  if (!Array.isArray(value) || value.length > 20000 || !value.every(check)) return invalid();
  const ids = value.map(item => (item as Record<string, unknown>).id);
  if (new Set(ids).size !== ids.length) return invalid();
  return value as T[];
}

export function parseStaffAppointments(value: unknown): StaffAppointment[] {
  return list(value, item => {
    if (!record(item) || !id(item.patientId) || !text(item.patientName, 150) || !text(item.patientPhone, 30)
      || (item.serviceId !== undefined && !id(item.serviceId)) || (item.checkedInAt !== undefined && !timestamp(item.checkedInAt))) return false;
    parseAppointment(item);
    return true;
  });
}
export function parseStaffServices(value: unknown): DentalService[] {
  return list(value, item => record(item) && id(item.id) && text(item.name, 200) && text(item.category, 100) && money(item.price)
    && integer(item.durationMinutes, 240) && item.durationMinutes > 0 && typeof item.active === 'boolean');
}
export function parseStaffDoctors(value: unknown): Doctor[] {
  return list(value, item => record(item) && id(item.id) && ['name', 'title', 'specialty', 'initials', 'color', 'bio'].every(key => text(item[key]))
    && money(item.fee) && integer(item.experience, 100) && integer(item.reviewCount) && integer(item.durationMinutes, 240) && item.durationMinutes > 0
    && typeof item.rating === 'number' && Number.isFinite(item.rating) && item.rating >= 0 && item.rating <= 5
    && ['education', 'languages'].every(key => Array.isArray(item[key]) && item[key].length <= 100 && item[key].every((entry: unknown) => text(entry, 500)))
    && (item.supportsOnline === undefined || typeof item.supportsOnline === 'boolean'));
}
export function parseStaffTreatments(value: unknown): Treatment[] {
  return list(value, item => record(item) && ['id', 'appointmentId', 'patientId', 'doctorId'].every(key => id(item[key]))
    && text(item.patientName, 150) && text(item.diagnosis, 3000) && text(item.toothNumbers, 200) && text(item.notes, 5000) && text(item.followUp, 500)
    && timestamp(item.createdAt) && Array.isArray(item.serviceIds) && item.serviceIds.length > 0 && item.serviceIds.length <= 100
    && item.serviceIds.every(id) && new Set(item.serviceIds).size === item.serviceIds.length
    && (item.serviceQuantities === undefined || (record(item.serviceQuantities)
      && Object.entries(item.serviceQuantities).every(([key, count]) => (item.serviceIds as string[]).includes(key) && integer(count, 100) && count > 0))));
}
export function parseBillingLines(value: unknown): Invoice['items'] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100 || !value.every(line => record(line)
    && id(line.serviceId) && text(line.name, 200) && integer(line.quantity, 10000) && line.quantity > 0 && money(line.unitPrice))) return invalid();
  return value as Invoice['items'];
}
export function parseStaffInvoices(value: unknown): Invoice[] {
  return list(value, item => {
    if (!record(item) || !id(item.id) || !id(item.appointmentId) || !text(item.patientName, 150) || !['unpaid', 'paid'].includes(item.status as string)
      || !timestamp(item.createdAt) || (item.paidAt !== undefined && !timestamp(item.paidAt)) || !money(item.total)
      || !Array.isArray(item.items) || item.items.length < 1 || item.items.length > 100) return false;
    if (!item.items.every(line => record(line) && id(line.serviceId) && text(line.name, 200) && integer(line.quantity, 10000) && line.quantity > 0 && money(line.unitPrice))) return false;
    const sum = item.items.reduce((total, line) => total + line.quantity * line.unitPrice, 0);
    return Number.isSafeInteger(sum) && sum === item.total;
  });
}
export function parseStaffSchedules(value: unknown): WorkSchedule[] {
  return list(value, item => record(item) && id(item.id) && id(item.doctorId) && date(item.date) && time(item.startTime) && time(item.endTime) && item.startTime < item.endTime);
}
export function parseStaffStats(value: unknown): ClinicStats | null {
  if (value === null) return null;
  if (!record(value) || !['visits', 'pendingAppointments', 'unpaidInvoices'].every(key => integer(value[key])) || !money(value.revenue)
    || !Array.isArray(value.popularServices) || value.popularServices.length > 1000
    || !value.popularServices.every(item => record(item) && text(item.name, 200) && integer(item.count))) return invalid();
  return value as ClinicStats;
}
