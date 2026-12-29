CREATE TABLE schedule_day_overrides (
  doctor_id VARCHAR(36) NOT NULL,
  work_date VARCHAR(10) NOT NULL,
  PRIMARY KEY (doctor_id, work_date),
  CONSTRAINT fk_schedule_override_doctor FOREIGN KEY (doctor_id) REFERENCES doctor_locks(id)
);
