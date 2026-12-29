# Đối chiếu đề tài nha khoa và cấu trúc báo cáo

Đề tài: **Xây dựng ứng dụng di động đặt lịch khám và quản lý hồ sơ điều trị cho phòng khám nha khoa tư nhân**. Phạm vi: phòng khám 3–10 bác sĩ; bốn tác nhân Khách hàng, Lễ tân, Bác sĩ, Quản trị viên; thực hiện trong 10 tuần. Ngày bắt đầu/kết thúc do sinh viên và GVHD xác nhận.

Mục tiêu trong tài liệu gốc có cụm “ứng dụng web”, nhưng tên đề tài và PI 3.2/4.1 yêu cầu React Native trên di động. Dự án lấy ứng dụng di động làm sản phẩm chính; bản web hỗ trợ xem và kiểm thử giao diện.

## Chương 1. Cơ sở lý thuyết

Trình bày React Native, Expo SDK 58, Expo Router, TypeScript, REST/JSON, Node.js 24, Express 5, MySQL và migration SQL; giải thích JWT, bcrypt, HTTPS, phân quyền, transaction và khóa chống đặt trùng. Phiên di động lưu bằng SecureStore; phiên web nằm trong bộ nhớ.

Backend Node.js/Express phù hợp công nghệ gợi ý trong đề cương. SQLite tích hợp trong Node phục vụ phát triển và kiểm thử. MySQL là CSDL triển khai. Đối chiếu phiên bản trong `package.json`, `backend/package.json` và lockfile. Mã Java cũ được giữ trong `backend/src/main` để đối chiếu và hỗ trợ xuất dữ liệu H2 khi cần.

## Chương 2. Khảo sát và phân tích hệ thống

### Khảo sát thực tế

Cần bổ sung tên phòng khám, ngày khảo sát, người cung cấp thông tin, sổ hẹn, phiếu điều trị, bảng giá và mẫu hóa đơn. Dữ liệu giả lập trong mã nguồn không phải bằng chứng khảo sát thực tế.

### Quy trình nghiệp vụ

1. Khách hàng chọn dịch vụ, bác sĩ, ngày và giờ trống; máy chủ kiểm tra và giữ chỗ trong transaction.
2. Lễ tân xác nhận, đổi/hủy lịch; khi khách đến, ghi nhận tiếp đón. Hủy hoặc hết hạn giữ chỗ giải phóng thời gian.
3. Bác sĩ phụ trách ghi chẩn đoán, răng liên quan, dịch vụ đã thực hiện và chỉ định tái khám.
4. Lễ tân lập hóa đơn từ dịch vụ thực hiện; máy chủ chụp đơn giá, tính tổng và ghi nhận thanh toán.
5. Quản trị theo dõi lượt khám, doanh thu đã thanh toán và dịch vụ phổ biến.

Hai nguồn BPMN [đặt lịch và tiếp đón](diagrams/booking-reception.bpmn), [điều trị và thanh toán](diagrams/treatment-payment.bpmn) thể hiện tác nhân, nhánh nghiệp vụ và đường đi ngoại lệ. Đây là thiết kế từ yêu cầu; cần đối chiếu với phòng khám khảo sát và xem hình trong trình biên tập BPMN trước khi đưa vào báo cáo. Xem [hướng dẫn sơ đồ](diagrams/README.md) về cách mở và mức kiểm tra đã thực hiện.

### Yêu cầu theo vai trò và use case

| Mã | Use case | Tác nhân và luồng chính | Ngoại lệ |
| --- | --- | --- | --- |
| UC01 | Quản lý dịch vụ, bác sĩ, lịch làm việc | Quản trị nhập, kiểm tra và lưu thông tin; danh mục/giờ trống cập nhật | Trùng mã, giá âm, ca không hợp lệ |
| UC02 | Đặt lịch trực tuyến | Khách hàng đăng nhập, chọn dịch vụ/bác sĩ/giờ; máy chủ khóa, kiểm tra, tạo lịch | Hết chỗ, trùng giờ bệnh nhân, ngoài ca, dịch vụ dừng |
| UC03 | Quản lý lịch hẹn | Lễ tân xem theo ngày, xác nhận/đổi/hủy/tiếp đón | Trạng thái sai, giờ mới đã được đặt |
| UC04 | Hồ sơ điều trị | Bác sĩ phụ trách/quản trị chọn lịch đã tiếp đón; ghi nội dung, dịch vụ, tái khám; lưu và audit | Sai vai trò/bác sĩ, thiếu dữ liệu, chưa tiếp đón |
| UC05 | Thanh toán và hóa đơn | Lễ tân/quản trị chọn lịch đã điều trị; lập hóa đơn; ghi nhận thanh toán | Chưa có điều trị, trùng hóa đơn, đã thanh toán |
| UC06 | Thống kê | Quản trị xem lượt khám, doanh thu thanh toán và số lần dùng dịch vụ | Không đủ quyền, lỗi truy vấn |

