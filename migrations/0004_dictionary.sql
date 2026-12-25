-- Per-user Personal Dictionary table
CREATE TABLE IF NOT EXISTS dictionary_words (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  word TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_dict_user_updated ON dictionary_words(user_id, updated_at);
