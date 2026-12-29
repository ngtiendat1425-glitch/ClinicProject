# Nguồn sơ đồ thiết kế nha khoa

Các sơ đồ dưới đây được suy ra từ đề cương được cung cấp và mã nguồn hiện tại. Chúng là tài liệu thiết kế để kiểm tra, chỉnh sửa và đưa vào báo cáo sau khi đối chiếu với phòng khám; không phải bằng chứng đã khảo sát thực tế, nghiệm thu, triển khai cloud hay cài APK trên thiết bị.

| Tệp nguồn | Sơ đồ / tên khối PlantUML |
| --- | --- |
| [use-cases.puml](use-cases.puml) | `dental_use_cases`: 4 tác nhân, 6 UC; `dental_use_cases_detail`: phân rã từng UC |
| [architecture.puml](architecture.puml) | `dental_components`: thành phần client/API và lớp Controller–Service–Repository; `dental_deployment`: mô hình triển khai dự kiến |
| [booking-sequence.puml](booking-sequence.puml) | `dental_booking_sequence`: đặt lịch, khóa dòng, kiểm tra lại availability, unique slot, commit/rollback |
| [data-model.puml](data-model.puml) | `dental_database`: mô hình quan hệ theo migration SQL V1–V5 |
| [booking-reception.bpmn](booking-reception.bpmn) | BPMN 2.0 đặt lịch–tiếp đón; 3 lane, nhánh thử lại khi trùng slot, xác nhận/hủy, timer hết hạn giữ chỗ 30 phút |
| [treatment-payment.bpmn](treatment-payment.bpmn) | BPMN 2.0 khám điều trị–thanh toán; 4 lane, kiểm tra quyền, ghi phiếu, điều kiện lập hóa đơn, xác nhận thu tiền |

Mở `.puml` bằng trình xem PlantUML hoặc công cụ tương thích; một tệp có thể có nhiều khối `@startuml` và xuất nhiều hình. Mở `.bpmn` bằng trình dựng BPMN 2.0 tương thích, chẳng hạn Camunda Modeler. Các tệp BPMN có sẵn phần BPMN DI gồm tọa độ pool, lane, nút và cạnh.

Kiểm tra đã thực hiện: XML đọc được, ID không trùng, `sourceRef`/`targetRef` của sequence flow đều tồn tại; các khối PlantUML mở/đóng cân bằng. Chưa chạy bộ dựng hình PlantUML, chưa nhập thử vào trình dựng BPMN và chưa kiểm chứng đầy đủ bằng bộ XSD của OMG. Cần xem lại bố cục trước khi xuất hình đưa vào báo cáo.

Một số bảng còn lưu JSON và dữ liệu tại thời điểm giao dịch, nên cần rà soát trước khi đánh giá toàn bộ CSDL theo 3NF. Biểu đồ triển khai mô tả cấu hình mục tiêu trên Node.js/Express và MySQL.

Khảo sát thực tế vẫn cần bổ sung: tên cơ sở, người tham gia, thời gian khảo sát, biểu mẫu được phép sử dụng, quy trình được xác nhận và kết quả đánh giá. Báo cáo không được trình bày các thiết kế suy ra này như kết quả khảo sát đã thực hiện.