Nguồn [sơ đồ UC tổng quát và phân rã](diagrams/use-cases.puml) dùng để xuất hình UML. Đặc tả chi tiết theo mẫu trường cần có tiền điều kiện, hậu điều kiện, luồng chính và luồng thay thế.

### Yêu cầu phi chức năng

| Nhóm | Tiêu chí nghiệm thu |
| --- | --- |
| Phân quyền | Khách hàng không gọi được API nhân viên; lễ tân không đọc điều trị; bác sĩ chỉ xử lý lịch được phân công |
| Bảo mật | bcrypt, JWT, bí mật ở máy chủ, truy vấn tham số, audit truy cập/chỉnh sửa hồ sơ |
| Nhất quán | Đặt cùng giờ đồng thời chỉ một yêu cầu thành công; đổi lịch thất bại giữ nguyên lịch cũ |
| Hóa đơn | Tính tiền phía máy chủ; không lập trùng; thanh toán lặp không tăng doanh thu hai lần |
| Khả dụng | Hiển thị tải/lỗi/trống và thử lại; lỗi API không thay bằng demo |
| Tương thích | Kiểm tra 320/390 px và Android/iOS thật; thao tác chạm tối thiểu 44 px |
| Email | Xác nhận và nhắc trước 24 giờ; kiểm chứng tác vụ định kỳ, chống gửi trùng và thư SMTP nhận thực tế |

## Chương 3. Thiết kế hệ thống

### Kiến trúc và dữ liệu

Màn hình ở `src/app`, nghiệp vụ nhân viên ở `src/staff`, trạng thái/danh mục ở `src/state`, HTTP client ở `src/services`. Backend trong `backend/src/node` tách route Express, Service nghiệp vụ và Repository SQL qua `db.js`. Migration tại `backend/resources/db/migrations` là nguồn đối chiếu lược đồ cuối cùng.

Thực thể cần biểu diễn: tài khoản/vai trò, khách hàng, bác sĩ, dịch vụ, lịch làm việc, thời gian giữ chỗ, lịch hẹn, phiếu điều trị, dịch vụ thực hiện, hóa đơn, dòng hóa đơn, audit và email. Một lịch có tối đa một hóa đơn; dòng hóa đơn giữ tên và đơn giá lúc lập để không đổi theo bảng giá mới.

Nguồn thiết kế gồm [mô hình dữ liệu](diagrams/data-model.puml), [thành phần và triển khai](diagrams/architecture.puml), [sequence đặt lịch](diagrams/booking-sequence.puml) thể hiện transaction, khóa, tranh chấp và commit/rollback. Đây là nguồn sơ đồ để xuất hình, không phải biên bản khảo sát. Rà soát 3NF theo lược đồ thực tế; các cột JSON kế thừa không tự chứng minh toàn bộ lược đồ đã chuẩn hóa.

### Prototype giao diện

- Khách hàng: dịch vụ → bác sĩ → ngày/giờ → lý do → xem lại giá/thời lượng → gửi yêu cầu.
- Lễ tân: lịch theo ngày, trạng thái, tiếp đón, hóa đơn.
- Bác sĩ: lịch được phân công, chẩn đoán/răng/dịch vụ/tái khám.
- Quản trị: danh mục và giá, bác sĩ, ca làm việc, thống kê.

Mã chạy được là prototype để đối chiếu; bổ sung ảnh màn hình hoặc bản xuất Figma theo mẫu báo cáo. Hồ sơ lâm sàng chỉ bác sĩ và quản trị được xem; khách hàng xem thông tin lần hẹn.

Quản trị thêm và cập nhật hồ sơ bác sĩ, phân công nhóm dịch vụ và quản lý ca tương lai. API chặn ca chồng lấn và trả mã các lịch bị ảnh hưởng khi điều chỉnh ca. Dữ liệu JSON kế thừa cần đối chiếu khi đánh giá 3NF trên toàn bộ lược đồ.

## Chương 4. Triển khai

