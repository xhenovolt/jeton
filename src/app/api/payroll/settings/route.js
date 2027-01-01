/** PUT: the rates and rules of payroll. payroll.approve */
import { answer, withRight } from '@/lib/payroll/route.js';
import { getSettings, saveSettings } from '@/lib/payroll/service.js';
export const PUT = withRight('approve', async ({ auth, log, body }) => { const before = await getSettings(); const after = await saveSettings(await body(), auth.userId); await log('PAYROLL_SETTINGS_CHANGED', { before, after }); return answer({ ok: true }); });
