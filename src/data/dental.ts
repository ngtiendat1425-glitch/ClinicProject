export type DentalService = { id: string; name: string; category: string; price: number; durationMinutes: number; active: boolean };

// Illustrative price list. Final treatment and charges are confirmed at the clinic.
const entries: [string, string, number, number][] = [
  ['Khám răng miệng tổng quát', 'general', 150000, 30],
  ['Khám răng miệng trẻ em', 'general', 150000, 30],
  ['Tư vấn kế hoạch điều trị', 'general', 200000, 30],
  ['Tái khám nha khoa', 'general', 100000, 30],
  ['Khám và tư vấn phục hình', 'general', 200000, 30],
  ['Cạo vôi và đánh bóng răng', 'preventive', 300000, 30],
  ['Vệ sinh răng trẻ em', 'preventive', 200000, 30],
  ['Bôi fluor dự phòng', 'preventive', 250000, 30],
  ['Trám bít hố rãnh', 'preventive', 300000, 30],
  ['Chăm sóc nha chu', 'preventive', 500000, 60],
  ['Trám răng composite', 'restorative', 400000, 30],
  ['Trám răng sữa', 'restorative', 250000, 30],
  ['Phục hồi cổ răng', 'restorative', 450000, 30],
  ['Phục hồi răng vỡ', 'restorative', 700000, 60],
  ['Gắn lại mão răng', 'restorative', 350000, 30],
  ['Khám và đánh giá tủy răng', 'endodontics', 200000, 30],
  ['Điều trị tủy răng cửa', 'endodontics', 1000000, 60],
  ['Điều trị tủy răng hàm nhỏ', 'endodontics', 1500000, 60],
  ['Điều trị tủy răng hàm lớn', 'endodontics', 2000000, 90],
  ['Tái khám sau điều trị tủy', 'endodontics', 150000, 30],
  ['Nhổ răng sữa', 'surgery', 150000, 30],
  ['Nhổ răng thường', 'surgery', 500000, 30],
  ['Khám và tư vấn răng khôn', 'surgery', 200000, 30],
  ['Nhổ răng khôn', 'surgery', 2000000, 60],
  ['Cắt chỉ sau tiểu phẫu', 'surgery', 100000, 30],
  ['Khám và tư vấn chỉnh nha', 'orthodontics', 200000, 30],
  ['Lấy dấu và lập kế hoạch chỉnh nha', 'orthodontics', 1000000, 60],
  ['Điều chỉnh mắc cài định kỳ', 'orthodontics', 500000, 30],
  ['Kiểm tra khay chỉnh nha', 'orthodontics', 400000, 30],
  ['Làm hàm duy trì', 'orthodontics', 1500000, 60],
];
export const dentalServices: DentalService[] = entries.map(([name, category, price, durationMinutes], index) => ({
  id: `sv-${String(index + 1).padStart(2, '0')}`, name, category, price, durationMinutes, active: true,
}));
export function getDentalService(id: string | undefined) { return dentalServices.find(service => service.id === id); }
