-- Add display_name to users for Name + Email registration
ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT '';
