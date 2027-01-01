/** Same text as migrations/998_sms.sql (a test compares them). */
export const SMS_SCHEMA = `
CREATE TABLE IF NOT EXISTS sms_providers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type TEXT NOT NULL UNIQUE,
  config TEXT NOT NULL,
  role TEXT CHECK (role IN ('main', 'backup')),
  tested_at TIMESTAMPTZ,
  problem TEXT,
  balance NUMERIC,
  balance_currency TEXT,
  balance_at TIMESTAMPTZ,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_providers_role ON sms_providers (role) WHERE role IS NOT NULL;
CREATE TABLE IF NOT EXISTS sms_batches (
  id UUID PRIMARY KEY,
  text TEXT NOT NULL,
  provider_id BIGINT REFERENCES sms_providers(id) ON DELETE SET NULL,
  created_by UUID,
  created_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS sms_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id UUID NOT NULL REFERENCES sms_batches(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  name TEXT,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'sending', 'accepted', 'delivered', 'failed', 'unclear', 'stopped')),
  provider TEXT,
  provider_message_id TEXT,
  cost TEXT,
  error TEXT,
  tried_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  UNIQUE (batch_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_sms_messages_waiting ON sms_messages (batch_id, id) WHERE status IN ('waiting', 'sending');
CREATE INDEX IF NOT EXISTS idx_sms_messages_reply ON sms_messages (provider, provider_message_id);
CREATE INDEX IF NOT EXISTS idx_sms_messages_tried ON sms_messages (provider, tried_at);
`;

export const SMS_PERMISSIONS = [['view', 'See the SMS that were sent'], ['send', 'Send SMS'], ['manage', 'Set up SMS providers']];
