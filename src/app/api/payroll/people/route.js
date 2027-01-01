/** GET: everybody and their pay, payroll.view. PUT: change one person's pay, payroll.manage */
import { answer, withRight } from '@/lib/payroll/route.js';
import { listPeople, savePerson } from '@/lib/payroll/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('view', async () => answer({ people: await listPeople() }));
export const PUT = withRight('manage', async ({ auth, log, body }) => { const b = await body(); const r = await savePerson(b.id, b, auth.userId); await log('PAYROLL_PERSON_CHANGED', { staff: b.id, ...r }); return answer({ ok: true }); });
