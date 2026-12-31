/**
 * The connection to DRAIS and this person's own link.
 *   GET     address, public key, and whether this person is linked
 *   POST    { action: 'create_key' | 'replace_key' }             drais.control
 *           { action: 'link', email, password, totp }            their own Control Center sign-in; passed on, never stored or logged
 *   DELETE  unlink this person
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { connectionInfo, createKey, draisControl, DraisControlError } from '@/lib/drais-control.js';

export const dynamic = 'force-dynamic';

const who = (perm, request) => ({
  user: { id: perm.auth.userId, name: perm.auth.email },
  ip: extractRequestMetadata(request).ip.split(',')[0].trim(),
});
const failed = (e) => {
  if (!(e instanceof DraisControlError)) throw e;
  return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
};
// 401 from DRAIS must not look like "signed out of Jeton".
const answer = ({ status, data }) => NextResponse.json(data, { status: status === 401 ? 403 : status });

export async function GET(request) {
  const perm = await requirePermission(request, 'drais.view');
  if (perm instanceof NextResponse) return perm;
  try {
    const info = await connectionInfo();
    let me = { link: 'none', code: 'NOT_CONNECTED' };
    if (info.publicKey) {
      try {
        const r = await draisControl({ path: 'jeton/link', ...who(perm, request) });
        me = r.status === 200 ? r.data : { link: 'none', code: r.data.code ?? 'REFUSED', error: r.data.error };
      } catch (e) {
        if (!(e instanceof DraisControlError)) throw e;
        me = { link: 'none', code: e.code, error: e.message };
      }
    }
    return NextResponse.json({ success: true, connection: info, me });
  } catch (e) { return failed(e); }
}

export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  const perm = await requirePermission(request, b.action === 'link' ? 'drais.view' : 'drais.control');
  if (perm instanceof NextResponse) return perm;
  try {
    if (b.action === 'create_key' || b.action === 'replace_key') {
      const info = await createKey(perm.auth.userId, b.action === 'replace_key');
      await logAuthEvent('DRAIS_KEY_CREATED', perm.auth.userId, { fingerprint: info.fingerprint, replaced: b.action === 'replace_key' });
      return NextResponse.json({ success: true, connection: info });
    }
    if (b.action === 'link') {
      const r = await draisControl({ method: 'POST', path: 'jeton/link', body: { email: b.email, password: b.password, totp: b.totp || undefined }, ...who(perm, request) });
      await logAuthEvent(r.status === 200 ? 'DRAIS_LINKED' : 'DRAIS_LINK_REFUSED', perm.auth.userId, { status: r.status });
      return answer(r);
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) { return failed(e); }
}

export async function DELETE(request) {
  const perm = await requirePermission(request, 'drais.view');
  if (perm instanceof NextResponse) return perm;
  try {
    const r = await draisControl({ method: 'DELETE', path: 'jeton/link', ...who(perm, request) });
    await logAuthEvent('DRAIS_UNLINKED', perm.auth.userId, { status: r.status });
    return answer(r);
  } catch (e) { return failed(e); }
}
