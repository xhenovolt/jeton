/** Same text as migrations/1000_payroll.sql (a test compares them). */
export const PAYROLL_SCHEMA = `
CREATE TABLE IF NOT EXISTS payroll_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  value JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- The salary itself stays in staff.salary.
CREATE TABLE IF NOT EXISTS payroll_people (
  staff_id UUID PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE,
  value JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS payroll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month CHAR(7) NOT NULL,
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'approved')),
  settings JSONB NOT NULL,
  cost_date DATE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  changed_by UUID,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  CHECK (state = 'draft' OR cost_date IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_payroll_runs_month ON payroll_runs (month);
-- Salaries, PAYE, NSSF, local service tax and advances that were really paid. Undoing one adds a record that cancels it.
CREATE TABLE IF NOT EXISTS payroll_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('pay', 'paye', 'nssf', 'lst', 'advance')),
  run_id UUID REFERENCES payroll_runs(id) ON DELETE RESTRICT,
  month CHAR(7),
  advance_id UUID,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  paid_on DATE NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  expense_id UUID NOT NULL,
  ledger_id UUID NOT NULL UNIQUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  undo_ledger_id UUID UNIQUE,
  undone_by UUID,
  undone_at TIMESTAMPTZ,
  undo_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_payroll_payments_run ON payroll_payments (run_id);
CREATE INDEX IF NOT EXISTS idx_payroll_payments_month ON payroll_payments (month, kind);
CREATE TABLE IF NOT EXISTS payroll_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  staff_id UUID REFERENCES staff(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  person JSONB NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  basic NUMERIC(15,0) NOT NULL,
  extras JSONB NOT NULL DEFAULT '[]',
  paye_hand NUMERIC(15,0),
  gross NUMERIC(15,0) NOT NULL,
  taken NUMERIC(15,0) NOT NULL,
  counted NUMERIC(15,0) NOT NULL,
  paye NUMERIC(15,0) NOT NULL,
  lst NUMERIC(15,0) NOT NULL,
  nssf_worker NUMERIC(15,0) NOT NULL,
  nssf_company NUMERIC(15,0) NOT NULL,
  advance NUMERIC(15,0) NOT NULL,
  net NUMERIC(15,0) NOT NULL,
  pay_state TEXT NOT NULL DEFAULT 'unpaid' CHECK (pay_state IN ('unpaid', 'sent', 'failed', 'paid')),
  pay_note TEXT NOT NULL DEFAULT '',
  payment_id UUID REFERENCES payroll_payments(id) ON DELETE RESTRICT,
  UNIQUE (run_id, staff_id),
  CHECK (pay_state <> 'paid' OR payment_id IS NOT NULL OR net = 0)
);
CREATE INDEX IF NOT EXISTS idx_payroll_lines_staff ON payroll_lines (staff_id);
-- How much of each advance a pay run takes back.
CREATE TABLE IF NOT EXISTS payroll_recoveries (
  line_id UUID NOT NULL REFERENCES payroll_lines(id) ON DELETE CASCADE,
  advance_id UUID NOT NULL,
  amount NUMERIC(15,0) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (line_id, advance_id)
);
CREATE INDEX IF NOT EXISTS idx_payroll_recoveries_advance ON payroll_recoveries (advance_id);
-- How much of an advance is taken back each month. Empty: all of it from the next salary.
CREATE TABLE IF NOT EXISTS payroll_advance_terms (
  advance_id UUID PRIMARY KEY,
  per_month NUMERIC(15,0) NOT NULL CHECK (per_month > 0)
);
`;
export const PAYROLL_PERMISSIONS = [['view', 'See payroll, salaries and payslips of everybody'], ['manage', 'Set up pay, prepare pay runs and ask for advances'], ['approve', 'Approve pay runs and change the payroll settings'], ['pay', 'Record that salaries, advances, PAYE and NSSF were paid']];
