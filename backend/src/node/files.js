import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import path from 'node:path';
import { ApiError, bad, missing } from './errors.js';
import { text } from './inputs.js';

export const MAX_FILE_BYTES = 3 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const signatures = {
  'application/pdf': Buffer.from([37, 80, 68, 70, 45]),
  'image/jpeg': Buffer.from([255, 216, 255]),
  'image/png': Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const publicFile = row => ({ id: row.id, name: row.original_name, mimeType: row.mime_type, size: Number(row.size_bytes), uri: `/files/${row.id}` });

export function matchesSignature(bytes, mimeType) {
  const expected = signatures[mimeType];
  return !!expected && bytes.length >= expected.length && bytes.subarray(0, expected.length).equals(expected);
}

export function validateFile(name, mimeType, bytes) {
  if (typeof name !== 'string' || !name.trim() || !name.isWellFormed() || name.length > 180 || /[\\/\p{Cc}]/u.test(name)) throw bad('Tên tệp không hợp lệ.');
  if (!Object.hasOwn(signatures, mimeType)) throw bad('Chỉ chấp nhận tệp PDF, JPEG hoặc PNG.');
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_FILE_BYTES) throw new ApiError(413, 'Tệp tải lên cần có dung lượng lớn hơn 0 và không quá 3 MB.');
  const extension = mimeType === 'application/pdf' ? /\.pdf$/i : mimeType === 'image/png' ? /\.png$/i : /\.jpe?g$/i;
  if (!extension.test(name) || !matchesSignature(bytes, mimeType)) throw bad('Nội dung tệp không khớp định dạng PDF, JPEG hoặc PNG.');
}

export class FileService {
  constructor(db, config) {
    this.db = db;
    this.requestedRoot = path.resolve(config.uploadsPath);
    this.ready = null;
  }

  async init() {
    if (!this.ready) this.ready = (async () => {
      await mkdir(this.requestedRoot, { recursive: true, mode: 0o700 });
      this.root = await realpath(this.requestedRoot);
    })();
    await this.ready;
  }

  async ownedPath(diskName) {
    await this.init();
    if (typeof diskName !== 'string' || !/^[0-9a-f-]{36}\.(?:pdf|png|jpg)$/.test(diskName)) throw missing();
    const target = path.resolve(this.root, diskName);
    if (path.dirname(target) !== this.root) throw missing();
    return target;
  }

  async removeDisk(target) {
    try { await unlink(target); }
    catch (error) {
      if (error.code !== 'ENOENT') console.warn('Private record file cleanup will require retry.');
    }
  }

  async lockAccount(actor) {
    if (!await this.db.get('SELECT id FROM patient_accounts WHERE id=? FOR UPDATE', [actor])) throw missing();
  }

