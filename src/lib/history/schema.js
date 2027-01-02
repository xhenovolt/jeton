/** The same as migrations/1007_change_history.sql, so that it can also be made on first use. */

/** Every row added, changed or removed here is written down. */
export const WATCHED = [
  'accounts', 'payments', 'expenses', 'transfers', 'ledger', 'budgets', 'invoices', 'invoice_items', 'account_mutations', 'exchange_rates', 'bank_checks', 'gl_accounts', 'gl_settings', 'payment_approval_settings',
  'deals', 'clients', 'subscriptions', 'licenses', 'products', 'services', 'offerings', 'pricing_plans', 'pricing_cycles', 'proposals', 'client_schools',
  'users', 'staff', 'roles', 'role_permissions', 'user_roles', 'staff_roles', 'user_permissions', 'permissions', 'departments',
  'salary_advances', 'employee_loans', 'loan_repayments', 'salary_accounts', 'employee_accounts', 'payouts', 'payroll_people', 'payroll_runs', 'payroll_payments', 'payroll_owners', 'payroll_advance_terms', 'payroll_sends',
  'equity_classes', 'equity_holders', 'equity_moves', 'equity_money', 'equity_dividends', 'equity_values',
  'documents', 'document_approvals', 'document_permissions', 'worker_contracts', 'worker_contract_texts', 'company_branding',
];
/** Settings that can hold keys and passwords: what was changed is written down, never the value. */
export const SECRET = ['marzpay_accounts', 'sms_providers', 'drais_control_key', 'tech_stack_credentials', 'external_connections', 'system_settings', 'company_settings', 'payroll_settings', 'equity_settings'];
/** Nobody changes or deletes these, not even by a mistake in the program. */
export const KEPT = ['audit_logs', 'rbac_audit_logs', 'identity_audit_logs', 'license_audit_logs', 'document_audit_logs', 'database_runs', 'change_history'];

const list = (a) => `ARRAY[${a.map((t) => `'${t}'`).join(', ')}]`;
export const HISTORY_SCHEMA = `-- Writes down who changed what: the values before and after, for money, people, rights, shares and settings.
-- Nothing that exists is changed. Audit records can no longer be edited or deleted.
CREATE TABLE IF NOT EXISTS change_history (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  who UUID,
  via TEXT,
  ip TEXT,
  tbl TEXT NOT NULL,
  row_id TEXT,
  what TEXT NOT NULL CHECK (what IN ('added', 'changed', 'removed')),
  before JSONB,
  after JSONB
);
CREATE INDEX IF NOT EXISTS idx_change_history_row ON change_history (tbl, row_id, id);
CREATE INDEX IF NOT EXISTS idx_change_history_who ON change_history (who, id);

-- Passwords, keys and tokens become "hidden"; very long texts are cut.
CREATE OR REPLACE FUNCTION jeton_history_hide(j JSONB, secret BOOLEAN) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(jsonb_object_agg(k, CASE
    WHEN v = 'null'::jsonb THEN v
    WHEN secret AND k NOT IN ('id', 'name', 'key', 'key_name', 'type', 'role', 'provider', 'environment', 'description', 'is_active', 'is_default', 'tech_stack_id', 'ledger_account_id', 'updated_by', 'created_by') THEN '"hidden"'::jsonb
    WHEN k ~* '(passw|passcode|session|secret|token|hash|encrypted|api_?key|private|credential|(^|_)(pin|otp)(_|$))' THEN '"hidden"'::jsonb
    WHEN length(v::text) > 600 THEN to_jsonb(left(v::text, 600) || '…')
    ELSE v END), '{}'::jsonb) FROM jsonb_each(j) AS e(k, v)
$$;

CREATE OR REPLACE FUNCTION jeton_history_write() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  o JSONB; n JSONB; w JSONB; secret BOOLEAN := TG_NARGS > 0;
  quiet TEXT[] := ARRAY['updated_at', 'changed_at', 'updated_by', 'changed_by', 'current_session_id', 'active_session_id', 'last_session_id', 'session_id', 'last_login', 'last_login_at', 'last_seen', 'last_seen_at', 'last_active', 'last_active_at', 'last_active_device', 'last_ping', 'is_online', 'online_status', 'login_count', 'failed_login_attempts', 'last_synced_at', 'last_known_balance', 'balance_at', 'balance', 'tested_at'];
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  w := COALESCE(o, n);
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(k, v), jsonb_object_agg(k, o -> k) INTO n, o FROM jsonb_each(n) AS e(k, v)
      WHERE (o -> k) IS DISTINCT FROM v AND (NOT k = ANY(quiet) OR (k = 'balance' AND TG_TABLE_NAME = 'accounts'));
    IF n IS NULL THEN RETURN NULL; END IF;
  ELSE
    o := jsonb_strip_nulls(o); n := jsonb_strip_nulls(n);
  END IF;
  INSERT INTO change_history (who, via, ip, tbl, row_id, what, before, after)
  SELECT NULLIF(x ->> 'user', '')::uuid, x ->> 'via', x ->> 'ip', TG_TABLE_NAME,
    COALESCE(w ->> 'id', w ->> 'key', concat_ws(' ', w ->> 'role_id', w ->> 'permission_id', w ->> 'user_id', w ->> 'staff_id', w ->> 'run_id')),
    CASE TG_OP WHEN 'INSERT' THEN 'added' WHEN 'UPDATE' THEN 'changed' ELSE 'removed' END,
    jeton_history_hide(o, secret), jeton_history_hide(n, secret)
  FROM (SELECT COALESCE(NULLIF(current_setting('jeton.who', true), ''), '{}')::jsonb AS x) s;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Work must never stop because the history could not be written.
  RAISE WARNING 'change history for %: %', TG_TABLE_NAME, SQLERRM;
  RETURN NULL;
END $$;

-- The database itself may still empty a link, when the person or record it points to is deleted.
CREATE OR REPLACE FUNCTION jeton_audit_keep() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'TRUNCATE' AND pg_trigger_depth() > 1 AND TG_TABLE_NAME <> 'change_history' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'database_runs' AND TG_OP = 'UPDATE' THEN RETURN NEW; END IF; -- a run is finished later
  RAISE EXCEPTION 'Audit records cannot be changed or deleted';
END $$;

-- Starts watching every table of the list that exists and is not watched yet.
CREATE OR REPLACE FUNCTION jeton_history_start() RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE
  t RECORD; n INTEGER := 0;
  watched TEXT[] := ${list(WATCHED)};
  secrets TEXT[] := ${list(SECRET)};
  kept TEXT[] := ${list(KEPT)};
BEGIN
  FOR t IN SELECT c.oid, c.relname::text AS name FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = current_schema() AND c.relkind IN ('r', 'p') AND c.relname = ANY(watched || secrets || kept)
      AND NOT EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname IN ('jeton_history', 'jeton_keep'))
  LOOP
    IF t.name = ANY(kept) THEN
      EXECUTE format('CREATE TRIGGER jeton_keep BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION jeton_audit_keep()', t.name);
      EXECUTE format('CREATE TRIGGER jeton_keep_all BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION jeton_audit_keep()', t.name);
    ELSE
      EXECUTE format('CREATE TRIGGER jeton_history AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION jeton_history_write(%s)', t.name, CASE WHEN t.name = ANY(secrets) THEN '''secret''' ELSE '' END);
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

SELECT jeton_history_start();
`;
