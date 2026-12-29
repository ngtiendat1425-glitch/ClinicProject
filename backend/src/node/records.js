import { randomUUID } from 'node:crypto';
import { ApiError, bad, missing } from './errors.js';
import { date, optional, text, today } from './inputs.js';

export class RecordService {
  constructor(db, files) { this.db = db; this.files = files; }

  async insurance(actor) {
    const row = await this.db.get('SELECT card_json FROM insurance_cards WHERE account_id=?', [actor]);
    return row ? JSON.parse(row.card_json) : null;
  }

  async saveInsurance(actor, body) {
    return this.db.transaction(async () => {
      await this.files.lockAccount(actor);
      const number = text(body, 'number', 10, 25).replace(/\s+/g, '').toUpperCase();
      if (!/^(?:\d{10}|[A-Z]{2}\d{13})$/.test(number)) throw bad('Mã BHYT cần gồm 10 chữ số hoặc 2 chữ cái và 13 chữ số.');
      const birthDate = date(text(body, 'birthDate', 10, 10));
      const validFrom = date(text(body, 'validFrom', 10, 10));
      const validTo = date(text(body, 'validTo', 10, 10));
      if (birthDate > today() || validFrom < birthDate || validTo < validFrom) throw bad('Ngày sinh hoặc khoảng thời gian sử dụng thẻ chưa hợp lệ.');
      const previous = await this.insurance(actor);
      const id = previous?.id ?? randomUUID();
      const card = { id, number, holderName: text(body, 'holderName', 2, 100), birthDate,
        registrationPlace: text(body, 'registrationPlace', 3, 200), validFrom, validTo, updatedAt: new Date().toISOString() };
      const attachment = await this.files.replaceRecordAttachment(actor, 'insurance', id, body.attachment);
      if (attachment) card.attachment = attachment;
      if (previous) await this.db.run('UPDATE insurance_cards SET card_json=? WHERE account_id=?', [JSON.stringify(card), actor]);
      else await this.db.run('INSERT INTO insurance_cards(account_id,card_json) VALUES(?,?)', [actor, JSON.stringify(card)]);
      return card;
    });
  }

  async deleteInsurance(actor) {
    return this.db.transaction(async () => {
      await this.files.lockAccount(actor);
      const card = await this.insurance(actor);
      if (!card) return;
      await this.files.replaceRecordAttachment(actor, 'insurance', card.id, null);
      await this.db.run('DELETE FROM insurance_cards WHERE account_id=?', [actor]);
    });
  }

  async certificates(actor) {
    return (await this.db.all('SELECT certificate_json FROM certificates WHERE account_id=?', [actor]))
      .map(row => JSON.parse(row.certificate_json)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addCertificate(actor, body) {
    return this.db.transaction(async () => {
      await this.files.lockAccount(actor);
      const count = await this.db.get('SELECT COUNT(*) AS count FROM certificates WHERE account_id=?', [actor]);
      if (Number(count.count) >= 30) throw new ApiError(409, 'Đã đạt giới hạn 30 giấy khám sức khỏe trong hồ sơ.');
      const purpose = text(body, 'purpose', 1, 30);
      if (!['employment', 'study', 'driving', 'other'].includes(purpose)) throw bad('Mục đích sử dụng chưa hợp lệ.');
      const examDate = date(text(body, 'examDate', 10, 10));
      if (examDate > today()) throw bad('Ngày khám không được ở tương lai.');
      const validUntil = optional(body, 'validUntil', 10);
      if (validUntil && date(validUntil) < examDate) throw bad('Ngày hết hạn cần từ ngày khám trở đi.');
      if (!body.attachment) throw bad('Vui lòng tải bản chụp hoặc PDF giấy khám đã được cấp.');
      const id = randomUUID();
      const result = { id, title: text(body, 'title', 3, 120), purpose, issuer: text(body, 'issuer', 3, 200), examDate,
        notes: optional(body, 'notes', 1000), attachment: await this.files.replaceRecordAttachment(actor, 'certificate', id, body.attachment),
        status: 'unverified', createdAt: new Date().toISOString(), ...(validUntil ? { validUntil } : {}) };
      await this.db.run('INSERT INTO certificates(id,account_id,certificate_json) VALUES(?,?,?)', [id, actor, JSON.stringify(result)]);
      return result;
    });
  }

  async deleteCertificate(actor, id) {
    return this.db.transaction(async () => {
      await this.files.lockAccount(actor);
      if (!await this.db.get('SELECT id FROM certificates WHERE account_id=? AND id=?', [actor, id])) throw missing();
      await this.files.replaceRecordAttachment(actor, 'certificate', id, null);
      await this.db.run('DELETE FROM certificates WHERE id=? AND account_id=?', [id, actor]);
    });
  }
}

export { RecordService as RecordsService };
