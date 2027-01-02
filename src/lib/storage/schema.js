/** Where uploaded files go, and the files that are kept in Jeton's own database. */
export const STORAGE_SCHEMA = `CREATE TABLE IF NOT EXISTS file_storage (
  one BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (one),
  place TEXT NOT NULL DEFAULT 'neon' CHECK (place IN ('neon', 'cloudinary')),
  cloud_name TEXT,
  config TEXT,
  problem TEXT,
  problem_at TIMESTAMPTZ,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS stored_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;
