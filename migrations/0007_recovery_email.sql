-- Add recovery_email to users so users can sign in & recover with a secondary email
ALTER TABLE users ADD COLUMN recovery_email TEXT DEFAULT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_recovery_email
  ON users(recovery_email)
  WHERE recovery_email IS NOT NULL;
