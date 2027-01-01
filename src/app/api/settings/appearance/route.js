/** The look for everyone and the login page. Anybody signed in may read them; changing needs settings.manage. */
import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils.js';
import { requirePermission } from '@/lib/permissions.js';
import { appearance, saveAppearance } from '@/lib/look/store.js';

export async function GET(request) {
  if (!(await verifyAuth(request))) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  return NextResponse.json(await appearance(), { headers: { 'cache-control': 'no-store' } });
}

export async function PUT(request) {
  const perm = await requirePermission(request, 'settings.manage');
  if (perm instanceof NextResponse) return perm;
  const body = await request.json().catch(() => null);
  const part = ['look', 'login'].find((k) => body && Object.hasOwn(body, k));
  if (!part) return NextResponse.json({ error: 'Nothing was sent.' }, { status: 400 });
  try { return NextResponse.json({ ok: true, [part]: await saveAppearance(part, body[part], perm.auth.userId) }); } catch (e) {
    console.error('[appearance] not saved:', e?.message);
    return NextResponse.json({ error: 'This could not be saved. Try again.' }, { status: 500 });
  }
}
