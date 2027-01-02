-- Stops watching and lets audit records be changed again. What was written down so far stays in change_history.
DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT g.tgname, g.tgrelid::regclass AS tbl FROM pg_trigger g WHERE NOT g.tgisinternal AND g.tgname IN ('jeton_history', 'jeton_keep', 'jeton_keep_all') LOOP
    EXECUTE format('DROP TRIGGER %I ON %s', t.tgname, t.tbl);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS jeton_history_start();
DROP FUNCTION IF EXISTS jeton_history_write();
DROP FUNCTION IF EXISTS jeton_history_hide(JSONB, BOOLEAN);
DROP FUNCTION IF EXISTS jeton_audit_keep();
