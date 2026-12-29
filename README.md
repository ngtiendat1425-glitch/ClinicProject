# Nha khoa An Tâm

Ứng dụng di động đặt lịch khám và quản lý hồ sơ điều trị cho phòng khám nha khoa tư nhân quy mô 3–10 bác sĩ. React Native và Expo SDK 58 kết nối REST API Node.js/Express tại `/api/v1`. Backend dùng SQLite khi phát triển và MySQL khi triển khai.

## Phạm vi theo đề cương

| Vai trò | Chức năng |
| --- | --- |
| Khách hàng | Xem dịch vụ, giá, bác sĩ; chọn giờ trống; đặt và hủy lịch của mình; cập nhật thông tin cá nhân |
| Lễ tân | Xác nhận, đổi, hủy, tiếp đón; lập hóa đơn từ dịch vụ thực hiện và ghi nhận thanh toán |
| Bác sĩ | Xem lịch được phân công; ghi chẩn đoán, răng điều trị, dịch vụ và chỉ định tái khám |
| Quản trị viên | Quản lý dịch vụ, giá, hồ sơ bác sĩ và nhóm dịch vụ, ca làm việc; xem hồ sơ điều trị, hóa đơn và thống kê theo kỳ |

Hồ sơ điều trị chỉ dành cho bác sĩ và quản trị viên. Các mục BHYT, giấy khám sức khỏe và video của phiên bản đa khoa được đưa ra khỏi luồng nha khoa; mã nguồn cũ được giữ để tránh mất dữ liệu.

Tài liệu đồ án bám theo cấu trúc 4 chương và kế hoạch 10 tuần. [Đối chiếu yêu cầu đề cương](docs/dental-project.md) · [Nguồn sơ đồ UML và BPMN](docs/diagrams/README.md)

## Chạy ứng dụng

Dùng Node.js 24 LTS từ 24.13.0. Chạy các lệnh sau ở thư mục gốc để cài ứng dụng và mở API cục bộ.

```powershell
npm ci
npm ci --prefix backend
npm start --prefix backend
```

Mở terminal khác tại thư mục gốc, sao chép `.env.example` thành `.env.local`:

```dotenv
EXPO_PUBLIC_API_URL=http://127.0.0.1:8080/api/v1
EXPO_PUBLIC_ENABLE_DEMO=false
```

Chạy `npm run web` ở terminal thứ hai và mở `http://localhost:8081`. Trên Android qua ADB, chạy `adb reverse tcp:8080 tcp:8080` rồi dùng `npm run android`. Chọn **Đăng ký** để tạo tài khoản khách hàng. Tài khoản nhân viên nhận quyền từ máy chủ. Khởi động lại Metro sau khi thay biến môi trường. Backend mặc định tạo tệp `backend/data/clinic-node.sqlite`. Nếu có dữ liệu H2 từ backend Java, cần xuất và chuyển riêng để tiếp tục dùng dữ liệu đó trên Node.js. [Hướng dẫn MySQL và tài khoản nhân viên](backend/README.md)

## Cấu trúc mã nguồn

```text
src/
  app/              Màn hình Expo Router, bảo vệ điều hướng theo vai trò
    (auth)/         Đăng nhập và đăng ký khách hàng
    (tabs)/         Trang chủ, bác sĩ, lịch hẹn, cá nhân
    staff/          Không gian lễ tân, bác sĩ, quản trị viên
    departments/    Nhóm dịch vụ và bảng giá nha khoa
    doctor/, book/  Hồ sơ bác sĩ và đặt dịch vụ theo khung giờ
    appointment/    Theo dõi và hủy lịch khách hàng
  auth/             Tài khoản, phiên đăng nhập, vai trò từ API
  staff/            Trạng thái và giao diện nghiệp vụ nhân viên
  data/             Kiểu dữ liệu, 5 bác sĩ, 30 dịch vụ, nghiệp vụ lịch hẹn
  state/            Danh mục và dữ liệu khách hàng theo chế độ
  services/         HTTP client và kiểm tra dữ liệu API
  components/       Thành phần giao diện dùng lại
  hooks/            Ngày giờ và truy vấn khung giờ trống
backend/src/node/   REST API Express, phân quyền và nghiệp vụ
backend/resources/  Danh mục và migration SQL
backend/test/       Kiểm thử API Node.js
tests/              Kiểm thử nghiệp vụ và hợp đồng dữ liệu ứng dụng
docs/               Đối chiếu đề cương, thiết kế và hướng dẫn
```

## Kiểm tra

```powershell
npx expo lint
npx tsc --noEmit
npm test
node backend/scripts/snapshot-catalog.cjs --check
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_PUBLIC_API_URL = ''
$env:EXPO_PUBLIC_ENABLE_DEMO = 'true'
npx expo export --platform web --output-dir .tmp/smoke-web
node scripts/smoke-dental.cjs .tmp/smoke-web
Remove-Item Env:EXPO_NO_DOTENV, Env:EXPO_PUBLIC_API_URL, Env:EXPO_PUBLIC_ENABLE_DEMO -ErrorAction SilentlyContinue
npm run lint --prefix backend
npm run check --prefix backend
npm test --prefix backend
```

Smoke test dùng Chrome headless và chỉ mở bộ chọn vai trò tại `/login?preview=1` khi cờ kiểm thử được bật.

`node backend/scripts/report-evidence.js minh-chung.json 300` nạp dữ liệu mô phỏng, đối soát số lượng và doanh thu, chạy 20 tài khoản đặt cùng giờ rồi đo API tra giờ trống trong 5 phút. Đặt `CLINIC_REPORT_MYSQL_URL` tới một CSDL thử nghiệm MySQL trống có tên bắt đầu bằng `clinic_test_` để đo trên MySQL.

## Đóng gói Android

`eas.json` có profile `preview` xuất APK. Sau khi cấu hình tài khoản Expo, dự án EAS và biến `EXPO_PUBLIC_API_URL` trỏ tới API HTTPS đã triển khai:

```powershell
npx eas-cli@latest build --platform android --profile preview
```

Profile preview cần tài khoản Expo và API HTTPS để tạo APK nghiệm thu. Các biến mật khẩu MySQL, khóa JWT và SMTP thuộc cấu hình máy chủ. [Hướng dẫn APK](https://docs.expo.dev/build-reference/apk/) · [Cấu hình EAS](https://docs.expo.dev/build/eas-json/)
