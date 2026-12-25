-- Add second recovery email (recovery_email_2) to users
ALTER TABLE users ADD COLUMN recovery_email_2 TEXT DEFAULT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_recovery_email_2
  ON users(recovery_email_2)
  WHERE recovery_email_2 IS NOT NULL;
