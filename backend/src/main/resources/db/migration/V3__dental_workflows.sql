ALTER TABLE patient_accounts ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'patient';
ALTER TABLE patient_accounts ADD COLUMN doctor_id VARCHAR(36);

CREATE TABLE dental_doctors (
  id VARCHAR(36) PRIMARY KEY,
  doctor_json TEXT NOT NULL,
  CONSTRAINT fk_dental_doctor_lock FOREIGN KEY (id) REFERENCES doctor_locks(id)
);
CREATE TABLE dental_services (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  price BIGINT NOT NULL,
  duration_minutes INT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT ck_service_price CHECK (price >= 0),
  CONSTRAINT ck_service_duration CHECK (duration_minutes BETWEEN 5 AND 240)
);
CREATE TABLE work_schedules (
  id VARCHAR(36) PRIMARY KEY,
  doctor_id VARCHAR(36) NOT NULL,
  work_date VARCHAR(10) NOT NULL,
  start_time VARCHAR(5) NOT NULL,
  end_time VARCHAR(5) NOT NULL,
  CONSTRAINT fk_schedule_doctor FOREIGN KEY (doctor_id) REFERENCES doctor_locks(id),
  CONSTRAINT uq_schedule UNIQUE (doctor_id,work_date,start_time)
);
CREATE TABLE appointment_slots (
  doctor_id VARCHAR(36) NOT NULL,
  starts_at BIGINT NOT NULL,
  appointment_id VARCHAR(36) NOT NULL,
  PRIMARY KEY (doctor_id, starts_at),
  CONSTRAINT fk_slot_doctor FOREIGN KEY (doctor_id) REFERENCES doctor_locks(id),
  CONSTRAINT fk_slot_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(id)
);
CREATE INDEX ix_slot_appointment ON appointment_slots(appointment_id);
CREATE TABLE clinic_notifications (
  id VARCHAR(36) PRIMARY KEY,
  account_id VARCHAR(36) NOT NULL,
  notification_json TEXT NOT NULL,
  CONSTRAINT fk_notification_account FOREIGN KEY (account_id) REFERENCES patient_accounts(id)
);
CREATE TABLE treatments (
  id VARCHAR(36) PRIMARY KEY,
  appointment_id VARCHAR(36) NOT NULL UNIQUE,
  doctor_id VARCHAR(36) NOT NULL,
  diagnosis VARCHAR(2000) NOT NULL,
  tooth_numbers VARCHAR(200) NOT NULL,
  notes VARCHAR(4000) NOT NULL,
  follow_up VARCHAR(500) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  CONSTRAINT fk_treatment_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  CONSTRAINT fk_treatment_doctor FOREIGN KEY (doctor_id) REFERENCES doctor_locks(id)
);
CREATE TABLE treatment_services (
  treatment_id VARCHAR(36) NOT NULL,
  service_id VARCHAR(36) NOT NULL,
  PRIMARY KEY (treatment_id,service_id),
  CONSTRAINT fk_treatment_line FOREIGN KEY (treatment_id) REFERENCES treatments(id),
  CONSTRAINT fk_treatment_service FOREIGN KEY (service_id) REFERENCES dental_services(id)
);
CREATE TABLE invoices (
  id VARCHAR(36) PRIMARY KEY,
  appointment_id VARCHAR(36) NOT NULL UNIQUE,
  status VARCHAR(20) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  paid_at VARCHAR(40),
  CONSTRAINT fk_invoice_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(id)
);
CREATE TABLE invoice_items (
  invoice_id VARCHAR(36) NOT NULL,
  service_id VARCHAR(36) NOT NULL,
  service_name VARCHAR(160) NOT NULL,
  quantity INT NOT NULL,
  unit_price BIGINT NOT NULL,
  PRIMARY KEY(invoice_id,service_id),
  CONSTRAINT fk_invoice_item FOREIGN KEY (invoice_id) REFERENCES invoices(id),
  CONSTRAINT fk_invoice_service FOREIGN KEY (service_id) REFERENCES dental_services(id),
  CONSTRAINT ck_invoice_quantity CHECK (quantity > 0),
  CONSTRAINT ck_invoice_price CHECK (unit_price >= 0)
);
CREATE TABLE record_audit (
  id VARCHAR(36) PRIMARY KEY,
  actor_id VARCHAR(36) NOT NULL,
  treatment_id VARCHAR(36) NOT NULL,
  action VARCHAR(30) NOT NULL,
  occurred_at VARCHAR(40) NOT NULL,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES patient_accounts(id),
  CONSTRAINT fk_audit_treatment FOREIGN KEY (treatment_id) REFERENCES treatments(id)
);
CREATE TABLE email_outbox (
  id VARCHAR(36) PRIMARY KEY,
  appointment_id VARCHAR(36) NOT NULL,
  kind VARCHAR(30) NOT NULL,
  recipient VARCHAR(254) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  sent_at VARCHAR(40),
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT fk_email_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  CONSTRAINT uq_appointment_email UNIQUE (appointment_id,kind)
);
