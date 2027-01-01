/** POST: keep a paper with a shareholder. DELETE: take one off the list. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { addPaper, removePaper } from '@/lib/shareholders/service.js';
export const POST = withRight('shareholders.manage', async ({ auth, log, body }) => { await log('SHAREHOLDER_PAPER_ADDED', await addPaper(await body(), auth.userId)); return answer({ ok: true }, 201); });
export const DELETE = withRight('shareholders.manage', async ({ auth, log, q }) => { await log('SHAREHOLDER_PAPER_REMOVED', await removePaper(q.get('id'), auth.userId)); return answer({ ok: true }); });
