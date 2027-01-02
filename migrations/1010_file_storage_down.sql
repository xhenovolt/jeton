-- Refuses while files are kept here: taking the table away would lose them.
DO $$ BEGIN
  IF to_regclass('stored_files') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM stored_files) THEN RAISE EXCEPTION 'There are files in stored_files. Nothing was removed.'; END IF;
  END IF;
END $$;
DROP TABLE IF EXISTS stored_files;
DROP TABLE IF EXISTS file_storage;
