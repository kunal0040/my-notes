-- Add wrapped per-user data_key and password_resets table for 6-digit OTP recovery
ALTER TABLE users ADD COLUMN data_key_enc TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS password_resets (
  email TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
