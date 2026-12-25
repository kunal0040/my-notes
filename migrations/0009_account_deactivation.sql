-- Add 30-day deactivation & 28th-day reminder tracking
ALTER TABLE users ADD COLUMN deactivated_at TEXT DEFAULT NULL;
ALTER TABLE users ADD COLUMN delete_scheduled_at TEXT DEFAULT NULL;
ALTER TABLE users ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0;
