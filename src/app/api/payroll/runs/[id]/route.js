/**
 * GET: one pay run, payroll.view.
 * PATCH { line, ... }: change one person in a draft, payroll.manage.
 * POST { action }: add, drop, redo, delete need manage; approve, reopen need approve; paid, sent, failed need pay.
 */
import { answer, needs, rights, withRight } from '@/lib/payroll/route.js';
import { no } from '@/lib/payroll/rules.js';
import { addLine, approveRun, changeLine, dropLine, dropRun, getRun, getSettings, isId, markLines, moneyAccounts, payLines, redo, reopenRun, today } from '@/lib/payroll/service.js';
import { withApproval } from '@/lib/approvals/guard.js';
import { salariesCost } from '@/lib/approvals/payroll.js';
import { listWallets, sendsOf } from '@/lib/payroll/sends.js';
export const dynamic = 'force-dynamic';
export const GET = withRight('view', async ({ auth, id }) => {
  const { writers, ...run } = await getRun(id); const [may, accounts, sends, settings] = await Promise.all([rights(auth), moneyAccounts(), sendsOf(id), getSettings()]);
  const wallets = settings.marz && may.send ? (await listWallets()).filter((w) => w.account) : [];
  return answer({ run, may, accounts, sends, wallets, today: today(), mine: writers.includes(auth.userId) });
});
export const PATCH = withRight('manage', async ({ auth, log, id, body }) => { const b = await body(); if (!isId(b.line)) no('Choose somebody'); const name = await changeLine(id, b.line, b, auth.userId); await log('PAYROLL_LINE_CHANGED', { run: id, name, basic: b.basic, extras: b.extras, advance: b.advance, paye: b.payeHand }); return answer({ ok: true }); });
const ACTIONS = {
  add: ['manage', (id, b, u) => addLine(id, b.staff, u)], drop: ['manage', (id, b, u) => (isId(b.line) ? dropLine(id, b.line, u) : no('Choose somebody'))], redo: ['manage', (id, b, u) => redo(id, u)], delete: ['manage', (id) => dropRun(id)],
  approve: ['approve', (id, b, u) => approveRun(id, u)], reopen: ['approve', (id) => reopenRun(id)],
  paid: ['pay', (id, b, u) => payLines(id, b, u)], sent: ['pay', (id, b) => markLines(id, b, 'sent')], failed: ['pay', (id, b) => markLines(id, b, 'failed')],
};
const change = withRight('view', async ({ auth, log, id, body }) => {
  const b = await body(); const a = Object.hasOwn(ACTIONS, b.action ?? '') ? ACTIONS[b.action] : no('Jeton does not know this action');
  await needs(auth, a[0]); const result = await a[1](id, b, auth.userId);
  await log(`PAYROLL_RUN_${b.action.toUpperCase()}`, { run: id, ...(b.ids ? { lines: b.ids } : {}), result: result ?? null });
  return answer({ ok: true });
});
/** Salaries paid above the approval limit: a second person decides first. */
export const POST = withApproval(change, { rights: ['payroll.pay'], kinds: ['payroll'], only: (b) => b.action === 'paid', describe: (b, { params }) => salariesCost(params.id, b) });
