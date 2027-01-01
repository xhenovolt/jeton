/** Same text as migrations/999_worker_contracts.sql (a test compares them). */
export const CONTRACTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS worker_contract_texts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper TEXT NOT NULL CHECK (paper IN ('contract', 'nda')),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  clauses JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_worker_contract_texts ON worker_contract_texts (paper, lower(kind));
CREATE TABLE IF NOT EXISTS worker_contract_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS worker_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper TEXT NOT NULL CHECK (paper IN ('contract', 'nda')),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  staff_id UUID REFERENCES staff(id) ON DELETE SET NULL,
  worker_name TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}',
  clauses JSONB NOT NULL,
  signers JSONB NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  document_id UUID UNIQUE REFERENCES generated_documents(id) ON DELETE RESTRICT,
  replaces UUID REFERENCES worker_contracts(id) ON DELETE SET NULL,
  created_by UUID,
  created_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_worker_contracts_staff ON worker_contracts (staff_id);
CREATE TABLE IF NOT EXISTS worker_contract_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES worker_contracts(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  content BYTEA NOT NULL,
  uploaded_by UUID,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_worker_contract_scans ON worker_contract_scans (contract_id);
`;
export const CONTRACTS_PERMISSIONS = [['view', 'See contracts and NDAs, pay included'], ['manage', 'Write contracts and NDAs, and change the starting texts'], ['sign', 'Put a saved signature on a contract, and keep the saved signatures']];
