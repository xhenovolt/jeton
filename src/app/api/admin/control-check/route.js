/** What is not under control. GET: audit.view. Only looks. */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { controlCheck } from '@/lib/control-check.js';

export const dynamic = 'force-dynamic';
export async function GET(request) {
  const perm = await requirePermission(request, 'audit.view'); if (perm instanceof NextResponse) return perm;
  try { return NextResponse.json(await controlCheck(), { headers: { 'cache-control': 'private, no-store' } }); }
  catch (e) { console.error('[control check]', e.message); return NextResponse.json({ error: 'The check could not be made. Try again.' }, { status: 500 }); }
}
