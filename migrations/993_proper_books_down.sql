-- Removes the proper books and everything in them. The money tables they are made from are not touched,
-- but hand-written entries, moves, spreads and closed months are lost. Take a backup first.
DROP TABLE IF EXISTS gl_spreads, gl_categories, gl_sources, gl_lines, gl_entries, gl_accounts, gl_settings;
DROP FUNCTION IF EXISTS gl_keep(), gl_entry_date(), gl_line_entry(), gl_balanced();
