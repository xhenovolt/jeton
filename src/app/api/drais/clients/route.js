/**
 * Clients and their DRAIS schools.
 *   GET            every client by name, and which school belongs to which           clients.view
 *   GET ?client=   that client's schools, with what they paid for finance people    clients.view
 *   POST  { action: 'link', schoolId, clientId }   or { ..., newClient: { name, email, phone } }   clients.edit, or clients.create for a new one
 *         { action: 'unlink', schoolId }                                            clients.edit
 */
import { NextResponse } from 'next/server';
import { requirePermission, hasPermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { draisControl, DraisControlError } from '@/lib/drais-control.js';
import { clientsAndLinks, linkSchool, schoolsOfClient, unlinkSchool } from '@/lib/client-schools.js';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request) {
  const perm = await requirePermission(request, 'clients.view');
  if (perm instanceof NextResponse) return perm;
  const id = new URL(request.url).searchParams.get('client');
  if (id && !UUID.test(id)) return fail('Client not found', 404);
  const { userId, role } = perm.auth;
  return NextResponse.json(id ? { schools: await schoolsOfClient(id, await hasPermission(userId, 'finance', 'view', role)) } : await clientsAndLinks(), { headers: { 'cache-control': 'no-store' } });
}

export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  const making = b.action === 'link' && !b.clientId;
  // Roles made by different migrations call the same right "edit" or "update".
  let perm = await requirePermission(request, making ? 'clients.create' : 'clients.edit');
  if (perm instanceof NextResponse && perm.status === 403 && !making) perm = await requirePermission(request, 'clients.update');
  if (perm instanceof NextResponse) return perm;
  const { userId, email } = perm.auth; const ip = extractRequestMetadata(request).ip.split(',')[0].trim();
  const schoolId = Number(b.schoolId);
  if (!Number.isSafeInteger(schoolId) || schoolId < 1) return fail('Choose a school');
  if (b.action === 'unlink') {
    const was = await unlinkSchool(schoolId);
    if (was) await logAuthEvent('SCHOOL_CLIENT_UNLINKED', userId, { schoolId, client: was.client_id }, { ip });
    return NextResponse.json({ success: true });
  }
  if (b.action !== 'link') return fail('Unknown action');
  if (!making && !UUID.test(String(b.clientId))) return fail('Choose a client');
  // DRAIS says whether the school exists, whether this person may see it, and what it is called.
  let school;
  try {
    const r = await draisControl({ path: `schools/${schoolId}`, user: { id: userId, name: email }, ip });
    if (r.status !== 200) return fail(r.status === 404 ? 'DRAIS has no such school' : 'DRAIS did not let you open this school', r.status === 404 ? 404 : 403);
    school = { id: schoolId, name: String(r.data.school.name) };
  } catch (e) { if (!(e instanceof DraisControlError)) throw e; return NextResponse.json({ error: e.message, code: e.code }, { status: e.status }); }
  const done = await linkSchool({ school, clientId: making ? null : b.clientId, contact: b.newClient, userId });
  if (done.error) return fail(done.error, done.status);
  await logAuthEvent('SCHOOL_CLIENT_LINKED', userId, { schoolId, client: done.client.id, made: done.made, before: done.before }, { ip });
  return NextResponse.json({ success: true, client: done.client, made: done.made });
}
