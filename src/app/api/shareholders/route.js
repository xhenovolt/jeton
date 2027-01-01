/** GET: the register on a day, with changes, money and dividends. POST: add a shareholder. */
import { answer, rights, withRight } from '@/lib/shareholders/route.js';
import { overview, saveHolder } from '@/lib/shareholders/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('shareholders.view', async ({ auth, q }) => answer({ ...(await overview(q.get('on'))), may: await rights(auth) }));
export const POST = withRight('shareholders.manage', async ({ auth, log, body }) => { const r = await saveHolder(null, await body(), auth.userId); await log('SHAREHOLDER_ADDED', r); return answer(r, 201); });
