-- 1004: the rights that changing a page now asks for, so that they can be given to a role under Admin, Permission Manager.
-- Only adds the names that are missing. Nobody receives a right by this. Safe to run again.
-- Jeton also does this by itself when the Permission Manager is opened.
INSERT INTO permissions (module, action, description, name)
SELECT v.module, v.action, v.description, v.module || '.' || v.action
FROM (VALUES
  ('products', 'create', 'Add products'),
  ('products', 'delete', 'Delete products'),
  ('pipeline', 'create', 'Add prospects to the sales pipeline'),
  ('pipeline', 'update', 'Move and change entries in the sales pipeline'),
  ('pipeline', 'delete', 'Remove entries from the sales pipeline'),
  ('knowledge', 'manage', 'Manage knowledge base'),
  ('systems', 'edit', 'Edit system records, architecture and tech stack'),
  ('systems', 'manage', 'Manage system plans, issues and changes'),
  ('issue_intelligence', 'create', 'Create root cause analysis or resolution'),
  ('issue_intelligence', 'edit', 'Edit root cause or resolution entries'),
  ('bug_tracking', 'update', 'Change the status of bugs and feature requests'),
  ('operations', 'manage', 'Manage operations'),
  ('decision_logs', 'create', 'Create decision entries'),
  ('decision_logs', 'edit', 'Edit decision entries'),
  ('decision_logs', 'delete', 'Delete decision entries'),
  ('prospects', 'create', 'Create prospects and proposals'),
  ('prospects', 'update', 'Change prospects and proposals'),
  ('prospects', 'delete', 'Delete prospects and proposals'),
  ('settings', 'manage', 'Change company settings')
) AS v(module, action, description)
WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE p.module = v.module AND p.action = v.action)
ON CONFLICT DO NOTHING;

-- Who reviewed a decision, and when. Migration 986 left these out, so a decision could not be opened.
ALTER TABLE IF EXISTS decision_logs ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE IF EXISTS decision_logs ADD COLUMN IF NOT EXISTS review_date DATE;
