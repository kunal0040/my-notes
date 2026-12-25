-- IP rate-limiting table for Worker firewall
CREATE TABLE IF NOT EXISTS rate_limits (
  ip_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 1,
  window_start INTEGER NOT NULL
);
