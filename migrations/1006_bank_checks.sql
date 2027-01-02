-- Checking a bank, mobile money or cash account against its statement.
-- account_id is the account in Accounting. left_over: what was still different when the check was finished, with the reason in note.
CREATE TABLE IF NOT EXISTS bank_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES gl_accounts(id),
  until_day DATE NOT NULL,
  statement NUMERIC(18,2) NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  left_over NUMERIC(18,2),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  done_by UUID,
  done_at TIMESTAMPTZ,
  CHECK (done_at IS NULL OR (left_over IS NOT NULL AND (left_over = 0 OR note <> '')))
);
CREATE UNIQUE INDEX IF NOT EXISTS bank_checks_one_open ON bank_checks (account_id) WHERE done_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_checks_day ON bank_checks (account_id, until_day) WHERE done_at IS NOT NULL;
-- The lines of Accounting that are on a statement. Each line is on one statement only.
CREATE TABLE IF NOT EXISTS bank_check_lines (
  line_id BIGINT PRIMARY KEY REFERENCES gl_lines(id),
  check_id UUID NOT NULL REFERENCES bank_checks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS bank_check_lines_check ON bank_check_lines (check_id);
