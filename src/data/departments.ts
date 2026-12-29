import { dentalServices } from './dental';

export type Department = {
  id: string; name: string; icon: string; color: string; description: string;
  services: string[]; doctorIds: string[]; supportsOnline: boolean; kind: 'clinical' | 'support';
};
const groups = [
  { id: 'general', name: 'Nha khoa tổng quát', icon: 'medical-outline', color: '#E7F4ED', doctorIds: ['1'], description: 'Khám răng miệng, đánh giá tình trạng và lập kế hoạch chăm sóc.' },
  { id: 'preventive', name: 'Nha khoa dự phòng', icon: 'shield-checkmark-outline', color: '#E7F1F5', doctorIds: ['5'], description: 'Vệ sinh răng, chăm sóc nha chu và phòng ngừa bệnh răng miệng.' },
  { id: 'restorative', name: 'Nha khoa bảo tồn', icon: 'sparkles-outline', color: '#FCEFD9', doctorIds: ['2'], description: 'Trám và phục hồi răng theo chỉ định sau thăm khám.' },
  { id: 'endodontics', name: 'Điều trị nội nha', icon: 'medkit-outline', color: '#F3EAF8', doctorIds: ['2'], description: 'Khám và điều trị tủy, theo dõi phục hồi sau điều trị.' },
  { id: 'surgery', name: 'Phẫu thuật nha khoa', icon: 'bandage-outline', color: '#FCE8E4', doctorIds: ['4'], description: 'Khám răng khôn, nhổ răng và các tiểu phẫu tại phòng khám.' },
  { id: 'orthodontics', name: 'Chỉnh nha', icon: 'happy-outline', color: '#E9F1FC', doctorIds: ['3'], description: 'Tư vấn niềng răng, điều chỉnh và theo dõi định kỳ.' },
];
export const departments: Department[] = groups.map(group => ({ ...group, kind: 'clinical', supportsOnline: false,
  services: dentalServices.filter(service => service.category === group.id).map(service => service.name) }));
export function getDepartment(id: string | undefined) { return departments.find(department => department.id === id); }
