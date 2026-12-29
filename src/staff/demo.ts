import { doctors } from '../data/catalog';
import { dateKey, DAY_MS } from '../data/date';
import { dentalServices } from '../data/dental';
import type { StaffData } from './types';

export function createStaffDemo(now = Date.now()): StaffData {
  const date = dateKey(new Date(now));
  const yesterday = dateKey(new Date(now - DAY_MS));
  const createdAt = new Date(now).toISOString();
  const service = dentalServices[0];
  const completedService = dentalServices.find(item => item.id === 'sv-11') ?? service;
  return {
    services: dentalServices.map(item => ({ ...item })), doctors: doctors.map(item => ({ ...item })), schedules: [], stats: null,
    appointments: [
      { id: 'staff-demo-1', patientId: 'sample-patient-1', patientName: 'Nguyễn Tiến Đạt', patientPhone: '0901234567', doctorId: '1', serviceId: service.id, service: 'in-person', date, time: '09:00', durationMinutes: service.durationMinutes, fee: service.price, reason: 'Khám răng định kỳ (minh họa)', status: 'pending', createdAt, holdExpiresAt: new Date(now + 30 * 60000).toISOString() },
      { id: 'staff-demo-2', patientId: 'sample-patient-2', patientName: 'Trần Minh Ngọc', patientPhone: '0902345678', doctorId: '1', serviceId: service.id, service: 'in-person', date, time: '10:30', durationMinutes: service.durationMinutes, fee: service.price, reason: 'Kiểm tra răng miệng (minh họa)', status: 'confirmed', createdAt, checkedInAt: createdAt },
      { id: 'staff-demo-3', patientId: 'sample-patient-3', patientName: 'Lê Hoàng Anh', patientPhone: '0903456789', doctorId: '2', serviceId: completedService.id, service: 'in-person', date: yesterday, time: '14:00', durationMinutes: completedService.durationMinutes, fee: completedService.price, reason: 'Tái khám răng (minh họa)', status: 'completed', createdAt },
      { id: 'staff-demo-4', patientId: 'sample-patient-4', patientName: 'Phạm Khánh Linh', patientPhone: '0904567890', doctorId: '2', serviceId: completedService.id, service: 'in-person', date, time: '08:30', durationMinutes: completedService.durationMinutes, fee: completedService.price, reason: 'Trám răng (minh họa)', status: 'completed', createdAt },
    ],
    treatments: [
      { id: 'treatment-demo-1', appointmentId: 'staff-demo-3', patientId: 'sample-patient-3', patientName: 'Lê Hoàng Anh', doctorId: '2', diagnosis: 'Nội dung chẩn đoán minh họa cho đồ án.', toothNumbers: '36', notes: 'Dữ liệu minh họa, không phải hướng dẫn điều trị.', followUp: 'Theo lịch bác sĩ chỉ định.', serviceIds: [completedService.id], createdAt },
      { id: 'treatment-demo-2', appointmentId: 'staff-demo-4', patientId: 'sample-patient-4', patientName: 'Phạm Khánh Linh', doctorId: '2', diagnosis: 'Nội dung phiếu điều trị minh họa, đã hoàn tất.', toothNumbers: '16', notes: 'Dữ liệu dùng để thử quy trình lập hóa đơn.', followUp: '', serviceIds: [completedService.id], createdAt },
    ],
    invoices: [{ id: 'invoice-demo-1', appointmentId: 'staff-demo-3', patientName: 'Lê Hoàng Anh', items: [{ serviceId: completedService.id, name: completedService.name, quantity: 1, unitPrice: completedService.price }], total: completedService.price, status: 'paid', createdAt, paidAt: createdAt }],
  };
}
