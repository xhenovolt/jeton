-- Removes the share register. Refuses while there is a completed share change or recorded money, so history is not lost by mistake.
-- Money already recorded stays in the ledger. The rights and the two accounts in Accounting stay as well.
DO $$
DECLARE n BIGINT;
BEGIN
  IF to_regclass('equity_moves') IS NULL THEN RETURN; END IF;
  EXECUTE 'SELECT (SELECT COUNT(*) FROM equity_moves WHERE state = ''done'') + (SELECT COUNT(*) FROM equity_money)' INTO n;
  IF n > 0 THEN RAISE EXCEPTION 'The share register holds % records. Save them elsewhere first.', n; END IF;
END $$;
DROP TABLE IF EXISTS equity_papers, equity_values, equity_money, equity_dividend_lines, equity_dividends, equity_moves, equity_holders, equity_classes, equity_settings;
DROP FUNCTION IF EXISTS equity_keep();
