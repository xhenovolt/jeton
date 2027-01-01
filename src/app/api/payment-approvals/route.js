/**
 * Payments waiting for a second person. Everybody signed in sees their own requests, finance.approve (and superadmins) all of them.
 * GET. POST { action: approve | reject | withdraw, id, reason }. PUT { on, amount, kinds }: superadmin.
 */
import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils.js';
import { extractRequestMetadata } from '@/lib/audit.js';
import { ApprovalError, KINDS, no } from '@/lib/approvals/rules.js';
import { approvalSettings, approvers, decide, listApprovals, mayApprove, saveSettings, withdrawRequest } from '@/lib/approvals/service.js';

export const dynamic = 'force-dynamic';
const answer = (b, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'private, no-store' } });
const signedIn = (run) => async (request) => {
  try {
    const auth = await verifyAuth(request); if (!auth) return answer({ error: 'Sign in first' }, 401);
    return await run({ auth, superadmin: auth.is_superadmin === true, meta: { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() }, body: () => request.json().catch(() => ({})) });
  } catch (e) {
    if (e instanceof ApprovalError) return answer({ error: e.message }, e.status);
    console.error('[approvals]', e.message); return answer({ error: 'Something went wrong on the server. Nothing was changed.' }, 500);
  }
};
export const GET = signedIn(async ({ auth, superadmin }) => { const [list, settings, people] = await Promise.all([listApprovals(auth), approvalSettings(), approvers()]); return answer({ ...list, settings, approvers: people.map((p) => ({ name: p.name, me: p.id === auth.userId })), kinds: KINDS, superadmin }); });
export const POST = signedIn(async ({ auth, meta, body }) => {
  const b = await body();
  if (b.action === 'withdraw') { await withdrawRequest(b.id, auth, meta); return answer({ ok: true }); }
  if (b.action !== 'approve' && b.action !== 'reject') no('Jeton does not know this action');
  if (!(await mayApprove(auth))) no('Your role does not allow this. Ask a superadmin for the right.', 403);
  await decide(b.id, b.action === 'approve', b.reason, auth, meta); return answer({ ok: true });
});
export const PUT = signedIn(async ({ auth, superadmin, meta, body }) => { if (!superadmin) no('Only a superadmin can change this', 403); return answer({ settings: await saveSettings(await body(), auth.userId, meta) }); });
