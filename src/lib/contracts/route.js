/** Shared by the contract routes: who may do it, the answer, and one line in the audit log for every change. */
import { NextResponse } from 'next/server';
import { requirePermission, hasPermission } from '../permissions.js';
import { logAuthEvent, extractRequestMetadata } from '../audit.js';
import { ContractError } from './service.js';

export const answer = (b, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'no-store' } });
export const may = (auth, action) => hasPermission(auth.userId, 'contracts', action, auth.role);
export const withRight = (action, run) => async (request, ctx) => {
  const perm = await requirePermission(request, `contracts.${action}`);
  if (perm instanceof NextResponse) return perm;
  const log = (event, details) => logAuthEvent(event, perm.auth.userId, details, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });
  try { return await run({ request, auth: perm.auth, log, id: (await ctx?.params)?.id, q: new URL(request.url).searchParams, body: () => request.json().catch(() => ({})) }); } catch (e) {
    if (e instanceof ContractError) return answer({ error: e.message }, e.status);
    console.error('[contracts]', e.message); return answer({ error: 'Something went wrong on the server. Nothing was changed.' }, 500);
  }
};
