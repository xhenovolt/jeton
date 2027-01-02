/**
 * Company reports: position, profit (for each product), cash, owed, recurring, renewals and payroll. Everybody needs reports.view;
 * payroll also needs payroll.view and the others finance.view. The deals in owed are only those the person may see. POST { what, product } on profit says which product a cost is for: finance.manage.
 */
import { NextResponse } from 'next/server';
import { buildDataScopeFilter, getUserScopeInfo, hasPermission, requirePermission } from '@/lib/permissions.js';
import { BooksError } from '@/lib/books/service.js';
import * as reports from '@/lib/reports/service.js';

export const dynamic = 'force-dynamic';
const answer = (data, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'private, no-store' } });
const failed = (e) => {
  if (e instanceof BooksError) return answer({ error: e.message }, e.status ?? 400);
  console.error('[company reports]', e?.message);
  return answer({ error: 'The report could not be made. Try again.' }, 500);
};
const READ = { position: [reports.position, 'finance.view'], owed: [reports.owed, 'finance.view'], renewals: [reports.renewals, 'finance.view'], profit: [reports.profit, 'finance.view'], cash: [reports.cash, 'finance.view'], recurring: [reports.recurring, 'finance.view'], payroll: [reports.payroll, 'payroll.view'] };

export async function GET(request, { params }) {
  const { what } = await params; const [make, right] = Object.hasOwn(READ, what) ? READ[what] : [];
  let auth;
  for (const need of ['reports.view', right].filter(Boolean)) { const perm = await requirePermission(request, need); if (perm instanceof NextResponse) return perm; auth = perm.auth; }
  if (!make) return answer({ error: 'Not found' }, 404);
  try {
    let scope = null;
    if (what === 'owed' && await hasPermission(auth.userId, 'deals', 'view', auth.role)) {
      const may = auth.role === 'superadmin' ? { dataScope: 'GLOBAL' } : await getUserScopeInfo(auth.userId);
      scope = buildDataScopeFilter({ ...may, userId: auth.userId, tableAlias: 'd' });
    }
    return answer(await make(Object.fromEntries(new URL(request.url).searchParams), scope));
  } catch (e) { return failed(e); }
}

export async function POST(request, { params }) {
  const perm = await requirePermission(request, 'finance.manage');
  if (perm instanceof NextResponse) return perm;
  if ((await params).what !== 'profit') return answer({ error: 'Not found' }, 404);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return answer({ error: 'Nothing was sent.' }, 400);
  try { await reports.chooseProduct(body, perm.auth.userId); return answer({ ok: true }); } catch (e) { return failed(e); }
}
