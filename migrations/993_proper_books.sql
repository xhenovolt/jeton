-- Proper (double-entry) books, kept beside the existing money tables.
-- Nothing existing is changed. Jeton also creates these tables itself when the books are opened;
-- src/lib/books/schema.js holds the same text. To undo: 993_proper_books_down.sql.

-- One row. Nothing may be dated before start_date, or on or before closed_through.
CREATE TABLE IF NOT EXISTS gl_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  start_date DATE NOT NULL,
  closed_through DATE,
  year_start_month SMALLINT NOT NULL DEFAULT 1 CHECK (year_start_month BETWEEN 1 AND 12),
  opened_by UUID,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chart of accounts. role is how the code finds the accounts it needs; renaming is safe.
CREATE TABLE IF NOT EXISTS gl_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(10) NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type VARCHAR(10) NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'income', 'expense')),
  role VARCHAR(20) UNIQUE,
  money_account_id UUID UNIQUE REFERENCES accounts(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gl_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  entry_date DATE NOT NULL,
  description TEXT NOT NULL,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('opening', 'money', 'manual', 'moved', 'spread', 'earned', 'reversal')),
  about UUID REFERENCES gl_entries(id),
  source TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS gl_entries_date ON gl_entries (entry_date);
CREATE INDEX IF NOT EXISTS gl_entries_about ON gl_entries (about);
CREATE UNIQUE INDEX IF NOT EXISTS gl_entries_one_reversal ON gl_entries (about) WHERE kind = 'reversal';

-- Amounts are in UGX. native_* is the signed amount in the money account's own currency.
CREATE TABLE IF NOT EXISTS gl_lines (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id UUID NOT NULL REFERENCES gl_entries(id),
  account_id UUID NOT NULL REFERENCES gl_accounts(id),
  debit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  native_amount NUMERIC(18,2),
  native_currency VARCHAR(3),
  rate NUMERIC(18,6),
  CHECK ((debit > 0) <> (credit > 0))
);
CREATE INDEX IF NOT EXISTS gl_lines_entry ON gl_lines (entry_id);
CREATE INDEX IF NOT EXISTS gl_lines_account ON gl_lines (account_id);

-- Which entry stands for which money record now. mark tells when the record has changed.
CREATE TABLE IF NOT EXISTS gl_sources (key TEXT PRIMARY KEY, entry_id UUID NOT NULL REFERENCES gl_entries(id), mark TEXT NOT NULL);

-- Which account a spending category belongs to, where it was chosen by hand.
CREATE TABLE IF NOT EXISTS gl_categories (category TEXT PRIMARY KEY, account_id UUID NOT NULL REFERENCES gl_accounts(id));

-- Income paid in advance, counted day by day over the time it covers.
CREATE TABLE IF NOT EXISTS gl_spreads (
  entry_id UUID PRIMARY KEY REFERENCES gl_entries(id),
  income_account_id UUID NOT NULL REFERENCES gl_accounts(id),
  amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  earned NUMERIC(18,2) NOT NULL DEFAULT 0,
  from_date DATE NOT NULL,
  to_date DATE NOT NULL,
  earned_to DATE,
  CHECK (to_date >= from_date)
);

-- The database itself keeps these rules, whatever the code does.
CREATE OR REPLACE FUNCTION gl_keep() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Entries in the books are never changed or deleted. Reverse them instead.';
END $$;

CREATE OR REPLACE FUNCTION gl_entry_date() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE s gl_settings%ROWTYPE;
BEGIN
  SELECT * INTO s FROM gl_settings WHERE id = 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'The books are not open yet.'; END IF;
  IF NEW.entry_date < s.start_date THEN RAISE EXCEPTION 'The books start on %.', s.start_date; END IF;
  IF NEW.entry_date <= s.closed_through THEN RAISE EXCEPTION 'The books are closed up to %.', s.closed_through; END IF;
  NEW.created_at := NOW();
  RETURN NEW;
END $$;

-- Lines belong to the same save as their entry, so nothing can be added to an old one.
CREATE OR REPLACE FUNCTION gl_line_entry() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM gl_entries WHERE id = NEW.entry_id AND created_at = NOW()) THEN
    RAISE EXCEPTION 'Lines cannot be added to an entry that is already in the books.';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION gl_balanced() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE d NUMERIC; c NUMERIC; n INT;
BEGIN
  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*) INTO d, c, n FROM gl_lines WHERE entry_id = NEW.id;
  IF n < 2 OR d <> c THEN RAISE EXCEPTION 'Entry % does not balance: % in, % out.', NEW.number, d, c; END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS gl_entries_keep ON gl_entries;
CREATE TRIGGER gl_entries_keep BEFORE UPDATE OR DELETE ON gl_entries FOR EACH ROW EXECUTE FUNCTION gl_keep();
DROP TRIGGER IF EXISTS gl_lines_keep ON gl_lines;
CREATE TRIGGER gl_lines_keep BEFORE UPDATE OR DELETE ON gl_lines FOR EACH ROW EXECUTE FUNCTION gl_keep();
DROP TRIGGER IF EXISTS gl_lines_empty ON gl_lines;
CREATE TRIGGER gl_lines_empty BEFORE TRUNCATE ON gl_lines EXECUTE FUNCTION gl_keep();
DROP TRIGGER IF EXISTS gl_entries_date_ok ON gl_entries;
CREATE TRIGGER gl_entries_date_ok BEFORE INSERT ON gl_entries FOR EACH ROW EXECUTE FUNCTION gl_entry_date();
DROP TRIGGER IF EXISTS gl_lines_entry_ok ON gl_lines;
CREATE TRIGGER gl_lines_entry_ok BEFORE INSERT ON gl_lines FOR EACH ROW EXECUTE FUNCTION gl_line_entry();
DROP TRIGGER IF EXISTS gl_entries_balanced ON gl_entries;
CREATE CONSTRAINT TRIGGER gl_entries_balanced AFTER INSERT ON gl_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gl_balanced();
