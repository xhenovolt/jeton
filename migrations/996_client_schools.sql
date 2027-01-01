-- Which client each DRAIS school belongs to. Jeton also creates this by itself the first time a school is linked.
CREATE TABLE IF NOT EXISTS client_schools (
  school_id BIGINT PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  school_name TEXT NOT NULL,
  linked_by UUID,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_client_schools_client ON client_schools (client_id);
