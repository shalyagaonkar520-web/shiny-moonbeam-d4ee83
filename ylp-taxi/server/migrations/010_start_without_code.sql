-- The rider starts the ride with one tap at the pickup. The admin can ask for the customer's 4-digit code again.
ALTER TABLE ride_rules_settings ADD COLUMN otp_required BOOLEAN NOT NULL DEFAULT false;
