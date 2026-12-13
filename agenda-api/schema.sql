CREATE TABLE IF NOT EXISTS grant_store (
  slot TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  token TEXT
);
INSERT OR IGNORE INTO grant_store (slot, version) VALUES
  ('lucas-google', 'initial'),
  ('lucas-microsoft', 'initial'),
  ('amanda-google', 'initial'),
  ('amanda-microsoft', 'initial');

CREATE TABLE IF NOT EXISTS oauth_state (
  id TEXT PRIMARY KEY,
  slot TEXT NOT NULL,
  verifier TEXT NOT NULL,
  expires INTEGER NOT NULL,
  version TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS oauth_state_expiry ON oauth_state(expires);

CREATE TABLE IF NOT EXISTS beach (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  start TEXT,
  end TEXT,
  title TEXT
);
CREATE INDEX IF NOT EXISTS beach_dates ON beach(end, start);
