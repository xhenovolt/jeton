/** GET: salary advances, payroll.view. POST: { action: add | approve | reject | give }: add needs manage, deciding needs approve, giving the money needs pay */
import { answer, needs, withRight } from '@/lib/payroll/route.js';
import { no } from '@/lib/payroll/rules.js';
import { withApproval } from '@/lib/approvals/guard.js';
import { advanceCost } from '@/lib/approvals/payroll.js';
import { addAdvance, decideAdvance, giveAdvance, isId, listAdvances } from '@/lib/payroll/service.js';
import { tellDeciders } from '@/lib/waiting/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('view', async () => answer({ advances: await listAdvances() }));
const change = withRight('view', async ({ auth, log, body }) => {
  const b = await body();
  if (b.action === 'add') { await needs(auth, 'manage'); const id = await addAdvance(b); await log('PAYROLL_ADVANCE_ASKED', { id, staff: b.staff, amount: b.amount }); await tellDeciders('payroll', 'approve', auth.userId, 'A salary advance waits for approval', String(b.reason ?? '').slice(0, 120)); return answer({ id }); }
  if (!isId(b.id)) no('Choose an advance');
  if (b.action === 'approve' || b.action === 'reject') { await needs(auth, 'approve'); await decideAdvance(b.id, b.action === 'approve', auth.userId); await log(`PAYROLL_ADVANCE_${b.action === 'approve' ? 'APPROVED' : 'REJECTED'}`, { id: b.id }); return answer({ ok: true }); }
  if (b.action === 'give') { await needs(auth, 'pay'); const p = await giveAdvance(b.id, { account: b.account, date: b.date, reference: b.reference }, auth.userId); await log('PAYROLL_ADVANCE_PAID', { id: b.id, payment: p.id, amount: p.amount, account: p.account }); return answer({ ok: true }); }
  return no('Jeton does not know this action');
});
/** Giving an advance above the approval limit: a second person decides first. */
export const POST = withApproval(change, { rights: ['payroll.pay'], kinds: ['payroll'], only: (b) => b.action === 'give', describe: advanceCost });
