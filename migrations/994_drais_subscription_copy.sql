-- The last list of DRAIS subscriptions each person was shown, for when DRAIS cannot be reached.
-- Jeton also creates this table itself. To undo: DROP TABLE drais_subscription_copy;
CREATE TABLE IF NOT EXISTS drais_subscription_copy (
  user_id UUID PRIMARY KEY,
  data JSONB NOT NULL,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
