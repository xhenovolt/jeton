/** GET: one shareholder. PATCH: change their details or login. Shareholders are never deleted. */
import { answer, rights, withRight } from '@/lib/shareholders/route.js';
import { holderPage, saveHolder } from '@/lib/shareholders/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('shareholders.view', async ({ auth, id }) => answer({ ...(await holderPage(id)), may: await rights(auth) }));
export const PATCH = withRight('shareholders.manage', async ({ auth, log, id, body }) => { const r = await saveHolder(id, await body(), auth.userId); await log('SHAREHOLDER_CHANGED', r); return answer(r); });
