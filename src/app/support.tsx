import { StyleSheet, Text } from 'react-native';
import { useAuth } from '../auth/context';
import { Card, colors, PageHeader, Screen } from '../components/ui';
import { apiConfigured } from '../services/api';

export default function SupportScreen() {
  const { isDemo } = useAuth();
  const remote = apiConfigured && !isDemo;
  const answers = [
  ['Đặt lịch như thế nào?', 'Chọn dịch vụ nha khoa, bác sĩ phụ trách, ngày và khung giờ còn trống. Nhập tình trạng răng miệng, kiểm tra giá và thời lượng rồi gửi yêu cầu. Theo dõi trạng thái trong mục Lịch hẹn.'],
  ['Khi nào lịch được xác nhận?', remote
    ? 'Lễ tân kiểm tra yêu cầu trong thời gian giữ chỗ 30 phút. Bạn có thể theo dõi xác nhận trong mục Lịch hẹn.'
    : 'Lịch lưu trên thiết bị chưa được chuyển đến phòng khám để xác nhận.'],
  ['Tôi có thể hủy lịch không?', 'Mở chi tiết lịch hẹn sắp tới, chọn Hủy lịch hẹn, nhập lý do và xác nhận. Lịch đã hoàn thành hoặc đã đến giờ khám không thể hủy bằng thao tác này.'],
  ['Hồ sơ điều trị được quản lý thế nào?', 'Bác sĩ phụ trách ghi chẩn đoán, răng điều trị, dịch vụ thực hiện và chỉ định tái khám. Chỉ bác sĩ và quản trị viên được xem nội dung lâm sàng. Khách hàng xem lịch sử lần hẹn trong mục Cá nhân.'],
  ['Thanh toán như thế nào?', 'Sau khi bác sĩ hoàn tất phiếu điều trị, lễ tân lập hóa đơn theo dịch vụ đã thực hiện và ghi nhận số tiền đã thu tại phòng khám. Giá khi đặt lịch là giá dịch vụ đã chọn; hóa đơn dựa trên dịch vụ thực tế.'],
  ...(remote ? [['Làm sao nhận email nhắc lịch?', 'Hãy dùng địa chỉ email bạn thường xuyên kiểm tra khi đăng ký. Thông báo qua email được gửi khi dịch vụ gửi thư của phòng khám đã được bật.']] : []),
  ['Dữ liệu được lưu ở đâu?', remote
    ? 'Hồ sơ được gửi đến máy chủ đã cấu hình qua tài khoản của bạn. Khi đăng xuất, dữ liệu phiên được xóa khỏi bộ nhớ ứng dụng. Trên trình duyệt, tải lại trang sẽ yêu cầu đăng nhập lại.'
    : 'Thông tin được lưu trên thiết bị hoặc trình duyệt hiện tại và sẽ mất nếu bạn xóa dữ liệu ứng dụng.'],
];
  return <Screen><PageHeader title="Trung tâm trợ giúp" back />
    {answers.map(([title, answer]) => <Card key={title}><Text style={s.title}>{title}</Text><Text style={s.copy}>{answer}</Text></Card>)}
  </Screen>;
}
const s = StyleSheet.create({ title: { color: colors.ink, fontSize: 16, fontWeight: '700', lineHeight: 23 }, copy: { color: colors.muted, fontSize: 14, lineHeight: 23 } });
