/**
 * Jeton's own SMS.
 *   GET                 what was sent, whether a provider is chosen                          sms.view
 *   GET ?batch=         every number of one message                                         sms.view
 *   GET ?contacts=1     staff and clients with a phone number                               sms.send
 *   POST { id, text, numbers, contacts: ['staff:…', 'client:…'] }   puts it in line and starts sending     sms.send
 *   POST { id, action: 'continue' | 'stop' }                                                sms.send
 */
import { NextResponse } from 'next/server';
import { requirePermission, hasPermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { MAX_PEOPLE, MAX_TEXT, readPeople, typedNumbers } from '@/lib/sms/rules.js';
import { batchPeople, contacts, listProviders, listSent, queueSms, sendWaiting, stopBatch } from '@/lib/sms/service.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const answer = (b) => NextResponse.json(b, { headers: { 'cache-control': 'no-store' } });

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const perm = await requirePermission(request, q.has('contacts') ? 'sms.send' : 'sms.view');
  if (perm instanceof NextResponse) return perm;
  if (q.has('contacts')) return answer(await contacts());
  const batch = q.get('batch');
  if (batch) return UUID.test(batch) ? answer({ people: await batchPeople(batch) }) : fail('This message is gone', 404);
  const { userId, role } = perm.auth;
  const [providers, maySend, mayManage] = await Promise.all([listProviders(false), hasPermission(userId, 'sms', 'send', role), hasPermission(userId, 'sms', 'manage', role)]);
  return answer({ sent: await listSent(), main: providers.find((p) => p.role === 'main') ?? null, maySend, mayManage });
}

export async function POST(request) {
  const perm = await requirePermission(request, 'sms.send');
  if (perm instanceof NextResponse) return perm;
  const b = await request.json().catch(() => ({}));
  if (!UUID.test(String(b.id))) return fail('Invalid request');
  const ip = extractRequestMetadata(request).ip?.split(',')[0].trim();
  if (b.action === 'stop') { const n = await stopBatch(b.id); await logAuthEvent('SMS_STOPPED', perm.auth.userId, { batch: b.id, people: n }, { ip }); return answer({ stopped: n }); }
  if (b.action !== 'continue') {
    const text = String(b.text ?? '').trim();
    if (!text) return fail('Write a message');
    if (text.length > MAX_TEXT) return fail(`The message is too long (at most ${MAX_TEXT} characters)`);
    const chosen = new Set(Array.isArray(b.contacts) ? b.contacts.map(String) : []);
    const book = chosen.size ? await contacts() : { staff: [], clients: [] };
    const { good, bad } = readPeople([...[...book.staff, ...book.clients].filter((c) => chosen.has(c.id)), ...typedNumbers(b.numbers)]);
    if (bad.length) return fail(`These numbers are not Ugandan mobile numbers: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ` and ${bad.length - 5} more` : ''}`);
    if (!good.length) return fail('Choose at least one person or type a number');
    if (good.length > MAX_PEOPLE) return fail(`At most ${MAX_PEOPLE} people at a time. You chose ${good.length}.`);
    if (!(await listProviders(false)).some((p) => p.role === 'main')) return fail('Choose a main SMS provider first', 409);
    await queueSms({ id: b.id, text, people: good, user: perm.auth });
    await logAuthEvent('SMS_SENT', perm.auth.userId, { batch: b.id, people: good.length }, { ip });
  }
  const r = await sendWaiting(b.id);
  return r.error && r.left === undefined ? fail(r.error, 404) : answer(r);
}
