/**
 * Photos and papers of one employee (?staff=) or shareholder (?holder=).
 *   GET     what there is      POST    the file itself as the body, what it is in x-file-info      DELETE ?id=
 */
import { CHANGE, SEE, allow, answer, rightsFor, withRight } from '@/lib/people/rights.js';
import { MAX_FILE, no } from '@/lib/people/rules.js';
import { aboutFile, addFile, filesOf, removeFile } from '@/lib/people/service.js';
export const dynamic = 'force-dynamic';

const whose = (q) => (q.get('holder') ? ['holder', q.get('holder')] : ['staff', q.get('staff')]);
export const GET = withRight(SEE, async ({ auth, q }) => { const [who, id] = whose(q); const may = await rightsFor(auth, who); allow(may.photo); return answer({ ...(await filesOf(who, id, may.papers)), may }); });
export const POST = withRight(CHANGE, async ({ request, auth, log, q }) => {
  const [who, id] = whose(q); const may = await rightsFor(auth, who); let info = {}; try { info = JSON.parse(decodeURIComponent(request.headers.get('x-file-info') ?? '')); } catch { no('Choose what it is'); }
  allow(info?.kind === 'photo' ? may.addPhoto : may.addPapers);
  if (Number(request.headers.get('content-length')) > MAX_FILE) no('The file is too big. At most 4 MB.', 413);
  const done = await addFile(who, id, info, Buffer.from(await request.arrayBuffer()), auth.userId); await log(done.kind === 'photo' ? 'PERSON_PHOTO_ADDED' : 'PERSON_PAPER_ADDED', done); return answer({ file: done.file }, 201);
});
export const DELETE = withRight(CHANGE, async ({ auth, log, q }) => {
  const f = await aboutFile(q.get('id')); const may = await rightsFor(auth, f.holder_id ? 'holder' : 'staff'); allow(f.kind === 'photo' ? may.addPhoto : may.addPapers);
  await removeFile(f.id, auth.userId); await log(f.kind === 'photo' ? 'PERSON_PHOTO_REMOVED' : 'PERSON_PAPER_REMOVED', { file: f.id, kind: f.kind, staff: f.staff_id, holder: f.holder_id }); return answer({ ok: true });
});