  async upload(actor, body) {
    const name = text(body, 'name', 1, 180);
    const mimeType = text(body, 'mimeType', 1, 80);
    const encoded = body.dataBase64;
    if (typeof encoded !== 'string' || !encoded || encoded.length > 4 * Math.ceil(MAX_FILE_BYTES / 3)) throw new ApiError(413, 'Tệp tải lên cần có dung lượng không quá 3 MB.');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) throw bad('Dữ liệu tệp base64 không hợp lệ.');
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) throw bad('Dữ liệu tệp base64 không hợp lệ.');
    return this.store(actor, name, mimeType, bytes);
  }

  async uploadMultipart(actor, file) {
    if (!file) throw new ApiError(413, 'Vui lòng chọn tệp tải lên không quá 3 MB.');
    return this.store(actor, file.name, file.mimeType, Buffer.from(file.bytes));
  }

  async store(actor, name, mimeType, bytes) {
    validateFile(name, mimeType, bytes);
    return this.db.transaction(async () => {
      await this.lockAccount(actor);
      const count = await this.db.get('SELECT COUNT(*) AS count FROM record_files WHERE account_id=?', [actor]);
      if (Number(count.count) >= 40) throw new ApiError(409, 'Đã đạt giới hạn tệp trong hồ sơ. Vui lòng xóa các bản lưu không còn cần dùng.');
      const id = randomUUID();
      const extension = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
      const diskName = `${id}.${extension}`;
      const target = await this.ownedPath(diskName);
      try {
        const handle = await open(target, 'wx', 0o600);
        this.db.afterRollback(() => this.removeDisk(target));
        try { await handle.writeFile(bytes); }
        finally { await handle.close(); }
      }
      catch { throw new ApiError(503, 'Chưa lưu được tệp. Vui lòng thử lại sau.'); }
      await this.db.run('INSERT INTO record_files(id,account_id,original_name,mime_type,size_bytes,disk_name,sha256,created_at) VALUES(?,?,?,?,?,?,?,?)',
        [id, actor, name, mimeType, bytes.length, diskName, digest(bytes), new Date().toISOString()]);
      return { id, name, mimeType, size: bytes.length, uri: `/files/${id}` };
    });
  }

  async ownedFile(actor, id, lock = false) {
    if (typeof id !== 'string' || !uuid.test(id)) throw missing();
    const row = await this.db.get(`SELECT id,original_name,mime_type,size_bytes,disk_name,sha256 FROM record_files WHERE id=? AND account_id=?${lock ? ' FOR UPDATE' : ''}`, [id, actor]);
    if (!row) throw missing();
    return row;
  }

  async trustedAttachment(actor, candidate) {
    if (!candidate || typeof candidate !== 'object' || typeof candidate.id !== 'string') throw bad('Tệp đính kèm cần là tệp đã tải lên hồ sơ của bạn.');
    return publicFile(await this.ownedFile(actor, candidate.id));
  }

  async download(actor, id) {
    const row = await this.ownedFile(actor, id);
    const target = await this.ownedPath(row.disk_name);
    let bytes;
    try {
      const info = await lstat(target);
      if (!info.isFile() || info.isSymbolicLink() || info.size !== Number(row.size_bytes)) throw missing();
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const opened = await handle.stat();
        if (!opened.isFile() || opened.size !== Number(row.size_bytes)) throw missing();
        bytes = await handle.readFile();
      } finally { await handle.close(); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw missing();
    }
    if (digest(bytes) !== row.sha256 || !matchesSignature(bytes, row.mime_type)) throw new ApiError(503, 'Tệp lưu trữ cần được kiểm tra lại. Vui lòng liên hệ phòng khám.');
    return { bytes, name: row.original_name, mimeType: row.mime_type };
  }

  async replaceRecordAttachment(actor, recordType, recordId, candidate) {
    const next = candidate == null ? null : await this.trustedAttachment(actor, candidate);
    const nextId = next?.id;
    if (nextId) {
      await this.ownedFile(actor, nextId, true);
      const link = await this.db.get('SELECT record_type,record_id FROM record_file_links WHERE file_id=?', [nextId]);
      if (link && (link.record_type !== recordType || link.record_id !== recordId)) throw new ApiError(409, 'Tệp này đã được dùng trong một bản lưu khác. Vui lòng tải một bản sao mới.');
    }
    const previous = await this.db.all('SELECT file_id FROM record_file_links WHERE account_id=? AND record_type=? AND record_id=?', [actor, recordType, recordId]);
    for (const row of previous) if (row.file_id !== nextId) {
      await this.db.run('DELETE FROM record_file_links WHERE file_id=? AND account_id=?', [row.file_id, actor]);
      await this.retire(actor, row.file_id);
    }
    if (nextId && !previous.some(row => row.file_id === nextId)) await this.db.run('INSERT INTO record_file_links(file_id,account_id,record_type,record_id) VALUES(?,?,?,?)', [nextId, actor, recordType, recordId]);
    return next;
  }

  async retire(actor, id) {
    const row = await this.ownedFile(actor, id, true);
    const target = await this.ownedPath(row.disk_name);
    await this.db.run('DELETE FROM record_files WHERE id=? AND account_id=?', [id, actor]);
    this.db.afterCommit(() => this.removeDisk(target));
  }

  async deleteOrphan(actor, id) {
    return this.db.transaction(async () => {
      await this.lockAccount(actor);
      await this.ownedFile(actor, id, true);
      const count = await this.db.get('SELECT COUNT(*) AS count FROM record_file_links WHERE file_id=?', [id]);
      if (Number(count.count)) throw new ApiError(409, 'Tệp đang được dùng trong hồ sơ. Hãy xóa bản lưu tương ứng trước.');
      await this.retire(actor, id);
    });
  }
}
