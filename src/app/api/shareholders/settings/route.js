/** PUT: who has to approve, and what shareholders with a login may see and ask. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { saveSettings } from '@/lib/shareholders/service.js';
export const PUT = withRight('shareholders.approve', async ({ auth, log, body }) => { const r = await saveSettings(await body(), auth.userId); await log('SHAREHOLDER_SETTINGS', r); return answer(r.after); });
