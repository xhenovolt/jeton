/**
 * DRAIS money in Jeton's records. Reading, and asking DRAIS for what is new, needs finance.view; every choice and
 * setting needs finance.manage. DRAIS itself also checks what the linked person may see.
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { extractRequestMetadata } from '@/lib/audit.js';
import { DraisControlError } from '@/lib/drais-control.js';
import * as money from '@/lib/drais-money/service.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const answer = (data, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
const failed = (e) => {
  if (e instanceof money.DraisMoneyError) return answer({ error: e.message }, 400);
  if (e instanceof DraisControlError) return answer({ error: e.message, code: e.code }, 502);
  console.error('[drais money]', e?.message);
  return answer({ error: 'The money records could not be reached. Nothing was changed. Try again.' }, 500);
};

export async function GET(request) {
  const perm = await requirePermission(request, 'finance.view');
  if (perm instanceof NextResponse) return perm;
  try { return answer(await money.overview(Object.fromEntries(new URL(request.url).searchParams))); } catch (e) { return failed(e); }
}

const DO = { setup: money.saveSetup, choose: money.choose, forget: money.forget, off: (_, who) => money.switchOff(who) };

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const pulling = body?.action === 'pull';
  const perm = await requirePermission(request, pulling ? 'finance.view' : 'finance.manage');
  if (perm instanceof NextResponse) return perm;
  if (!pulling && !Object.hasOwn(DO, body?.action ?? '')) return answer({ error: 'Choose what to do.' }, 400);
  const who = { user: { id: perm.auth.userId, name: perm.auth.email }, ip: extractRequestMetadata(request).ip.split(',')[0].trim() };
  try { return answer({ success: true, ...(await (pulling ? money.pull(who, { auto: body.auto === true }) : DO[body.action](body, who))) }); } catch (e) { return failed(e); }
}
