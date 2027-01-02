-- Takes the table away only while nobody has added a photo or a paper, so that none is lost.
DO $$ BEGIN
  IF to_regclass('person_files') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM person_files) THEN RAISE EXCEPTION 'There are photos or papers in person_files. Nothing was removed.'; END IF;
    DROP TABLE person_files;
  END IF;
END $$;
