/** Shared by the payroll routes: who may do it, the answer, and one line in the audit log for every change. */
import { NextResponse } from 'next/server';
import { requirePermission, hasPermission } from '../permissions.js';
import { logAuthEvent, extractRequestMetadata } from '../audit.js';
import { PayrollError } from './rules.js';

export const answer = (b, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'private, no-store' } });
export const may = (auth, action) => hasPermission(auth.userId, 'payroll', action, auth.role);
export const rights = async (auth) => Object.fromEntries(await Promise.all(['manage', 'approve', 'pay', 'send'].map(async (a) => [a, await may(auth, a)])));
export const needs = async (auth, action) => { if (!(await may(auth, action))) throw new PayrollError('Your role does not allow this. Ask a superadmin for the right.', 403); };
export const logger = (request, auth) => (event, details) => logAuthEvent(event, auth.userId, details, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });
export const failed = (e) => {
  if (e instanceof PayrollError) return answer({ error: e.message }, e.status);
  console.error('[payroll]', e.message); return answer({ error: 'Something went wrong on the server. Nothing was changed.' }, 500);
};
export const withRight = (action, run) => async (request, ctx) => {
  const perm = await requirePermission(request, `payroll.${action}`);
  if (perm instanceof NextResponse) return perm;
  try { return await run({ request, auth: perm.auth, log: logger(request, perm.auth), id: (await ctx?.params)?.id, body: () => request.json().catch(() => ({})) }); } catch (e) { return failed(e); }
};
