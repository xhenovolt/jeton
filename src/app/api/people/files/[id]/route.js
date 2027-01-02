/** GET: the photo or paper itself. Opening a paper is written down; a photo in a list is not. */
import { NextResponse } from 'next/server';
import { allow, rightsFor, seesColleagues, withLogin } from '@/lib/people/rights.js';
import { aboutFile, contentOf, isOwnPhoto } from '@/lib/people/service.js';
import { safeFilename } from '@/lib/document-pdf.js';
export const dynamic = 'force-dynamic';
const END = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
export const GET = withLogin(async ({ auth, id, log }) => {
  const about = await aboutFile(id); const may = await rightsFor(auth, about.holder_id ? 'holder' : 'staff'); const photo = about.kind === 'photo'; allow(photo ? may.photo || (await isOwnPhoto(id, auth.userId)) || (!!about.staff_id && (await seesColleagues(auth))) : may.papers);
  const f = await contentOf(id); if (!photo) await log('PERSON_PAPER_OPENED', { file: id, kind: about.kind, staff: about.staff_id, holder: about.holder_id });
  return new NextResponse(f.content, { headers: { 'content-type': f.type, 'content-disposition': `${f.type === 'application/pdf' ? 'attachment' : 'inline'}; filename="${safeFilename(f.name.replace(/\.(pdf|jpe?g|png)$/i, ''), END[f.type])}"`, 'x-content-type-options': 'nosniff', 'cache-control': photo ? 'private, max-age=3600' : 'private, no-store' } });
});
