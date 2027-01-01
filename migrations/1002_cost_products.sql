-- Which product a cost is for. what: expense:<id>, a money record, entry:<id>, or kind:<account> for a whole kind of cost.
-- product: a system or a service. Empty: shared by all.
CREATE TABLE IF NOT EXISTS cost_products (
  what TEXT PRIMARY KEY,
  product UUID,
  set_by UUID,
  set_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
