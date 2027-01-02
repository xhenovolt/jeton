/** The same as migrations/1003_payment_approvals.sql, so the tables can also be made on first use. */
export const APPROVALS_SCHEMA = `-- Payments above an amount wait until a second person approves. Switched off until a superadmin switches it on.
CREATE TABLE IF NOT EXISTS payment_approval_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  value JSONB NOT NULL,
  changed_by UUID,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- mark: a fingerprint of exactly what was asked, so an approval cannot be used for anything else.
-- body: what to send again once approved. Empty when the person has to do it again with their password.
CREATE TABLE IF NOT EXISTS payment_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asked_by UUID NOT NULL,
  kind TEXT NOT NULL,
  what TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '[]',
  link TEXT,
  amount NUMERIC(18,2) NOT NULL,
  currency TEXT NOT NULL,
  ugx NUMERIC(18,0),
  mark TEXT NOT NULL,
  method TEXT,
  path TEXT,
  body JSONB,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'approved', 'rejected', 'withdrawn', 'using', 'used', 'unclear')),
  reason TEXT NOT NULL DEFAULT '',
  client_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_by UUID,
  decided_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ,
  CHECK (decided_by IS NULL OR decided_by <> asked_by)
);
-- The same request waits once, however often the button is pressed.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_approvals_open ON payment_approvals (asked_by, mark) WHERE state IN ('waiting', 'approved', 'using');
CREATE INDEX IF NOT EXISTS idx_payment_approvals_list ON payment_approvals (created_at DESC);`;

/** The same as migrations/1008_payment_sums.sql. */
export const SUMS_SCHEMA = `-- Payments below the approval limit, so that several small ones can be added up. Only used when that is switched on.
CREATE TABLE IF NOT EXISTS payment_day_sums (
  id BIGSERIAL PRIMARY KEY,
  who UUID NOT NULL,
  kind TEXT NOT NULL,
  ugx NUMERIC(18,0) NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_day_sums ON payment_day_sums (who, kind, at);`;
