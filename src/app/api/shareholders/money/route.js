/** POST: record money between the company and a shareholder that was really paid. DELETE: undo one, with a reason. */
import { withApproval } from '@/lib/approvals/guard.js';
import { answer, withRight } from '@/lib/shareholders/route.js';
import { PAYS_OUT } from '@/lib/shareholders/rules.js';
import { costOf, isMoneyIn, recordMoney, undoMoney } from '@/lib/shareholders/service.js';
const record = withRight('shareholders.pay', async ({ auth, log, body }) => { const r = await recordMoney(await body(), auth.userId); await log('SHAREHOLDER_MONEY_RECORDED', { records: r }); return answer({ ok: true, count: r.length }); });
const undo = withRight('shareholders.pay', async ({ auth, log, body }) => { const b = await body(); await log('SHAREHOLDER_MONEY_UNDONE', await undoMoney(b.id, b.reason, auth.userId)); return answer({ ok: true }); });
/** Above the approval limit a second person decides first. Undoing money that came in takes it off the account, so that counts too. */
export const POST = withApproval(record, { rights: ['shareholders.pay'], kinds: ['owners'], only: (b) => PAYS_OUT.includes(b.kind), describe: costOf });
export const DELETE = withApproval(undo, { rights: ['shareholders.pay'], kinds: ['adjust'], describe: async (b) => { const x = await isMoneyIn(b.id); return x && { kind: 'adjust', what: `Undo share capital from ${x.name}`, amount: x.amount, accounts: [x.account_id], details: [['Reason', b.reason]], link: '/app/shareholders' }; } });
