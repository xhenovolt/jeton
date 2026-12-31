-- The key Jeton signs its DRAIS Control Center requests with. Jeton also creates this table itself.
CREATE TABLE IF NOT EXISTS drais_control_key (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_key_encrypted TEXT NOT NULL,   -- locked with ENCRYPTION_KEY
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
