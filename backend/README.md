# Nha khoa An Tâm Node.js API

Backend dùng **Node.js 24**, **Express 5**, JWT/bcrypt và REST JSON tại `/api/v1`. MySQL dùng khi triển khai. SQLite tích hợp trong Node hỗ trợ phát triển và kiểm thử. [Express 5](https://expressjs.com/en/5x/api/) · [SQLite trong Node.js 24](https://nodejs.org/download/release/v24.14.0/docs/api/sqlite.html)

## Cài đặt và chạy

Dùng Node.js 24 LTS từ 24.13.0 và chạy ở thư mục gốc dự án.

```powershell
npm ci --prefix backend
npm start --prefix backend
```

Máy chủ mặc định chạy tại `http://127.0.0.1:8080`. Gọi `GET /actuator/health` để kiểm tra kết nối. Nếu cần cấu hình riêng, sao chép `backend/.env.example` thành `backend/.env` rồi chỉnh các biến cần dùng. Dùng `npm run dev --prefix backend` để tự khởi động lại khi sửa mã. Dừng tiến trình đang giữ cổng 8080 trước khi mở API Node.js ở cùng cổng.

Ứng dụng Expo tiếp tục dùng:

```dotenv
EXPO_PUBLIC_API_URL=http://127.0.0.1:8080/api/v1
EXPO_PUBLIC_ENABLE_DEMO=false
```

SQLite phát triển nằm tại `backend/data/clinic-node.sqlite`; tệp riêng tư tại `backend/uploads`. Node 24 có thể in cảnh báo thử nghiệm cho `node:sqlite`; production bắt buộc dùng MySQL. Không xóa CSDL hoặc thư mục uploads để xử lý lỗi.

## Cấu trúc

```text
src/node/
  app.js, server.js       Express routes, HTTP middleware và khởi động
  auth.js                JWT HS256, bcrypt, phiên có thể thu hồi, tài khoản
  catalog.js             Bác sĩ, dịch vụ, bảng giá, ca làm việc
  appointments.js        Đặt/xác nhận/đổi/hủy/tiếp đón và thông báo
  staff.js               Điều trị, hóa đơn, thống kê và nhật ký
  files.js, records.js    Tệp riêng tư, BHYT và giấy khám kế thừa
  jobs.js                Hết hạn giữ chỗ, email nhắc lịch và gửi thư chờ
  db.js                  Repository SQL, transaction và migration
  config.js, inputs.js    Cấu hình môi trường và kiểm tra đầu vào
  errors.js, openapi.js   Lỗi HTTP và hợp đồng OpenAPI
resources/
  catalog/               5 bác sĩ, 6 nhóm, 30 dịch vụ mẫu
  db/migrations/         SQL V1–V5, gồm lược đồ kế thừa và nghiệp vụ hiện tại
test/                    Kiểm thử Node.js với CSDL riêng
src/main/, src/test/     Mã và kiểm thử Spring Boot cũ
```

Tầng Controller nằm trong các route Express, gọi Service nghiệp vụ; Service truy cập SQL qua `db.js`. CSDL nền tảng vẫn có một số cột JSON, nên chưa thể khẳng định toàn bộ lược đồ đã đạt 3NF.

## MySQL và dữ liệu từ backend cũ

Đặt biến sau trong môi trường máy chủ hoặc `backend/.env`:

```dotenv
NODE_ENV=production
HOST=0.0.0.0
PORT=8080
CLINIC_DB_CLIENT=mysql
CLINIC_DATABASE_URL=mysql://clinic_user:<mat_khau_da_url_encode>@localhost:3306/clinic
CLINIC_JWT_SECRET=<chuoi_ngau_nhien_it_nhat_32_byte>
CLINIC_CORS_ORIGINS=https://ten-mien-giao-dien.example
CLINIC_UPLOADS_PATH=./uploads
```

`CLINIC_DB_SSL=true` bật kết nối TLS tới MySQL với kiểm tra chứng chỉ. Bí mật không được đặt trong biến `EXPO_PUBLIC_*` hoặc đưa vào Git. API cần đặt sau HTTPS reverse proxy; cấu hình proxy, chứng chỉ và hạ tầng công khai chưa được triển khai tự động.

Lược đồ SQL V1–V3 giữ tên bảng và cột của bản Java. V4 bổ sung khóa gửi lại và dòng chốt giá điều trị. V5 lưu ngày có thay đổi ca thủ công. Node ghi các phiên bản đã áp dụng trong `clinic_schema_migrations`. Với MySQL đã có bảng, Node chỉ tiếp nhận phiên bản khi tìm thấy đủ bảng tương ứng và bản ghi thành công trong `flyway_schema_history`. Sao lưu và kiểm tra trên bản sao MySQL trước khi chuyển máy chủ đang dùng. Tài khoản giữ mã băm bcrypt. Phiên đăng nhập có thể cần tạo lại khi đổi khóa JWT hoặc đổi CSDL.

Nếu cần dùng dữ liệu H2 trên Node.js, xuất `backend/data/clinic.mv.db` bằng công cụ H2 rồi nhập và đối chiếu dữ liệu trên CSDL đích. Tệp H2, các tệp đính kèm và mã Java vẫn nằm ở đường dẫn cũ. Khi cần chạy lại Java để xuất dữ liệu, dùng `mvnw.cmd spring-boot:run` trong `backend` với JDK theo `pom.xml` và dừng API Node.js nếu dùng chung cổng. CSDL đích cần giữ metadata và đường dẫn đúng cho các tệp đính kèm đã chuyển.

## Tài khoản và phân quyền

| Vai trò | Quyền |
| --- | --- |
| `patient` | Xem danh mục; đặt/xem/hủy lịch của mình |
| `receptionist` | Xác nhận/đổi/hủy/tiếp đón; lập và ghi nhận thanh toán hóa đơn |
| `doctor` | Xem lịch và đọc/ghi phiếu của bác sĩ gắn với tài khoản |
| `admin` | Danh mục, ca làm, tài khoản nhân viên, thống kê, hồ sơ và nhật ký |

Đăng ký công khai luôn tạo `patient`; không tin vai trò do client gửi. JWT được kiểm tra chữ ký HS256, issuer, audience, thời hạn và mã băm phiên trong CSDL. Đăng xuất thu hồi phiên ngay; quyền hiện tại đọc từ CSDL. bcrypt giữ nguyên khoảng trắng đầu/cuối mật khẩu và giới hạn tối đa 72 byte UTF-8.

Để tạo quản trị đầu tiên, cấu hình cả `CLINIC_ADMIN_EMAIL` và `CLINIC_ADMIN_PASSWORD`; chỉ tạo khi chưa có quản trị. Sau đó bỏ hai biến khởi tạo. Quản trị cấp nhân viên bằng `POST /staff/accounts`; tài khoản bác sĩ cần `doctorId`.

Chỉ bác sĩ phụ trách và quản trị được đọc phiếu điều trị. Mỗi lần đọc/sửa ghi `record_audit`. Phiếu được lập sau xác nhận, tiếp đón và đến giờ khám. Máy chủ chốt số lượng và đơn giá khi lưu phiếu. Lễ tân xem các dòng tính tiền qua `GET /staff/appointments/{id}/billing`. Thanh toán lặp giữ thời điểm thu ban đầu. `GET /staff/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` tính lượt khám theo ngày hoàn tất và doanh thu theo ngày thực thu trong giờ Việt Nam.

## Lịch hẹn và chống đặt trùng

MySQL dùng transaction `READ COMMITTED`, khóa hàng bác sĩ rồi khách hàng và ràng buộc duy nhất `(doctor_id, starts_at)` trong `appointment_slots`. API kiểm tra lại ca làm, dịch vụ đúng bác sĩ và lịch chồng trước khi ghi từng đoạn 5 phút. SQLite dùng transaction ghi và hàng đợi để tách các giao dịch trên kết nối phát triển. [Khóa hàng trong InnoDB](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)

Lịch chờ giữ chỗ 30 phút. Hủy hoặc hết hạn giải phóng toàn bộ khoảng và xóa email chưa gửi. Đổi lịch giữ thời lượng/giá tại lúc đặt và rollback lịch cũ nếu thất bại. Thư chờ sau đổi lịch dùng thời gian mới. Client gửi lại cùng `Idempotency-Key` để nhận mã hẹn đã ghi. Quản trị thêm hoặc cập nhật bác sĩ và phân công theo nhóm dịch vụ. Ca tương lai có thể điều chỉnh hoặc gỡ khi các cuộc hẹn hiện hành vẫn được giữ trong ca hợp lệ. Hồ sơ bác sĩ được lưu để tra cứu lịch sử.

## Dữ liệu mô phỏng

Chỉ bật trong môi trường phát triển với CSDL riêng chưa có lịch hẹn:

```dotenv
CLINIC_SQLITE_PATH=data/dental-demo.sqlite
CLINIC_DEMO_DATA=true
CLINIC_DEMO_PASSWORD=<mat_khau_thu_nghiem_it_nhat_8_ky_tu>
```

Khởi động backend để tạo 300 khách hàng, 800 lịch (400 đã khám, 180 xác nhận, 140 chờ, 80 hủy), 400 phiếu điều trị, 400 hóa đơn (360 đã thu, 40 chưa thu), 5 bác sĩ, 30 dịch vụ và ca làm trong cửa sổ 90 ngày. Seed yêu cầu CSDL trống về lịch hẹn và nhận diện lần nạp trước để tránh nhân bản. Lịch chờ hết hạn sau 30 phút, vì vậy số lượng từng trạng thái thay đổi khi tác vụ nền chạy.

Tài khoản mẫu cùng dùng mật khẩu trong `CLINIC_DEMO_PASSWORD`: `patient001@demo.example.com` đến `patient300@demo.example.com`, `reception@demo.example.com`, `doctor1@demo.example.com` đến `doctor5@demo.example.com`, `admin@demo.example.com`. Tắt `CLINIC_DEMO_DATA` sau khi tạo. Production từ chối chế độ seed.

Đồng bộ tài nguyên JSON từ danh mục frontend bằng `node backend/scripts/snapshot-catalog.cjs` và kiểm tra bằng cờ `--check`. Các tài nguyên này được đóng gói cùng backend, không cần Expo để chạy API.

## Email

Email được ghi vào `email_outbox` cùng transaction nghiệp vụ. Tác vụ mỗi phút giải phóng giữ chỗ hết hạn, tạo nhắc lịch khi lịch xác nhận đi vào khoảng 24 giờ tới và gửi thư chờ. Unique `(appointment_id, kind)` tránh tạo lặp; lỗi SMTP giữ thư để thử lại với thời gian chờ tăng dần. Không ghi nội dung hồ sơ hoặc mật khẩu vào log của tác vụ.

Để gửi thật, đặt `CLINIC_SMTP_HOST`, `CLINIC_SMTP_PORT` (mặc định 587), `CLINIC_SMTP_USERNAME`, `CLINIC_SMTP_PASSWORD`, `CLINIC_MAIL_FROM`. Cổng 587 dùng STARTTLS bắt buộc; với SMTP 465 đặt `CLINIC_SMTP_SECURE=true`. Timeout kết nối/gửi là 5 giây. Khi chưa cấu hình, thư nằm chờ; kiểm thử dùng transport giả và không gửi ra ngoài. Nếu SMTP đã nhận thư rồi kết nối mất trước khi server ghi thành công, lần thử sau có thể gửi lại; giao nhận đúng một lần cần nhà cung cấp hỗ trợ idempotency.

## API và kiểm thử

`GET /api/v1/openapi.json` cung cấp OpenAPI 3.1 để nhập vào Swagger Editor/Postman; chưa kèm giao diện Swagger UI. Các đường dẫn `/auth`, `/profile`, `/doctors`, `/departments`, `/services`, `/appointments`, `/notifications`, `/staff/appointments`, `/staff/treatments`, `/staff/invoices`, `/staff/stats`, `/staff/audit`, `/staff/services`, `/staff/doctors`, `/staff/schedules`, `/staff/accounts` giữ hợp đồng JSON hiện tại của ứng dụng.

Các API kế thừa `/insurance`, `/certificates`, `/attachments` và `/files` vẫn kiểm tra sở hữu tài khoản. Tệp chỉ nhận PDF/JPEG/PNG khớp tên, MIME và chữ ký, tối đa 3 MB; tên lưu trên đĩa do server sinh; tải xuống kiểm tra SHA-256. Tệp đang gắn vào hồ sơ không được xóa trực tiếp; cleanup đĩa chỉ chạy sau khi transaction commit.

```powershell
npm run lint --prefix backend
npm run check --prefix backend
npm test --prefix backend
```

Kiểm thử mặc định dùng SQLite trong bộ nhớ. Đặt `CLINIC_MYSQL_TEST_URL` và `CLINIC_MYSQL_LEGACY_TEST_URL` để chạy thêm hai bài kiểm thử MySQL. Mỗi biến cần trỏ tới một CSDL thử nghiệm trống khác nhau, có tên bắt đầu bằng `clinic_test_`. Các bài kiểm tra tạo bảng và dữ liệu mẫu để kiểm tra tranh chấp đặt lịch qua hai pool và tiếp nhận lược đồ cũ có lịch sử Flyway. Nghiệm thu vẫn cần SMTP và API HTTPS thật, cùng APK trên thiết bị di động.
