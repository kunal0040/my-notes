-- Add multi-user accounts and Books (chapter/part-wise organization)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT DEFAULT NULL
);

ALTER TABLE entries ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE entries ADD COLUMN book_id TEXT DEFAULT NULL;
ALTER TABLE entries ADD COLUMN part_title TEXT NOT NULL DEFAULT '';
ALTER TABLE entries ADD COLUMN chapter_title TEXT NOT NULL DEFAULT '';
ALTER TABLE entries ADD COLUMN chapter_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_entries_user_updated ON entries(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_books_user_updated ON books(user_id, updated_at);
