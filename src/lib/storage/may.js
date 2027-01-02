/** Who may upload for what, and what a chat allows. Shared by both steps of an upload, so that the first cannot be skipped. */
import { query } from '../db.js';
import { hasPermission } from '../permissions.js';
import { PURPOSES, cleanType, no, typeAllowed } from './rules.js';

const setting = (key) => query('SELECT setting_value FROM communication_settings WHERE setting_key = $1', [key]).then((r) => r.rows[0]?.setting_value, () => null);
export async function mayUpload(auth, purpose, { type, size, name }) {
  if (!Object.hasOwn(PURPOSES, purpose ?? '')) no('Unknown use'); const t = cleanType(type); const can = (m, a) => hasPermission(auth.userId, m, a, auth.role);
  if (purpose === 'media' && !(await can('media', 'manage'))) no('Your role does not allow this. Ask a superadmin for the right.', 403);
  if (purpose === 'design' && !(await can('designs', 'create')) && !(await can('designs', 'edit'))) no('Your role does not allow this. Ask a superadmin for the right.', 403);
  if (['profile', 'cover', 'design'].includes(purpose) && !/^image\/(jpeg|png|gif|webp|avif)$/.test(t)) no('Choose a JPG, PNG, GIF or WebP picture');
  if (purpose !== 'chat') return;
  const [max, sharing, types] = await Promise.all([setting('max_file_size_mb'), setting('file_sharing_enabled'), setting('allowed_file_types')]); const mb = Number(max?.value) || 25;
  if (sharing?.enabled === false) no('File sharing is currently disabled', 403); if (size > mb * 1024 * 1024) no(`File too large. Maximum size is ${mb}MB`, 413);
  if (!typeAllowed(types?.types ?? ['image/*', 'video/*', 'audio/*', 'application/pdf'], t, name)) no('This file type is not allowed', 403);
}
