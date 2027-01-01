/** POST: prepare a share change. With `past`, one that already happened, entered from the papers together with its decision. */
import { answer, needs, withRight } from '@/lib/shareholders/route.js';
import { enterMove, proposeMove } from '@/lib/shareholders/service.js';
export const POST = withRight('shareholders.manage', async ({ auth, log, body }) => {
  const b = await body(); if (b.past === true) await needs(auth, 'approve');
  const r = await (b.past === true ? enterMove : proposeMove)(b, auth.userId); await log(b.past === true ? 'SHARES_ENTERED_FROM_PAPERS' : 'SHARES_PREPARED', r); return answer({ id: r.id, number: r.number }, 201);
});
