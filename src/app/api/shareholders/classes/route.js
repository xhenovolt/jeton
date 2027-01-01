/** POST: add a kind of share, or change one when an id is given. */
import { answer, withRight } from '@/lib/shareholders/route.js';
import { saveClass } from '@/lib/shareholders/service.js';
export const POST = withRight('shareholders.approve', async ({ auth, log, body }) => { const b = await body(); const r = await saveClass(b.id || null, b, auth.userId); await log(b.id ? 'SHARE_CLASS_CHANGED' : 'SHARE_CLASS_ADDED', r); return answer({ id: r.id }); });
