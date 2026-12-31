/**
 * Passes a signed-in person's request on to the DRAIS Control Center.
 * Looking needs drais.view in Jeton, changing needs drais.control. DRAIS then applies its own
 * list of allowed addresses and the permissions of the linked account, so this cannot widen anything.
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { draisControl, DraisControlError } from '@/lib/drais-control.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function pass(request, { params }) {
  const { path } = await params;
  const changing = request.method !== 'GET';
  const perm = await requirePermission(request, changing ? 'drais.control' : 'drais.view');
  if (perm instanceof NextResponse) return perm;
  if (!path.every((p) => /^[\w-]+$/.test(p))) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // The browser names each change once, so pressing twice or sending again does it once.
  const id = request.headers.get('x-operation-id');
  if (changing && !/^[\w-]{16,64}$/.test(id ?? '')) return NextResponse.json({ error: 'The request has no operation id' }, { status: 400 });
  const body = changing ? await request.json().catch(() => ({})) : undefined;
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
    if (r.status === 401) return NextResponse.json({ error: 'DRAIS did not accept this. Check your link on the Connection page.', code: 'DRAIS_REFUSED' }, { status: 403 });
    return NextResponse.json(r.data, { status: r.status, headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    if (!(e instanceof DraisControlError)) throw e;
    if (changing) await logAuthEvent('DRAIS_CHANGE', userId, { route, action: body?.action ?? null, status: e.status, code: e.code, operation: id }, { ip });
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  }
}

export { pass as GET, pass as POST, pass as PUT, pass as DELETE };
