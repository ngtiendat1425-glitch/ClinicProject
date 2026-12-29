CREATE TABLE booking_requests (
  account_id VARCHAR(36) NOT NULL,
  request_key VARCHAR(128) NOT NULL,
  payload_hash VARCHAR(64) NOT NULL,
  appointment_id VARCHAR(36) NOT NULL,
  PRIMARY KEY (account_id, request_key),
  CONSTRAINT fk_booking_request_account FOREIGN KEY (account_id) REFERENCES patient_accounts(id),
  CONSTRAINT fk_booking_request_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(id)
);

CREATE TABLE treatment_service_terms (
  treatment_id VARCHAR(36) NOT NULL,
  service_id VARCHAR(36) NOT NULL,
  service_name VARCHAR(160) NOT NULL,
  quantity INT NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (treatment_id, service_id),
  CONSTRAINT fk_treatment_terms_service FOREIGN KEY (treatment_id, service_id)
    REFERENCES treatment_services(treatment_id, service_id) ON DELETE CASCADE
);
