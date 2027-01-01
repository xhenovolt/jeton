/** GET: the paper as a PDF. Where no browser can be started it answers with the same page to print. contracts.view */
import { NextResponse } from 'next/server';
import { answer, withRight } from '@/lib/contracts/route.js';
import { getContract } from '@/lib/contracts/service.js';
import { renderPdf, safeFilename } from '@/lib/document-pdf.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = withRight('view', async ({ id, log }) => {
  const c = await getContract(id);
  const name = [c.number ?? 'DRAFT', c.title, c.worker_name].filter(Boolean).join(' ');
  const pdf = await renderPdf(c.html, { title: `${c.number ?? 'Draft'}, ${c.title}` });
  await log('CONTRACT_DOWNLOADED', { contract: id, number: c.number, pdf: pdf.ok });
  if (!pdf.ok) { console.error('[contracts] pdf', pdf.reason); return answer({ html: c.html }); }
  return new NextResponse(pdf.buffer, { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${safeFilename(name)}"`, 'cache-control': 'private, no-store' } });
});
