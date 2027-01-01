/** GET: the register of a day (?on=), or the statement of one shareholder (?holder=), as a PDF. A shareholder gets only their own. */
import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/permissions.js';
import { logAuthEvent } from '@/lib/audit.js';
import { renderPdf, safeFilename } from '@/lib/document-pdf.js';
import { answer, may } from '@/lib/shareholders/route.js';
import { EquityError, no, today } from '@/lib/shareholders/rules.js';
import { holderOf, holderPage, overview } from '@/lib/shareholders/service.js';
import { pageOf, registerBody, statementBody } from '@/lib/shareholders/paper.js';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function GET(request) {
  const perm = await requireAnyPermission(request, ['shareholders.view', 'my_shares.view']); if (perm instanceof NextResponse) return perm;
  try {
    const q = new URL(request.url).searchParams; const all = await may(perm.auth, 'view'); const holder = all ? q.get('holder') : (await holderOf(perm.auth.userId))?.id ?? no('Your login is not linked to a shareholder', 404);
    const d = holder ? await holderPage(holder, { own: !all }) : await overview(q.get('on')); const title = holder ? `Statement of shares ${d.holder.name} ${today()}` : `Register of shareholders ${d.on}`;
    const html = await pageOf(holder ? statementBody(d, today()) : registerBody(d), title); const pdf = await renderPdf(html, { title });
    await logAuthEvent(holder ? 'SHARE_STATEMENT_DOWNLOADED' : 'SHARE_REGISTER_DOWNLOADED', perm.auth.userId, { holder: holder || null });
    if (!pdf.ok) { console.error('[shareholders] pdf', pdf.reason); return answer({ html }); }
    return new NextResponse(pdf.buffer, { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${safeFilename(title)}"`, 'cache-control': 'private, no-store' } });
  } catch (e) { if (e instanceof EquityError) return answer({ error: e.message }, e.status); console.error('[shareholders] print', e.message); return answer({ error: 'The paper could not be made. Try again.' }, 500); }
}
