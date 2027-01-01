/** POST: the next step of a share change. Approving, completing and refusing need the right to approve. */
import { answer, needs, withRight } from '@/lib/shareholders/route.js';
import { actOnMove, proposeUndo } from '@/lib/shareholders/service.js';
export const POST = withRight('shareholders.manage', async ({ auth, log, id, body }) => {
  const b = await body(); if (['approve', 'complete', 'refuse'].includes(b.do)) await needs(auth, 'approve');
  if (b.do === 'correct') { const r = await proposeUndo(id, b.reason, auth.userId); await log('SHARES_CORRECTION_PREPARED', r); return answer({ id: r.id, number: r.number }); }
  const r = await actOnMove(id, b, auth.userId); await log(r.event, r.details); return answer({ ok: true, dividend: !!r.dividend });
});
