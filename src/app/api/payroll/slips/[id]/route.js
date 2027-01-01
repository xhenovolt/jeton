/** GET: a payslip as a PDF, for its owner or for somebody with payroll.view. Where no browser can be started it answers with the same page to print. */
import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-utils.js';
import { answer, failed, logger, may } from '@/lib/payroll/route.js';
import { monthName, no } from '@/lib/payroll/rules.js';
import { getSlip, staffOf } from '@/lib/payroll/service.js';
import { slipHtml } from '@/lib/payroll/slip.js';
import { renderPdf, safeFilename } from '@/lib/document-pdf.js';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function GET(request, { params }) {
  try {
    const auth = await requireAuth(request); const { id } = await params;
    const [sees, me] = await Promise.all([may(auth, 'view'), staffOf(auth.userId)]); const l = await getSlip(id);
    if (!sees && !(me && l.staff_id === me.id)) no('This payslip is not there, or its pay run is not approved yet', 404);
    const html = await slipHtml(l); const title = `Payslip ${monthName(l.month)} ${l.name}`; const pdf = await renderPdf(html, { title });
    await logger(request, auth)('PAYSLIP_DOWNLOADED', { line: id, month: l.month, own: l.staff_id === me?.id });
    if (!pdf.ok) { console.error('[payroll] pdf', pdf.reason); return answer({ html }); }
    return new NextResponse(pdf.buffer, { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${safeFilename(title)}"`, 'cache-control': 'private, no-store' } });
  } catch (e) { return e.status === 401 ? answer({ error: 'Sign in first' }, 401) : failed(e); }
}
