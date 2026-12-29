const examples = {
  login: { identifier: 'patient001@demo.example.com', password: '<mật khẩu được cấp>' },
  register: { name: 'Khách hàng', phone: '0901234567', email: 'customer@example.com', birthDate: '1995-01-15', password: '<8+ ký tự>', confirmPassword: '<8+ ký tự>', acceptedTerms: true },
  profile: { name: 'Khách hàng', phone: '0901234567', email: 'customer@example.com', birthDate: '1995-01-15', gender: 'Chưa cung cấp', address: '', allergies: '' },
  appointment: { doctorId: '1', service: 'in-person', serviceId: 'sv-01', date: '2026-12-01', time: '09:00', reason: 'Khám răng miệng định kỳ' },
  treatment: { appointmentId: '<uuid>', diagnosis: 'Nhận định của bác sĩ', toothNumbers: '16', serviceIds: ['sv-01'], serviceQuantities: { 'sv-01': 2 }, notes: 'Ghi nhận điều trị', followUp: '2026-12-15' },
  service: { name: 'Khám răng tổng quát', category: 'general', price: 150000, durationMinutes: 30, active: true },
};

export function createOpenApi() {
  const paths = {};
  function endpoint(path, method, summary, { publicAccess = false, body, status = 200, multipart = false } = {}) {
    const operation = { summary, operationId: `${method}${path.replace(/[^a-zA-Z0-9]/g, '_')}`,
      responses: { [status]: { description: 'Thành công' }, 400: { description: 'Dữ liệu không hợp lệ' },
        ...(!publicAccess ? { 401: { description: 'Phiên không hợp lệ' }, 403: { description: 'Không đủ quyền' } } : {}),
        404: { description: 'Không tìm thấy' }, 409: { description: 'Trùng khung giờ hoặc trạng thái đã thay đổi' } },
      ...(publicAccess ? { security: [] } : {}) };
    const parameters = [];
    if (path.includes('{id}')) parameters.push({ name: 'id', in: 'path', required: true, schema: { type: 'string' } });
    if (path.endsWith('/availability')) parameters.push(
      { name: 'date', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
      { name: 'service', in: 'query', schema: { type: 'string', enum: ['in-person'], default: 'in-person' } },
      { name: 'serviceId', in: 'query', schema: { type: 'string' } });
    if (path === '/staff/appointments') parameters.push({ name: 'date', in: 'query', schema: { type: 'string', format: 'date' } });
    if (path === '/appointments' && method === 'post') parameters.push({ name: 'Idempotency-Key', in: 'header', description: 'Dùng lại cùng khóa khi thử lại cùng yêu cầu.', schema: { type: 'string', pattern: '^[a-z0-9_-]{1,128}$' } });
    if (path === '/staff/stats') for (const name of ['from', 'to']) parameters.push({ name, in: 'query', description: 'Gửi cả hai ngày nếu lọc theo kỳ (giờ Việt Nam).', schema: { type: 'string', format: 'date' } });
    if (parameters.length) operation.parameters = parameters;
    if (body) operation.requestBody = { required: true, content: { 'application/json': { schema: { type: 'object' }, example: body } } };
    if (multipart) operation.requestBody = { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } } } };
    (paths[path] ??= {})[method] = operation;
  }
  endpoint('/auth/register', 'post', 'Đăng ký khách hàng; vai trò luôn là patient', { publicAccess: true, body: examples.register, status: 201 });
  endpoint('/auth/login', 'post', 'Đăng nhập và nhận JWT HS256', { publicAccess: true, body: examples.login });
  endpoint('/auth/me', 'get', 'Tài khoản và vai trò hiện tại');
  endpoint('/auth/logout', 'post', 'Thu hồi phiên JWT', { status: 204 });
  endpoint('/profile', 'put', 'Cập nhật hồ sơ cá nhân', { body: examples.profile });
  for (const path of ['/doctors', '/departments', '/services']) endpoint(path, 'get', 'Danh mục phòng khám nha khoa', { publicAccess: true });
  endpoint('/doctors/{id}/availability', 'get', 'Khung giờ trống theo ca, dịch vụ và thời lượng');
  endpoint('/appointments', 'get', 'Lịch hẹn của khách hàng; không chứa chẩn đoán');
  endpoint('/appointments', 'post', 'Đặt lịch nguyên tử, khóa và unique slot chống trùng', { body: examples.appointment, status: 201 });
  endpoint('/appointments/{id}/cancel', 'post', 'Khách hàng hủy lịch của mình', { body: { reason: 'Khách hàng có việc bận' } });
  endpoint('/notifications', 'get', 'Thông báo của tài khoản');
  endpoint('/notifications/{id}/read', 'post', 'Đánh dấu đã đọc', { status: 204 });
  endpoint('/notifications/read-all', 'post', 'Đánh dấu tất cả đã đọc', { status: 204 });
  endpoint('/staff/appointments', 'get', 'Lễ tân/quản trị xem lịch; bác sĩ chỉ xem lịch của mình');
  for (const action of ['confirm', 'check-in', 'cancel', 'reschedule']) endpoint(`/staff/appointments/{id}/${action}`, 'post', `Lễ tân/quản trị: ${action}`,
    { ...(action === 'cancel' ? { body: { reason: 'Khách hàng có việc bận' } } : action === 'reschedule' ? { body: { date: '2026-12-02', time: '09:30' } } : {}) });
  endpoint('/staff/treatments', 'get', 'Bác sĩ/quản trị đọc phiếu, có nhật ký');
  endpoint('/staff/treatments', 'post', 'Bác sĩ phụ trách/quản trị ghi phiếu sau tiếp đón', { body: examples.treatment, status: 201 });
  endpoint('/staff/treatments/{id}', 'put', 'Cập nhật phiếu trước khi lập hóa đơn', { body: examples.treatment });
  endpoint('/staff/appointments/{id}/billing', 'get', 'Lễ tân/quản trị chỉ xem các dòng tính tiền của lượt khám');
  endpoint('/staff/invoices', 'get', 'Lễ tân/quản trị xem hóa đơn');
  endpoint('/staff/invoices', 'post', 'Lập hóa đơn từ dịch vụ đã thực hiện, giá tính ở server', { body: { appointmentId: '<uuid>' }, status: 201 });
  endpoint('/staff/invoices/{id}/pay', 'post', 'Ghi nhận đã thanh toán, không nhân đôi doanh thu khi lặp');
  endpoint('/staff/stats', 'get', 'Quản trị xem lượt khám, doanh thu đã thu, dịch vụ phổ biến');
  endpoint('/staff/services', 'get', 'Quản trị xem cả dịch vụ ngừng');
  endpoint('/staff/services', 'post', 'Quản trị thêm dịch vụ', { body: examples.service, status: 201 });
  endpoint('/staff/services/{id}', 'put', 'Quản trị cập nhật giá, thời lượng, trạng thái', { body: examples.service });
  const doctor = { name: 'Bác sĩ', title: 'BS.', specialty: 'Nha khoa tổng quát', experience: 10, fee: 150000, bio: 'Thông tin chuyên môn', departmentIds: ['general'] };
  endpoint('/staff/doctors', 'post', 'Quản trị thêm bác sĩ và phân công nhóm dịch vụ', { body: doctor, status: 201 });
  endpoint('/staff/doctors/{id}', 'put', 'Quản trị sửa hồ sơ và nhóm dịch vụ của bác sĩ', { body: doctor });
  endpoint('/staff/schedules', 'get', 'Quản trị xem ca làm việc');
  const schedule = { doctorId: '1', date: '2026-12-01', startTime: '17:00', endTime: '19:00' };
  endpoint('/staff/schedules', 'post', 'Quản trị thêm ca không trùng', { body: schedule, status: 201 });
  endpoint('/staff/schedules/{id}', 'put', 'Quản trị cập nhật giờ của ca chưa bắt đầu', { body: schedule });
  endpoint('/staff/schedules/{id}', 'delete', 'Quản trị gỡ ca chưa bắt đầu và không có lịch bị ảnh hưởng', { status: 204 });
  endpoint('/staff/accounts', 'post', 'Quản trị cấp tài khoản nhân viên', { body: { name: 'Bác sĩ mẫu', phone: '0901234567', email: 'doctor@example.com', password: '<8+ ký tự>', role: 'doctor', doctorId: '1' }, status: 201 });
  endpoint('/staff/audit', 'get', 'Quản trị xem nhật ký đọc và sửa phiếu');
  endpoint('/insurance', 'get', 'BHYT cá nhân kế thừa');
  endpoint('/insurance', 'put', 'Lưu thông tin BHYT chưa xác minh', { body: { number: '0123456789', holderName: 'Khách hàng', birthDate: '1995-01-15', registrationPlace: 'Cơ sở đăng ký', validFrom: '2026-01-01', validTo: '2026-12-31' } });
  endpoint('/insurance', 'delete', 'Xóa thẻ BHYT cá nhân', { status: 204 });
  endpoint('/certificates', 'get', 'Giấy khám cá nhân kế thừa');
  endpoint('/certificates', 'post', 'Lưu giấy đã được cấp với tệp đính kèm', { body: { title: 'Giấy khám sức khỏe', issuer: 'Cơ sở cấp', examDate: '2026-11-01', purpose: 'employment', attachment: { id: '<uuid>' } }, status: 201 });
  endpoint('/certificates/{id}', 'delete', 'Xóa giấy cá nhân', { status: 204 });
  endpoint('/attachments', 'post', 'Tải tệp PDF/JPEG/PNG dưới dạng base64, tối đa 3 MB', { body: { name: 'ho-so.pdf', mimeType: 'application/pdf', dataBase64: '<base64>' }, status: 201 });
  endpoint('/files', 'post', 'Tải tệp PDF/JPEG/PNG qua multipart, tối đa 3 MB', { multipart: true, status: 201 });
  for (const path of ['/files/{id}', '/attachments/{id}']) {
    endpoint(path, 'get', 'Tải tệp riêng tư của tài khoản');
    endpoint(path, 'delete', 'Xóa tệp chưa được gắn vào hồ sơ', { status: 204 });
  }
  return { openapi: '3.1.0', info: { title: 'An Tâm Dental Node.js API', version: '1.0.0', description: 'Node.js/Express, JWT, 4 vai trò. Lịch hẹn dùng Asia/Ho_Chi_Minh. Hồ sơ điều trị chỉ bác sĩ phụ trách và quản trị viên được xem.' },
    servers: [{ url: '/api/v1' }], security: [{ bearerAuth: [] }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } }, paths };
}
