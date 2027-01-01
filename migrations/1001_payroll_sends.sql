-- Salaries sent through MarzPay. Needs 984, 985 and 1000. Only adds tables; the program also makes them by itself.
-- Salaries sent through MarzPay. The id is the reference MarzPay gets, so the same payment cannot go out twice.
CREATE TABLE IF NOT EXISTS payroll_sends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID REFERENCES payroll_runs(id) ON DELETE SET NULL,
  line_id UUID REFERENCES payroll_lines(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  wallet_id UUID NOT NULL REFERENCES marzpay_accounts(id) ON DELETE RESTRICT,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  way TEXT NOT NULL CHECK (way IN ('mobile', 'bank')),
  place TEXT NOT NULL,
  number TEXT NOT NULL,
  owner TEXT,
  amount NUMERIC(15,0) NOT NULL CHECK (amount > 0),
  charge NUMERIC(15,0),
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'asked', 'sent', 'review', 'done', 'failed', 'cancelled', 'undone')),
  reason TEXT NOT NULL DEFAULT '',
  marz_uuid UUID UNIQUE,
  payment_id UUID REFERENCES payroll_payments(id) ON DELETE RESTRICT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  asked_at TIMESTAMPTZ,
  checked_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  CHECK (state <> 'done' OR payment_id IS NOT NULL)
);
-- One payment at a time for each salary, whoever presses and however often.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_sends_line ON payroll_sends (line_id) WHERE state IN ('queued', 'asked', 'sent', 'review', 'done');
CREATE INDEX IF NOT EXISTS idx_payroll_sends_run ON payroll_sends (run_id, created_at);
-- Names MarzPay gave for a phone number or bank account. It charges for asking, so the answer is kept.
CREATE TABLE IF NOT EXISTS payroll_owners (
  place TEXT NOT NULL,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (place, number)
);
