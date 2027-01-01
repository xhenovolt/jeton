-- 997: a record of every script run from Admin, Database: what it was, who ran it, and whether it worked.
-- Jeton makes this table by itself the first time the page is used.
CREATE TABLE IF NOT EXISTS database_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file TEXT,
  checksum CHAR(64) NOT NULL,
  sql TEXT NOT NULL,
  statements INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'success', 'failed')),
  error TEXT,
  ms INT,
  run_by UUID,
  run_by_email TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_database_runs_file ON database_runs (file, id);
