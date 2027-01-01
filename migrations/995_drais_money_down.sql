-- Removes the link between DRAIS money and Jeton's money records. The money records (ledger, transfers) stay, so balances
-- do not change, but the books can then no longer tell what each one was for, and switching DRAIS money on again would
-- record everything a second time. Take a backup first, and clear those money records if you plan to switch it on again.
DROP TABLE IF EXISTS drais_money_sms, drais_money_places, drais_money_rows, drais_money, drais_money_setup;
