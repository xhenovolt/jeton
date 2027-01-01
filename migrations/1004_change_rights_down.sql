-- Undo 1004: removes only the names 1004 writes ("module.action") that no role and no person has been given.
DELETE FROM permissions p
USING (VALUES
  ('products', 'create'),
  ('products', 'delete'),
  ('pipeline', 'create'),
  ('pipeline', 'update'),
  ('pipeline', 'delete'),
  ('knowledge', 'manage'),
  ('systems', 'edit'),
  ('systems', 'manage'),
  ('issue_intelligence', 'create'),
  ('issue_intelligence', 'edit'),
  ('bug_tracking', 'update'),
  ('operations', 'manage'),
  ('decision_logs', 'create'),
  ('decision_logs', 'edit'),
  ('decision_logs', 'delete'),
  ('prospects', 'create'),
  ('prospects', 'update'),
  ('prospects', 'delete'),
  ('settings', 'manage')) AS v(module, action)
WHERE p.module = v.module AND p.action = v.action AND p.name = v.module || '.' || v.action
  AND NOT EXISTS (SELECT 1 FROM role_permissions r WHERE r.permission_id = p.id);
-- decision_logs keeps reviewed_by and review_date: they may hold reviews by now.
