/**
 * Who may see and change photos and papers.
 *   Employees: the photo with the staff list; papers only with people_papers.view.
 *   Shareholders: with the rights of the share register.
 */
import { NextResponse } from 'next/server';
import { verifyAuth } from '../auth-utils.js';
import { requireAnyPermission, hasPermission } from '../permissions.js';
import { logAuthEvent, extractRequestMetadata } from '../audit.js';
import { PeopleError, no } from './rules.js';
import { isStaff } from './service.js';

export const answer = (b, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'private, no-store' } });
export async function rightsFor(auth, who) {
  const can = (m, a) => hasPermission(auth.userId, m, a, auth.role);
  if (who === 'holder') { const [see, manage] = await Promise.all([can('shareholders', 'view'), can('shareholders', 'manage')]); return { photo: see || manage, papers: see || manage, addPhoto: manage, addPapers: manage }; }
  if (who !== 'staff') no('Choose whose photo or paper this is');
  const [list, see, manage, edit, create] = await Promise.all([can('staff', 'view'), can('people_papers', 'view'), can('people_papers', 'manage'), can('staff', 'update'), can('staff', 'create')]);
  return { photo: list || see || manage, papers: see || manage, addPhoto: manage || edit || create, addPapers: manage };
}
/** Everybody who works here knows the faces of the others. */
export const seesColleagues = async (auth) => auth.role === 'superadmin' || (await hasPermission(auth.userId, 'staff', 'view', auth.role)) || isStaff(auth.userId);
const DENIED = 'Your role does not allow this. Ask a superadmin for the right.';
export const allow = (yes) => { if (!yes) no(DENIED, 403); };
/** rights: one of them is needed to get in at all; what exactly is allowed depends on whose file it is. */
export const withRight = (rights, run) => async (request, ctx) => {
  const perm = await requireAnyPermission(request, rights); if (perm instanceof NextResponse) return perm;
  const log = (event, details) => logAuthEvent(event, perm.auth.userId, details, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });
  try { return await run({ request, auth: perm.auth, log, id: (await ctx?.params)?.id, q: new URL(request.url).searchParams }); } catch (e) {
    if (e instanceof PeopleError) return answer({ error: e.message }, e.status);
    console.error('[people]', e.message); return answer({ error: 'Something went wrong on the server. Nothing was changed.' }, 500);
  }
};
/** For a photo alone, being signed in is enough to ask; whose it is decides the rest. */
export const withLogin = (run) => async (request, ctx) => {
  const auth = await verifyAuth(request); if (!auth) return answer({ error: 'Authentication required' }, 401);
  const log = (event, details) => logAuthEvent(event, auth.userId, details, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });
  try { return await run({ auth, log, id: (await ctx?.params)?.id }); } catch (e) { if (e instanceof PeopleError) return answer({ error: e.message }, e.status); console.error('[people]', e.message); return answer({ error: 'Something went wrong on the server.' }, 500); }
};
export const SEE = ['staff.view', 'people_papers.view', 'people_papers.manage', 'shareholders.view', 'shareholders.manage'];
export const CHANGE = ['staff.update', 'staff.create', 'people_papers.manage', 'shareholders.manage'];
