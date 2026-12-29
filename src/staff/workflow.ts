import { appointmentStart, isValidDate } from '../data/date';
import type { AppointmentAction, DentalService, InvoiceItem, StaffAppointment, TreatmentInput, WorkSchedule } from './types';

export function validateTreatment(input: TreatmentInput) {
  if (!input.appointmentId) return 'Vui lòng chọn lịch khám.';
  if (input.diagnosis.trim().length < 3 || input.diagnosis.length > 2000) return 'Chẩn đoán cần từ 3 đến 2.000 ký tự.';
  if (input.toothNumbers.length > 200 || input.notes.length > 4000 || input.followUp.length > 500) return 'Nội dung hồ sơ vượt quá độ dài cho phép.';
  if (!input.serviceIds.length || new Set(input.serviceIds).size !== input.serviceIds.length) return 'Chọn ít nhất một dịch vụ đã thực hiện, không chọn trùng.';
  if (Object.entries(input.serviceQuantities ?? {}).some(([id, count]) => !input.serviceIds.includes(id)
    || !Number.isInteger(count) || count < 1 || count > 100)) return 'Số lượng dịch vụ phải là số nguyên từ 1 đến 100.';
  return null;
}

export function validateService(input: Omit<DentalService, 'id'>) {
  if (input.name.trim().length < 2 || input.name.length > 150 || !input.category.trim() || input.category.length > 100) return 'Vui lòng nhập tên dịch vụ và nhóm dịch vụ hợp lệ.';
  if (!Number.isSafeInteger(input.price) || input.price < 0 || input.price > 100000000) return 'Đơn giá cần là số nguyên từ 0 đến 100.000.000đ.';
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 15 || input.durationMinutes > 240) return 'Thời lượng từ 15 đến 240 phút.';
  if (input.durationMinutes % 5 !== 0) return 'Thời lượng phải là bội số của 5 phút.';
  return null;
}

export function validateSchedule(input: Omit<WorkSchedule, 'id'>) {
  if (!input.doctorId || !isValidDate(input.date)) return 'Vui lòng chọn bác sĩ và ngày hợp lệ (YYYY-MM-DD).';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) || input.startTime >= input.endTime) return 'Giờ kết thúc phải sau giờ bắt đầu, định dạng HH:mm.';
  if (Number(input.startTime.slice(3)) % 5 !== 0 || Number(input.endTime.slice(3)) % 5 !== 0) return 'Giờ làm việc cần theo bước 5 phút.';
  return null;
}

/** Mirrors the demonstration workflow; the server independently enforces its rules. */
export function transitionAppointment(current: StaffAppointment, action: AppointmentAction, body: Record<string, string>, all: StaffAppointment[], now = Date.now()): StaffAppointment {
  if (!['pending', 'confirmed'].includes(current.status)) throw new Error('Lịch hẹn này không còn có thể thay đổi.');
  if (action === 'confirm') {
    if (current.status !== 'pending') throw new Error('Chỉ xác nhận lịch đang chờ.');
    return { ...current, status: 'confirmed', holdExpiresAt: undefined };
  }
  if (action === 'cancel') {
    if (current.checkedInAt) throw new Error('Khách đã được tiếp đón, không thể hủy lịch.');
    if ((body.reason?.trim().length ?? 0) < 5 || body.reason.length > 500) throw new Error('Nhập lý do hủy lịch từ 5 đến 500 ký tự.');
    return { ...current, status: 'cancelled', cancelReason: body.reason.trim(), cancelledAt: new Date(now).toISOString(), holdExpiresAt: undefined };
  }
  if (action === 'check-in') {
    if (current.status !== 'confirmed' || current.checkedInAt) throw new Error('Chỉ tiếp đón lịch đã xác nhận và chưa tiếp đón.');
    return { ...current, checkedInAt: new Date(now).toISOString() };
  }
  if (current.checkedInAt) throw new Error('Không đổi giờ sau khi đã tiếp đón.');
  if (!isValidDate(body.date ?? '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time ?? '')) throw new Error('Ngày hoặc giờ mới chưa hợp lệ.');
  const candidate = { ...current, date: body.date, time: body.time };
  const start = appointmentStart(candidate);
  if (start <= now) throw new Error('Vui lòng chọn thời gian trong tương lai.');
  const end = start + current.durationMinutes * 60000;
  if (all.some(item => item.id !== current.id && item.doctorId === current.doctorId && ['pending', 'confirmed'].includes(item.status) && appointmentStart(item) < end && appointmentStart(item) + item.durationMinutes * 60000 > start)) throw new Error('Bác sĩ đã có lịch trong thời gian này. Vui lòng chọn giờ khác.');
  return candidate;
}

export function invoiceItems(serviceIds: string[], services: DentalService[], quantities: Record<string, number> = {}): InvoiceItem[] {
  return serviceIds.map(id => {
    const service = services.find(item => item.id === id);
    if (!service) throw new Error('Dịch vụ trong phiếu điều trị không còn tồn tại.');
    return { serviceId: id, name: service.name, quantity: quantities[id] ?? 1, unitPrice: service.price };
  });
}
