-- Store per-entry save activity counts on users for cross-device heatmap sync
ALTER TABLE users ADD COLUMN activity_json TEXT NOT NULL DEFAULT '{}';
