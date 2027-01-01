/**
 * Passes a signed-in person's request on to the DRAIS Control Center.
 * Looking needs drais.view in Jeton, changing needs drais.control. DRAIS then applies its own
 * list of allowed addresses and the permissions of the linked account, so this cannot widen anything.
 * Money goes the same way: DRAIS checks the person's Control Center password, limits and repeats. A password
 * passes through here once; only the route and the action are ever logged.
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { withApproval } from '@/lib/approvals/guard.js';
import { draisCost } from '@/lib/approvals/drais.js';
import { movesDraisMoney } from '@/lib/approvals/rules.js';
import { draisControl, DraisControlError } from '@/lib/drais-control.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function pass(request, { params }) {
  const { path } = await params;
  const changing = request.method !== 'GET';
  const body = changing ? await request.json().catch(() => ({})) : undefined;
  // Withdrawing one's own pay is for everybody who may open DRAIS here. DRAIS only ever gives a person their own.
  const ownPay = request.method === 'POST' && path.join('/') === 'pay' && ['withdraw', 'recheck'].includes(body?.action);
  const perm = await requirePermission(request, changing && !ownPay ? 'drais.control' : 'drais.view');
  if (perm instanceof NextResponse) return perm;
  if (!path.every((p) => /^[\w-]+$/.test(p))) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // The browser names each change once, so pressing twice or sending again does it once.
  const id = request.headers.get('x-operation-id');
  if (changing && !/^[\w-]{16,64}$/.test(id ?? '')) return NextResponse.json({ error: 'The request has no operation id' }, { status: 400 });
  const { userId, email } = perm.auth;
  const ip = extractRequestMetadata(request).ip.split(',')[0].trim();
  const route = path.join('/');
  try {
    const r = await draisControl({
      method: request.method, path: route + new URL(request.url).search, body, ip,
      user: { id: userId, name: email }, ...(changing ? { id } : {}),
    });
    if (changing) await logAuthEvent('DRAIS_CHANGE', userId, { route, action: body?.action ?? null, status: r.status, operation: id }, { ip });
    // 401 from DRAIS means "this person is not linked or not allowed there", never "sign in to Jeton again".
    // A wrong Control Center password is also a 401, and then its own words are the useful ones.
    if (r.status === 401) return NextResponse.json({ error: r.data.error && r.data.error !== 'Not authenticated' ? r.data.error : 'DRAIS did not accept this. Check your link on the Connection page, and what Jeton may do in the DRAIS Control Center.', code: 'DRAIS_REFUSED' }, { status: 403 });
    // DRAIS said no itself (MarzPay or the bank would not): nothing was sent, so an approval stays good.
    return NextResponse.json(r.data, { status: r.status, headers: { 'cache-control': 'no-store', ...(changing && r.status > 500 && r.data.error ? { 'x-payment-unclear': '0' } : {}) } });
  } catch (e) {
    if (!(e instanceof DraisControlError)) throw e;
    if (changing) await logAuthEvent('DRAIS_CHANGE', userId, { route, action: body?.action ?? null, status: e.status, code: e.code, operation: id }, { ip });
    // No answer: it may have been done. An approval is not good for a second try then, unless it is the very same one.
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.status, headers: changing && ['NO_ANSWER', 'BAD_ANSWER'].includes(e.code) ? { 'x-payment-unclear': '1' } : {} });
  }
}

/** Money sent through MarzPay above the approval limit: a second person decides first. */
const POST = withApproval(pass, { rights: ['drais.control'], kinds: ['marzpay'], only: (b, params) => movesDraisMoney(params.path.join('/'), b), describe: draisCost });
export { pass as GET, POST, pass as PUT, pass as DELETE };
