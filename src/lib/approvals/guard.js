/**
 * Stands in front of every route where money leaves. Switched off it does nothing at all. Above the limit the
 * payment is not carried out: it waits until another person approves, and then the same person does the same thing
 * once. The route itself, with its own rights, password and checks, stays exactly as it is.
 */
import { NextResponse } from 'next/server';
import { requireAnyPermission } from '../permissions.js';
import { extractRequestMetadata } from '../audit.js';
import { ApprovalError, KINDS, inUgx, markOf, needsSecond, outcome, withoutProof } from './rules.js';
import { accountsOf, approvalSettings, countSmall, forgetSmall, ratesNow, settle, take } from './service.js';

const say = (error, code, status) => NextResponse.json({ success: false, error, code }, { status });
const metaOf = (request) => ({ ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });

/**
 * describe(body, { params, auth, request }) says what would be paid, or nothing when no money leaves:
 *   { kind, what, amount, currency, accounts: [ids it leaves], details: [[label, text]], link, again: false when the
 *     person has to do it again themselves (a password is needed) }
 * again: false is for payments that ask for a password. once: true only where the same clientKey is never carried out twice.
 * always: true where there is no amount, so a second person is always needed.
 * only(body, params): false for what never moves money, before anything is asked.
 * rights: whoever has one of these may do it at all. Nobody else can even ask.
 */
export const withApproval = (run, { rights, kinds, only, describe }) => async (request, ctx) => {
  let auth; let used; const method = request.method; const path = new URL(request.url).pathname; const meta = metaOf(request);
  try {
    const settings = await approvalSettings();
    if (!settings.on || !kinds.some((k) => settings.kinds.includes(k))) return await run(request, ctx);
    const body = await request.clone().json().catch(() => null); const params = await ctx?.params;
    if (!body || typeof body !== 'object') return await run(request, ctx);
    if (only && !only(body, params)) return await run(request, ctx);
    const perm = await requireAnyPermission(request, rights); if (perm instanceof NextResponse) return perm; auth = perm.auth;
    const p = await describe(body, { params, auth, request });
    if (!p || !settings.kinds.includes(p.kind)) return await run(request, ctx);
    const amount = Math.abs(Number(p.amount)); if (!Number.isFinite(amount)) return say('Type the amount as a number', 'AMOUNT', 400);
    const accounts = await accountsOf(p.accounts ?? []); const currency = String(p.currency || 'UGX').toUpperCase(); const all = [currency, ...[...accounts.values()].map((a) => a.currency)];
    const ugx = inUgx(amount, all, all.every((c) => c === 'UGX') ? new Map() : await ratesNow());
    let together = false;
    if (!p.always && !needsSecond(settings, p.kind, ugx)) {
      if (!settings.addUp) return await run(request, ctx);
      const small = await countSmall(auth.userId, p.kind, ugx); together = needsSecond(settings, p.kind, small.sum);
      if (!together) {
        const answer = await run(request, ctx); const said = answer.headers.get('x-payment-unclear'); answer.headers.delete('x-payment-unclear');
        if (said === '0' || (said !== '1' && outcome(answer.status) === 'approved')) await forgetSmall(small.id); // refused, so nothing was paid
        return answer;
      }
      await forgetSmall(small.id);
    }

    const details = [...(p.accounts ?? []).filter((id) => accounts.has(id)).map((id) => ['From', accounts.get(id).name]), ...(p.details ?? [])].filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v).slice(0, 300)]);
    const t = await take(auth, { ...p, what: String(p.what).slice(0, 300), details, amount, currency, ugx, link: p.link ?? null, method, path, body: p.again === false ? null : withoutProof(body), clientKey: p.once && typeof body.clientKey === 'string' && /^[\w-]{8,64}$/.test(body.clientKey) ? body.clientKey : null, mark: markOf({ method, path, body, amount, details }) }, meta);
    if (!t.use) {
      const limit = p.always ? `${KINDS[p.kind]} needs a second person.` : together ? `Together with your other payments of the last 24 hours this is above UGX ${settings.amount.toLocaleString('en-US')}, and that needs a second person.`
        : `Payments above UGX ${settings.amount.toLocaleString('en-US')} need a second person.`;
      const nothing = ['refund', 'journal', 'close'].includes(p.kind) ? 'Nothing was changed yet' : 'Nothing was paid yet';
      if (t.busy) return say('This payment is being carried out right now. Refresh the page in a moment.', 'APPROVAL_BUSY', 409);
      return say(!t.others ? `${limit} This one is already waiting. You can follow it under Payment Approvals.` : t.others.length ? `${limit} ${nothing}: your request now waits for ${t.others.length > 3 ? `${t.others.length} people who can approve` : t.others.map((x) => x.name).join(' or ')}. You can follow it under Payment Approvals.` : `${limit} ${nothing}, and nobody else can approve at the moment. A superadmin can give somebody the right "Approve payments above the approval limit", or change the limit under Settings.`, 'WAITS_FOR_APPROVAL', 409);
    }
    used = t.use; const answer = await run(request, ctx); const said = answer.headers.get('x-payment-unclear'); const end = said === '1' ? 'unclear' : said === '0' ? 'approved' : outcome(answer.status);
    await settle(used, end, auth, meta); answer.headers.delete('x-payment-unclear'); return answer;
  } catch (e) {
    if (used) await settle(used, 'unclear', auth, meta).catch(() => {});
    if (e instanceof ApprovalError) return say(e.message, 'APPROVAL', e.status);
    console.error('[approvals]', e.message); return say(used ? 'The answer got lost. Check whether the payment was recorded before you try again.' : 'Something went wrong on the server. Nothing was paid.', 'APPROVAL', 500);
  }
};
