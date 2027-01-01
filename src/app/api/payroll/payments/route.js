/** POST: record that PAYE, NSSF or local service tax was paid. DELETE: undo a payment of Payroll, with a reason. payroll.pay */
import { answer, withRight } from '@/lib/payroll/route.js';
import { withApproval } from '@/lib/approvals/guard.js';
import { dueCost } from '@/lib/approvals/payroll.js';
import { payDue, undoPayment } from '@/lib/payroll/service.js';
const record = withRight('pay', async ({ auth, log, body }) => { const b = await body(); const p = await payDue(b, auth.userId); await log('PAYROLL_DUE_PAID', { kind: b.kind, month: b.month, payment: p.id, amount: p.amount, account: p.account }); return answer({ ok: true }); });
/** Above the approval limit a second person decides first. */
export const POST = withApproval(record, { rights: ['payroll.pay'], kinds: ['payroll'], describe: dueCost });
export const DELETE = withRight('pay', async ({ auth, log, body }) => { const b = await body(); const r = await undoPayment(b.id, b.reason, auth.userId); await log('PAYROLL_PAYMENT_UNDONE', { payment: b.id, ...r }); return answer({ ok: true }); });
