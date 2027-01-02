/** Who changed what. GET ?tbl=&who=&row=&before= : audit.view. Pay, shares and contracts only for people who may see those anyway. Nothing can be changed here. */
import { NextResponse } from 'next/server';
import { hasPermission, requirePermission } from '@/lib/permissions.js';
import { changes, choices } from '@/lib/history/service.js';

export const dynamic = 'force-dynamic';
export async function GET(request) {
  const perm = await requirePermission(request, 'audit.view'); if (perm instanceof NextResponse) return perm;
  try {
    const may = (m) => hasPermission(perm.auth.userId, m, 'view', perm.auth.role); const [pay, shares, contracts] = await Promise.all([may('payroll'), may('shareholders'), may('contracts')]);
    const q = Object.fromEntries(new URL(request.url).searchParams); const sees = { pay, shares, contracts }; const page = await changes(q, sees);
    return NextResponse.json({ ...page, ...(q.before ? {} : await choices(sees)) }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { console.error('[history]', e.message); return NextResponse.json({ error: 'The history could not be read. Try again.' }, { status: 500 }); }
}
