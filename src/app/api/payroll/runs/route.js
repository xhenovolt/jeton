/** POST: start the pay run of a month. payroll.manage */
import { answer, withRight } from '@/lib/payroll/route.js';
import { startRun } from '@/lib/payroll/service.js';
export const POST = withRight('manage', async ({ auth, log, body }) => { const { month } = await body(); const r = await startRun(month, auth.userId); await log('PAYROLL_RUN_STARTED', { month, ...r }); return answer(r); });
