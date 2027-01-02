/** Kept in Jeton's own database, not at a file service: these are the most private papers the company holds. */
export const PEOPLE_SCHEMA = `CREATE TABLE IF NOT EXISTS person_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID REFERENCES staff(id) ON DELETE CASCADE,
  holder_id UUID REFERENCES equity_holders(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  number TEXT,
  expires_on DATE,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_by UUID,
  removed_at TIMESTAMPTZ,
  CHECK ((staff_id IS NULL) <> (holder_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_person_files_staff ON person_files (staff_id) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_person_files_holder ON person_files (holder_id) WHERE removed_at IS NULL;
`;
export const PEOPLE_PERMISSIONS = [['view', 'See copies of national IDs and other papers of employees'], ['manage', 'Add and remove photos, copies of national IDs and other papers of employees']];
