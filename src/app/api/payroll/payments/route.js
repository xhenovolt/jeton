/** POST: record that PAYE, NSSF or local service tax was paid. DELETE: undo a payment of Payroll, with a reason. payroll.pay */
import { answer, withRight } from '@/lib/payroll/route.js';
import { payDue, undoPayment } from '@/lib/payroll/service.js';
export const POST = withRight('pay', async ({ auth, log, body }) => { const b = await body(); const p = await payDue(b, auth.userId); await log('PAYROLL_DUE_PAID', { kind: b.kind, month: b.month, payment: p.id, amount: p.amount, account: p.account }); return answer({ ok: true }); });
export const DELETE = withRight('pay', async ({ auth, log, body }) => { const b = await body(); const r = await undoPayment(b.id, b.reason, auth.userId); await log('PAYROLL_PAYMENT_UNDONE', { payment: b.id, ...r }); return answer({ ok: true }); });
