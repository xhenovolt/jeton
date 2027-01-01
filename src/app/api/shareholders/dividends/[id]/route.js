/** GET: what everybody would get. POST: declare or cancel. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { actOnDividend, previewDividend } from '@/lib/shareholders/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('shareholders.view', async ({ id }) => answer({ lines: await previewDividend(id) }));
export const POST = withRight('shareholders.approve', async ({ auth, log, id, body }) => { const r = await actOnDividend(id, await body(), auth.userId); await log(r.event, r.details); return answer({ ok: true }); });
