import { NextResponse } from 'next/server';
import { query } from '@/lib/db.js';
import { verifyAuth } from '@/lib/auth-utils.js';
import { StorageError } from '@/lib/storage/rules.js';
import { keepFile } from '@/lib/storage/service.js';
import { requirePermission, hasPermission } from '@/lib/permissions.js';
import { denyWithApproval } from '@/lib/permission-denial.js';

// Size limits (bytes)
const LIMITS = {
  image: 10 * 1024 * 1024,   // 10MB
  video: 100 * 1024 * 1024,  // 100MB
  raw: 10 * 1024 * 1024,     // 10MB
};

function getResourceType(mimeType) {
  if (!mimeType) return 'auto';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'raw';
}

// POST /api/media/upload — Upload file to Cloudinary
export async function POST(request) {
  try {
    // Soft-gated: if the user lacks media.manage, return a 403 that the
    // client can convert into an approval request rather than a silent
    // failure.
    const auth = await verifyAuth(request);
    if (!auth) return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });

    const formData = await request.formData();
    const file = formData.get('file');
    const entity_type = formData.get('entity_type') || null;
    const entity_id = formData.get('entity_id') || null;
    const tags = formData.get('tags') || '';
    const quality = formData.get('quality') || 'original';

    const allowed = await hasPermission(auth.userId, 'media', 'manage', auth.role);
    if (!allowed) {
      return denyWithApproval({
        required_permission: 'media.manage',
        action: `Upload "${file?.name || 'a file'}" to ${entity_type || 'media library'}`,
        target_record_type: entity_type || 'media',
        target_record_id: entity_id,
        replay_path: '/api/media/upload',
        replay_method: 'POST',
        // FormData can't be replayed as-is; capture metadata only.
        payload: { filename: file?.name, mime: file?.type, size: file?.size, entity_type, entity_id, tags, quality },
        reason: 'You need media.manage to upload to this entity.',
      });
    }

    if (!file) return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 });

    const mimeType = file.type || '';
    const resourceType = getResourceType(mimeType);
    const fileSize = file.size;

    // Validate size limits
    const limit = LIMITS[resourceType] || LIMITS.raw;
    if (fileSize > limit) {
      return NextResponse.json({
        success: false,
        error: `File too large. ${resourceType} max is ${Math.round(limit / 1024 / 1024)}MB, got ${(fileSize / 1024 / 1024).toFixed(1)}MB`
      }, { status: 413 });
    }

    // Cloudinary or Jeton's own database, as chosen under Settings, File Storage.
    const kept = await keepFile({ purpose: 'media', name: file.name, type: mimeType, bytes: Buffer.from(await file.arrayBuffer()), userId: auth.userId });

    // Save metadata to database
    const tagArray = tags ? `{${tags.split(',').map(t => `"${t.trim()}"`).join(',')}}` : '{}';
    const mediaResult = await query(
      `INSERT INTO media (filename, original_filename, mime_type, file_size, storage_provider, cloudinary_account,
        public_id, url, secure_url, thumbnail_url, width, height, format,
        entity_type, entity_id, tags, quality, uploaded_by)
       VALUES ($1,$2,$3,$4,$18,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [
        kept.id.split('/').pop(), file.name, mimeType, fileSize,
        kept.account, kept.id, kept.url, kept.url, null, kept.width, kept.height, kept.format,
        entity_type, entity_id, tagArray, quality, auth.userId, kept.place,
      ]
    );

    await query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)`,
      [auth.userId, 'CREATE', 'media', mediaResult.rows[0].id, JSON.stringify({ filename: file.name, entity_type })]);

    return NextResponse.json({ success: true, data: mediaResult.rows[0] }, { status: 201 });
  } catch (error) {
    if (error instanceof StorageError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    console.error('[Upload] error:', error);
    return NextResponse.json({ success: false, error: 'Upload failed: ' + error.message }, { status: 500 });
  }
}
