/**
 * The signed paper, scanned. It is kept in Jeton's own database, not at a file service, because it shows pay and ID numbers.
 *   GET ?file=      contracts.view
 *   POST (the file itself as the body, its name in x-file-name)     contracts.manage
 */
import { NextResponse } from 'next/server';
import { answer, withRight } from '@/lib/contracts/route.js';
import { addScan, getScan, MAX_SCAN } from '@/lib/contracts/service.js';
import { safeFilename } from '@/lib/document-pdf.js';

export const dynamic = 'force-dynamic';

export const GET = withRight('view', async ({ id, q, log }) => {
  const f = await getScan(id, q.get('file')); await log('CONTRACT_SCAN_OPENED', { contract: id, file: q.get('file') });
  const end = f.type === 'application/pdf' ? 'pdf' : f.type === 'image/png' ? 'png' : 'jpg';
  return new NextResponse(f.content, { headers: { 'content-type': f.type, 'content-disposition': `attachment; filename="${safeFilename(f.name.replace(/\.[a-z]+$/i, ''), end)}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
});
export const POST = withRight('manage', async ({ request, id, auth, log }) => {
  const big = () => answer({ error: 'The file is too big. At most 4 MB.' }, 413);
  if (Number(request.headers.get('content-length')) > MAX_SCAN) return big();
  const bytes = Buffer.from(await request.arrayBuffer()); if (bytes.length > MAX_SCAN) return big();
  let name = ''; try { name = decodeURIComponent(request.headers.get('x-file-name') ?? ''); } catch { /* a name that cannot be read is left out */ }
  const file = await addScan(id, name, bytes, auth.userId); await log('CONTRACT_SIGNED_COPY_ADDED', { contract: id, file });
  return answer({ success: true, file });
});
