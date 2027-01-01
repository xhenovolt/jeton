/** GET: the signed-in shareholder's own shares. POST: ask for, offer or answer. Nothing here changes who owns what. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { actAsHolder, mine } from '@/lib/shareholders/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('my_shares.view', async ({ auth }) => answer(await mine(auth.userId)));
export const POST = withRight('my_shares.view', async ({ auth, log, body }) => { const r = await actAsHolder(await body(), auth.userId); await log(r.event, r.details); return answer({ ok: true }); });
