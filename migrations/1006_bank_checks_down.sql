-- Takes the bank check away again. Refuses while a finished check exists. No money record is touched either way.
DO $$
DECLARE n INTEGER := 0;
BEGIN
  IF to_regclass('bank_checks') IS NOT NULL THEN EXECUTE 'SELECT COUNT(*) FROM bank_checks WHERE done_at IS NOT NULL' INTO n; END IF;
  IF n > 0 THEN RAISE EXCEPTION 'There are % finished bank checks. Save them elsewhere first.', n; END IF;
END $$;
DROP TABLE IF EXISTS bank_check_lines;
DROP TABLE IF EXISTS bank_checks;
