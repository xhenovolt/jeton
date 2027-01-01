-- Money that moved through DRAIS, and which money records in Jeton stand for it. Adds tables only.
-- Jeton also creates these tables itself when DRAIS money is switched on.
CREATE TABLE IF NOT EXISTS drais_money_setup (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_on BOOLEAN NOT NULL DEFAULT TRUE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  system_id UUID REFERENCES systems(id) ON DELETE SET NULL,
  start_date DATE NOT NULL,
  sms_from DATE,
  now JSONB,
  pulled_at TIMESTAMPTZ,
  last_error TEXT,
  last_error_at TIMESTAMPTZ,
  changed_by UUID,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS drais_money (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('online', 'recorded', 'out')),
  day DATE NOT NULL,
  data JSONB NOT NULL,
  charge NUMERIC(15,2),
  choice JSONB,
  waiting TEXT,
  already BOOLEAN NOT NULL DEFAULT FALSE,
  mark TEXT,
  missing_since TIMESTAMPTZ,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_drais_money_day ON drais_money (day DESC, key);
CREATE TABLE IF NOT EXISTS drais_money_rows (
  ledger_id UUID PRIMARY KEY REFERENCES ledger(id) ON DELETE RESTRICT,
  key TEXT NOT NULL REFERENCES drais_money(key) ON DELETE RESTRICT,
  part TEXT NOT NULL,
  role TEXT,
  from_date DATE,
  to_date DATE,
  undone BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_drais_money_rows_key ON drais_money_rows (key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_drais_money_rows_live ON drais_money_rows (key, part) WHERE NOT undone;
CREATE TABLE IF NOT EXISTS drais_money_places (
  place TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  choice JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS drais_money_sms (
  month TEXT PRIMARY KEY,
  units INTEGER NOT NULL,
  cost_each NUMERIC(10,2),
  complete BOOLEAN NOT NULL DEFAULT FALSE
);
