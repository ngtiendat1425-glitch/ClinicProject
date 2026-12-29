import type { AppointmentStatus, Doctor, ServiceType } from './types';

// Fictional dental team and qualifications for the project demonstration.
export const doctors: Doctor[] = [
  { id: '1', name: 'Nguyễn Minh Anh', title: 'BS. CKI', specialty: 'Nha khoa tổng quát', experience: 12, fee: 150000, initials: 'MA', color: '#DDEFEA', bio: 'Thăm khám tổng quát, lập kế hoạch điều trị và theo dõi sức khỏe răng miệng định kỳ.' },
  { id: '2', name: 'Trần Hoàng Nam', title: 'BS. CKI', specialty: 'Nha khoa bảo tồn', experience: 9, fee: 150000, initials: 'HN', color: '#FCE9D9', bio: 'Phụ trách phục hồi răng, trám răng và điều trị nội nha theo kế hoạch cá nhân.' },
  { id: '3', name: 'Lê Thu Hà', title: 'ThS. BS', specialty: 'Chỉnh nha', experience: 8, fee: 200000, initials: 'TH', color: '#E9E4F6', bio: 'Tư vấn chỉnh nha, theo dõi niềng răng và hướng dẫn chăm sóc trong quá trình điều trị.' },
  { id: '4', name: 'Phạm Quang Huy', title: 'BS. CKI', specialty: 'Phẫu thuật nha khoa', experience: 10, fee: 200000, initials: 'QH', color: '#E2ECF9', bio: 'Thăm khám răng khôn, tiểu phẫu nha khoa và theo dõi tái khám sau thủ thuật.' },
  { id: '5', name: 'Vũ Ngọc Mai', title: 'BS.', specialty: 'Nha khoa dự phòng', experience: 8, fee: 150000, initials: 'NM', color: '#E7F4ED', bio: 'Chăm sóc nha chu, vệ sinh răng miệng và nha khoa dự phòng cho người lớn, trẻ em.' },
].map(doctor => ({ ...doctor, rating: 4.9, reviewCount: 48, durationMinutes: 30, supportsOnline: false,
  education: ['Đào tạo chuyên ngành Răng Hàm Mặt (hồ sơ minh họa)', `${doctor.experience} năm kinh nghiệm minh họa`], languages: ['Tiếng Việt'] }));

export const specialties = ['Tất cả', ...new Set(doctors.map(doctor => doctor.specialty))];
export const statusLabels: Record<AppointmentStatus, string> = {
  pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', completed: 'Đã khám',
  cancelled: 'Đã hủy', expired: 'Hết hạn giữ chỗ',
};
export const serviceLabels: Record<ServiceType, string> = { 'in-person': 'Khám nha khoa trực tiếp', online: 'Tư vấn trực tuyến' };
export function getDoctor(id: string | undefined) { return doctors.find(doctor => doctor.id === id); }
export function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}
