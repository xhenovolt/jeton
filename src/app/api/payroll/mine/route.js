/** GET: the signed-in person's own payslips and advances. Nobody else's, whatever is asked. */
import { requireAuth } from '@/lib/auth-utils.js';
import { answer, failed } from '@/lib/payroll/route.js';
import { mySlips } from '@/lib/payroll/service.js';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  try { const auth = await requireAuth(request); return answer(await mySlips(auth.userId)); } catch (e) { return e.status === 401 ? answer({ error: 'Sign in first' }, 401) : failed(e); }
}
