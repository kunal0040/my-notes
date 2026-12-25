-- Add pin support to books
ALTER TABLE books ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;
