/** GET: the paper itself, for the company or for the shareholder it was shared with. */
import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/permissions.js';
import { safeFilename } from '@/lib/document-pdf.js';
import { answer, may } from '@/lib/shareholders/route.js';
import { EquityError } from '@/lib/shareholders/rules.js';
import { getPaper } from '@/lib/shareholders/service.js';
export const dynamic = 'force-dynamic';
const END = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
export async function GET(request, { params }) {
  const perm = await requireAnyPermission(request, ['shareholders.view', 'my_shares.view']); if (perm instanceof NextResponse) return perm;
  try {
    const p = await getPaper((await params).id, { all: await may(perm.auth, 'view'), userId: perm.auth.userId }); const file = safeFilename(p.name.replace(/\.(pdf|jpe?g|png)$/i, ''), END[p.type]);
    return new NextResponse(p.content, { headers: { 'content-type': p.type, 'content-disposition': `attachment; filename="${file}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
  } catch (e) { if (e instanceof EquityError) return answer({ error: e.message }, e.status); console.error('[shareholders] paper', e.message); return answer({ error: 'The paper could not be opened' }, 500); }
}
