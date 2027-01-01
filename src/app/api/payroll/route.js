/** GET: every pay run, what is owed to URA and NSSF, and what this person may do. payroll.view */
import { answer, rights, withRight } from '@/lib/payroll/route.js';
import { getSettings, listDues, listRuns, moneyAccounts, today } from '@/lib/payroll/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('view', async ({ auth }) => {
  const runs = await listRuns(); const [dues, accounts, settings, may] = await Promise.all([listDues(), moneyAccounts(), getSettings(), rights(auth)]);
  return answer({ runs, dues, accounts, settings, may, today: today() });
});
