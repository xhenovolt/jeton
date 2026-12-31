/**
 * GET /api/drais/reconcile: list active DRAIS schools whose subscription has
 * ended, for a person to follow up.
 *
 * It changes nothing. It used to suspend these schools, but DRAIS gives them a
 * grace period and then lets them sign in to renew. A suspended school cannot
 * sign in, so it could not pay.
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { listAllSchools, getSubscription } from '@/lib/drais-platform.js';
import { isLapsed } from '@/lib/drais-subscription.js';

export const runtime = 'nodejs';

export async function GET(request) {
  const perm = await requirePermission(request, 'drais.view');
  if (perm instanceof NextResponse) return perm;

  try {
    const lapsed = [];
    let unread = 0;
    for (const s of await listAllSchools({ status: 'active' })) {
      let sub;
      try { sub = (await getSubscription(s.external_id))?.data; } catch { unread++; continue; }
      if (isLapsed(sub)) {
        lapsed.push({
          external_id: s.external_id,
          name: s.name,
          status: sub.subscription_status ?? null,
          ended: sub.subscription_end_date ?? sub.trial_end_date ?? null,
        });
      }
    }
    return NextResponse.json({ success: true, lapsed: lapsed.length, unread, schools: lapsed });
  } catch (e) {
    return NextResponse.json({ success: false, error: e?.message || 'DRAIS could not be read' }, { status: 502 });
  }
}
