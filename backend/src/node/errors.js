export class ApiError extends Error {
  constructor(status, message) { super(message); this.name = 'ApiError'; this.status = status; }
}
export const bad = message => new ApiError(400, message);
export const missing = () => new ApiError(404, 'Không tìm thấy dữ liệu.');

export function problem(error, requestId) {
  const code = error?.code;
  if (error instanceof ApiError) return { status: error.status, detail: error.message, requestId };
  if (['ER_DUP_ENTRY', 'SQLITE_CONSTRAINT_UNIQUE', 'SQLITE_CONSTRAINT_PRIMARYKEY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(code)
    || (code === 'ERR_SQLITE_ERROR' && /UNIQUE constraint failed|database is locked/.test(error.message))) {
    return { status: 409, detail: 'Dữ liệu hoặc khung giờ đã được sử dụng. Vui lòng tải lại và thử lại.', requestId };
  }
  if (error?.type === 'entity.too.large' || code === 'LIMIT_FILE_SIZE') return { status: 413, detail: 'Tệp hoặc nội dung tải lên quá lớn.', requestId };
  if (error instanceof SyntaxError && error?.type === 'entity.parse.failed') return { status: 400, detail: 'Nội dung JSON không hợp lệ.', requestId };
  if (typeof code === 'string' && code.startsWith('LIMIT_')) return { status: 400, detail: 'Dữ liệu tải lên không hợp lệ.', requestId };
  return { status: 500, detail: 'Máy chủ chưa thể hoàn tất yêu cầu. Vui lòng thử lại.', requestId };
}
