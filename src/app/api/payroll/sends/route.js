/**
 * Salaries through MarzPay.
 * GET: the names of the banks MarzPay knows, payroll.view.
 * POST { action, run }: plan, start, step, cancel and decide need payroll.send; check only asks MarzPay what happened, payroll.view.
 */
import { answer, needs, withRight } from '@/lib/payroll/route.js';
import { no } from '@/lib/payroll/rules.js';
import { getSettings, isId } from '@/lib/payroll/service.js';
import { withApproval } from '@/lib/approvals/guard.js';
import { sendCost } from '@/lib/approvals/payroll.js';
import { bankNames, cancelQueued, checkRun, checkSend, decideSend, planSend, startSend, stepSend } from '@/lib/payroll/sends.js';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const GET = withRight('view', async () => answer({ banks: (await getSettings()).marz ? await bankNames() : [] }));
/** Where MarzPay reports back. Without a public https address it cannot, and the checks from the page do it alone. */
const back = (request) => { const base = process.env.APP_PUBLIC_URL?.trim().replace(/\/+$/, '') || new URL(request.url).origin; return base.startsWith('https:') ? `${base}/api/finance/marzpay/webhook` : null; };
const change = withRight('view', async ({ request, auth, log, body }) => {
  const b = await body(); if (!isId(b.run)) no('This pay run is gone', 404);
  if (b.action === 'check') { await checkRun(b.run); return answer({ ok: true }); }
  await needs(auth, 'send');
  if (b.action === 'plan') return answer(await planSend(b.run, { ids: b.ids, wallet: b.wallet, askNames: b.names === true }));
  if (b.action === 'start') { const r = await startSend(b.run, b, auth.userId); await log('PAYROLL_SEND_START', { run: b.run, ...r }); return answer({ ok: true, people: r.people }); }
  if (b.action === 'step') return answer(await stepSend(b.run, { callbackUrl: back(request) }, auth.userId));
  if (b.action === 'cancel') { const n = await cancelQueued(b.run); await log('PAYROLL_SEND_CANCEL', { run: b.run, people: n }); return answer({ ok: true, people: n }); }
  if (b.action === 'again') return answer({ state: await checkSend(b.send, { force: true }) });
  if (b.action === 'decide') { await decideSend(b.send, b.arrived === true, auth.userId); return answer({ ok: true }); }
  return no('Jeton does not know this action');
});
/** Above the approval limit a second person decides first. Once people are in the queue, sending them needs nobody else. */
export const POST = withApproval(change, { rights: ['payroll.send'], kinds: ['marzpay'], only: (b) => b.action === 'start', describe: sendCost });
