/** POST: prepare a dividend. It means nothing until it is declared. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { proposeDividend } from '@/lib/shareholders/service.js';
export const POST = withRight('shareholders.manage', async ({ auth, log, body }) => { const r = await proposeDividend(await body(), auth.userId); await log('DIVIDEND_PREPARED', r); return answer({ id: r.dividend }, 201); });
