/** Same text as migrations/1005_shareholders.sql (a test compares them). Safe to run again. */
export const EQUITY_SCHEMA = String.raw`
CREATE TABLE IF NOT EXISTS equity_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  value JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS equity_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  authorised BIGINT NOT NULL CHECK (authorised > 0),
  par NUMERIC(18,2) CHECK (par > 0),
  votes NUMERIC(12,4) NOT NULL DEFAULT 1 CHECK (votes >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS equity_classes_name ON equity_classes (LOWER(name));
-- user_id is the login with which a shareholder sees their own shares.
CREATE TABLE IF NOT EXISTS equity_holders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('person', 'company')),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Ownership is the sum of the completed rows and is stored nowhere else. No from_id: new shares. No to_id: taken back.
CREATE TABLE IF NOT EXISTS equity_moves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('issue', 'transfer', 'cancel', 'undo')),
  about UUID REFERENCES equity_moves(id),
  class_id UUID NOT NULL REFERENCES equity_classes(id) ON DELETE RESTRICT,
  from_id UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  to_id UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  shares BIGINT NOT NULL CHECK (shares > 0),
  price NUMERIC(18,2) CHECK (price >= 0),
  note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL CHECK (state IN ('asked', 'waiting', 'approved', 'done', 'refused', 'withdrawn')),
  asked_by UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  waits_for UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  body TEXT,
  decided_on DATE,
  reference TEXT,
  first_offer TEXT,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  done_on DATE,
  done_reference TEXT,
  done_by UUID,
  done_at TIMESTAMPTZ,
  closed_by UUID,
  closed_at TIMESTAMPTZ,
  close_reason TEXT,
  CHECK (from_id IS NOT NULL OR to_id IS NOT NULL),
  CHECK (from_id IS DISTINCT FROM to_id),
  CHECK ((kind = 'undo') = (about IS NOT NULL)),
  CHECK (state NOT IN ('approved', 'done') OR (body IS NOT NULL AND decided_on IS NOT NULL AND reference IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK (state <> 'done' OR (done_on IS NOT NULL AND done_reference IS NOT NULL AND done_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS equity_moves_state ON equity_moves (state);
CREATE UNIQUE INDEX IF NOT EXISTS equity_moves_one_undo ON equity_moves (about) WHERE state NOT IN ('refused', 'withdrawn');
CREATE TABLE IF NOT EXISTS equity_dividends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES equity_classes(id) ON DELETE RESTRICT,
  each NUMERIC(18,2) NOT NULL CHECK (each > 0),
  tax NUMERIC(5,2) NOT NULL CHECK (tax BETWEEN 0 AND 100),
  held_on DATE NOT NULL,
  pay_on DATE,
  note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'declared', 'cancelled')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  body TEXT,
  declared_on DATE,
  reference TEXT,
  declared_by UUID,
  declared_at TIMESTAMPTZ,
  closed_by UUID,
  closed_at TIMESTAMPTZ,
  close_reason TEXT,
  CHECK (state <> 'declared' OR (body IS NOT NULL AND declared_on IS NOT NULL AND reference IS NOT NULL))
);
-- Who gets what, written down on the day the dividend is declared.
CREATE TABLE IF NOT EXISTS equity_dividend_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dividend_id UUID NOT NULL REFERENCES equity_dividends(id) ON DELETE RESTRICT,
  holder_id UUID NOT NULL REFERENCES equity_holders(id) ON DELETE RESTRICT,
  shares BIGINT NOT NULL,
  gross NUMERIC(18,0) NOT NULL,
  tax NUMERIC(18,0) NOT NULL,
  net NUMERIC(18,0) NOT NULL,
  UNIQUE (dividend_id, holder_id)
);
-- Money between the company and its shareholders. Undoing one adds a record on the account that cancels it.
CREATE TABLE IF NOT EXISTS equity_money (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('in', 'before', 'other', 'back', 'dividend', 'tax')),
  holder_id UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  move_id UUID REFERENCES equity_moves(id) ON DELETE RESTRICT,
  dividend_id UUID REFERENCES equity_dividends(id) ON DELETE RESTRICT,
  line_id UUID REFERENCES equity_dividend_lines(id) ON DELETE RESTRICT,
  account_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
  amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  paid_on DATE NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  ledger_id UUID UNIQUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  undo_ledger_id UUID UNIQUE,
  undone_by UUID,
  undone_at TIMESTAMPTZ,
  undo_reason TEXT,
  CHECK ((kind IN ('before', 'other')) = (ledger_id IS NULL)),
  CHECK ((kind IN ('dividend', 'tax')) = (dividend_id IS NOT NULL)),
  CHECK ((kind = 'dividend') = (line_id IS NOT NULL)),
  CHECK ((kind IN ('in', 'before', 'other', 'back')) = (move_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS equity_money_once ON equity_money (line_id) WHERE undone_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS equity_money_tax_once ON equity_money (dividend_id) WHERE kind = 'tax' AND undone_at IS NULL;
CREATE INDEX IF NOT EXISTS equity_money_move ON equity_money (move_id);
CREATE TABLE IF NOT EXISTS equity_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES equity_classes(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('issue', 'agreed', 'inside', 'outside')),
  each NUMERIC(18,2) NOT NULL CHECK (each > 0),
  valued_on DATE NOT NULL,
  basis TEXT NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_by UUID,
  removed_at TIMESTAMPTZ
);
-- Resolutions, transfer forms and the like. Kept here so that no public address leads to them.
CREATE TABLE IF NOT EXISTS equity_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holder_id UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  shared BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_by UUID,
  removed_at TIMESTAMPTZ
);
-- The database itself keeps the history, whatever the code does.
CREATE OR REPLACE FUNCTION equity_keep() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.state <> 'done' THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Share records are never deleted, and a completed change is never altered. Correct it with another change.';
END $$;
DROP TRIGGER IF EXISTS equity_moves_keep ON equity_moves;
CREATE TRIGGER equity_moves_keep BEFORE UPDATE OR DELETE ON equity_moves FOR EACH ROW EXECUTE FUNCTION equity_keep();
DROP TRIGGER IF EXISTS equity_holders_keep ON equity_holders;
CREATE TRIGGER equity_holders_keep BEFORE DELETE ON equity_holders FOR EACH ROW EXECUTE FUNCTION equity_keep();
DROP TRIGGER IF EXISTS equity_money_keep ON equity_money;
CREATE TRIGGER equity_money_keep BEFORE DELETE ON equity_money FOR EACH ROW EXECUTE FUNCTION equity_keep();
`;
export const EQUITY_PERMISSIONS = [
  ['shareholders', 'view', 'See shareholders, shares and dividends'],
  ['shareholders', 'manage', 'Add shareholders, prepare share changes and dividends, and keep their papers'],
  ['shareholders', 'approve', 'Approve and complete share changes, declare dividends and change the share settings'],
  ['shareholders', 'pay', 'Record money between the company and its shareholders'],
  ['my_shares', 'view', 'See their own shares, for shareholders with a login'],
];