Làm theo `README.md` và `backend/README.md`. Cấu hình MySQL, JWT, SMTP ở máy chủ; chỉ đưa địa chỉ API công khai vào ứng dụng. Chạy lint, typecheck, kiểm thử nghiệp vụ, API và giao diện trước khi đóng gói.

`eas.json` có profile `preview` tạo APK. PI 4.1 cần API/MySQL trên hosting/cloud, HTTPS, APK cài được trên thiết bị thật và bằng chứng kết nối API đã triển khai. Export web không thay thế các minh chứng này.

### Dữ liệu thử nghiệm tối thiểu

| Thực thể | Số lượng |
| --- | ---: |
| Bác sĩ | 5 |
| Lịch làm việc mỗi bác sĩ | 3 tháng |
| Dịch vụ nha khoa | 30 |
| Khách hàng | 300 |
| Lịch hẹn nhiều trạng thái | 800 |
| Phiếu điều trị | 400 |
| Hóa đơn tương ứng | 400 |

Backend Node có bộ seed tự chọn trong môi trường phát triển. Phép kiểm trên MySQL 8.0.25 nạp 5 bác sĩ, 30 dịch vụ, cửa sổ ca 90 ngày, 300 khách hàng, 800 lịch hẹn, 400 phiếu điều trị và 400 hóa đơn. Thực nghiệm qua REST API đặt cùng khung bằng 20 tài khoản, gửi lại cùng mã yêu cầu và đo tra giờ trống trong 5 phút. Hai bài kiểm thử MySQL riêng kiểm tra chống đặt trùng qua hai pool và tiếp nhận lược đồ cũ có lịch sử Flyway. [Chương trình thu số liệu](../backend/scripts/report-evidence.js) · [Hướng dẫn nạp dữ liệu](../backend/README.md)

Dữ liệu H2 cũ cần được xuất và đối chiếu riêng khi chuyển sang Node.js. Khảo sát thực tế và nghiệm thu môi trường triển khai vẫn cần minh chứng riêng.

### Bằng chứng theo PI

| PI | Minh chứng |
| --- | --- |
| 1.1 | Biên bản khảo sát, biểu mẫu và hai BPMN |
| 1.2 | Bảng yêu cầu chức năng/phi chức năng |
| 1.3 | UC01–UC06, sơ đồ UC tổng quát/phân rã và đặc tả |
| 2.1 | Lớp thực thể, ERD, migration, rà soát 3NF |
| 2.2 | UML thành phần, triển khai, sequence đặt lịch có khóa |
| 2.3 | Prototype, ảnh/Figma bốn nhóm màn hình |
| 3.1 | MySQL, khóa ngoại/duy nhất, kiểm thử tranh chấp |
| 3.2 | Client React Native, REST API, OpenAPI |
| 3.3 | Kiểm thử đặt lịch, tiếp đón, điều trị, hóa đơn, thống kê |
| 3.4 | Phân quyền, JWT/bcrypt, audit, SMTP, HTTPS |
| 4.1 | URL HTTPS API, cấu hình cloud, APK và biên bản cài thử |
| 4.2 | Kết quả seed và truy vấn số lượng |

### Tiến độ 10 tuần

| Tuần | Công việc | Kết quả |
| --- | --- | --- |
| 1 | Khảo sát | Biểu mẫu, mô tả quy trình, BPMN |
| 2 | Phân tích | Bảng yêu cầu và UC tổng quát |
| 3 | Phân rã UC | Sơ đồ và đặc tả |
| 4 | Thiết kế dữ liệu | Lớp thực thể, ERD, ràng buộc |
| 5 | Kiến trúc, giao diện | UML, prototype |
| 6 | Nền tảng | MySQL, API, React Native, xác thực/phân quyền |
| 7 | Dịch vụ, bác sĩ, đặt/quản lý lịch | Ca làm việc, chống trùng, xác nhận/đổi/hủy |
| 8 | Điều trị, hóa đơn, thống kê | Phiếu, thanh toán, email |
| 9 | Hoàn thiện, kiểm thử | Phi chức năng, bộ dữ liệu, test case |
| 10 | Triển khai, báo cáo | API HTTPS, APK, cài thử, hướng dẫn, báo cáo |

Ngày khảo sát, kết quả thực nghiệm, URL cloud và tệp APK chỉ điền khi có bằng chứng thực tế. Sinh viên hoàn thiện báo cáo theo mẫu trường và quy định về trích dẫn, bản quyền, chống đạo văn.
