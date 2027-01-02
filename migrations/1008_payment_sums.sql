-- Payments below the approval limit, so that several small ones can be added up. Only used when that is switched on.
CREATE TABLE IF NOT EXISTS payment_day_sums (
  id BIGSERIAL PRIMARY KEY,
  who UUID NOT NULL,
  kind TEXT NOT NULL,
  ugx NUMERIC(18,0) NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_day_sums ON payment_day_sums (who, kind, at);
