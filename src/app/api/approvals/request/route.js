import { NextResponse } from 'next/server';
import { query } from '@/lib/db.js';
import { requirePermission } from '@/lib/permissions.js';
import { tellDeciders } from '@/lib/waiting/service.js';
import { logRbacEvent, extractRbacMetadata } from '@/lib/rbac-audit.js';

// POST /api/approvals/request
//
// Called by the client after a 403 response containing
// `can_request_approval: true`. Captures the full action context so a
// manager can review and replay it.
//
// Body: {
//   required_permission, action,
//   target_record_type?, target_record_id?,
//   replay_path?, replay_method?, payload?, reason?
// }
export async function POST(request) {
  let perm = await requirePermission(request, 'approvals.request');
  // Fall back to the older `approvals.manage` permission so existing roles
  // don't break before the new `approvals.request` permission is granted.
  if (perm instanceof NextResponse) {
    perm = await requirePermission(request, 'approvals.view');
    if (perm instanceof NextResponse) return perm;
  }
  const { auth } = perm;

  const body = await request.json().catch(() => ({}));
  const {
    required_permission, action,
    target_record_type, target_record_id,
    replay_path, replay_method, payload, reason,
  } = body;

  if (!required_permission && !action) {
    return NextResponse.json(
      { success: false, error: 'required_permission or action is required' },
      { status: 400 }
    );
  }

  const result = await query(
    `INSERT INTO approval_requests
       (requester_user_id, target_record_type, target_record_id,
        action_requested, reason, required_permission, denial_reason,
        replay_path, replay_method, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      auth.userId,
      target_record_type || 'action',
      target_record_id || null,
      action || required_permission,
      reason || null,
      required_permission || null,
      reason || null,
      replay_path || null,
      replay_method || null,
      JSON.stringify(payload || {}),
    ]
  );

  await tellDeciders('approvals', 'manage', auth.userId, 'Somebody asks for a right', String(action || required_permission).replace(/[_.]+/g, ' '));

  const meta = extractRbacMetadata(request);
  await logRbacEvent({
    userId: auth.userId,
    action: 'approval_request_submitted',
    entityType: 'approval_request',
    entityId: result.rows[0].id,
    details: { required_permission, action, replay_path, replay_method },
    ...meta,
  }).catch(() => {});

  return NextResponse.json({ success: true, data: result.rows[0] }, { status: 201 });
}
