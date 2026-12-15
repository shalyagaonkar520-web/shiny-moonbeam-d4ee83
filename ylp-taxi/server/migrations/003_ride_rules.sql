-- Location checks the admin can switch on and off. Append-only: the newest row is in force.
CREATE TABLE ride_rules_settings (
  id                      SERIAL PRIMARY KEY,
  otp_near_required       BOOLEAN NOT NULL DEFAULT true,   -- driver must be near the pickup to enter the OTP
  otp_near_m              INTEGER NOT NULL DEFAULT 500 CHECK (otp_near_m BETWEEN 50 AND 50000),
  complete_near_required  BOOLEAN NOT NULL DEFAULT true,   -- driver must be near the destination to complete
  complete_near_m         INTEGER NOT NULL DEFAULT 500 CHECK (complete_near_m BETWEEN 50 AND 50000),
  updated_by              INTEGER REFERENCES users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ride_rules_settings (otp_near_required, otp_near_m, complete_near_required, complete_near_m) VALUES (true, 500, true, 500);
