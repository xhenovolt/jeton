/** POST: note what a share was worth on a day, and how that was worked out. DELETE: take one off the list. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { addValue, removeValue } from '@/lib/shareholders/service.js';
export const POST = withRight('shareholders.manage', async ({ auth, log, body }) => { await log('SHARE_VALUE_ADDED', await addValue(await body(), auth.userId)); return answer({ ok: true }, 201); });
export const DELETE = withRight('shareholders.manage', async ({ auth, log, q }) => { await log('SHARE_VALUE_REMOVED', await removeValue(q.get('id'), auth.userId)); return answer({ ok: true }); });
