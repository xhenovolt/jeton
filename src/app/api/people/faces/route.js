/**
 * GET: whose photo belongs to which login and staff record, for showing faces beside names.
 * Colleagues see each other. A login that is not of the staff, such as a shareholder's, sees only itself.
 */
import { answer, signedIn } from '@/lib/storage/route.js';
import { seesColleagues } from '@/lib/people/rights.js';
import { faces } from '@/lib/people/service.js';
export const dynamic = 'force-dynamic';
export const GET = signedIn(async ({ auth }) => answer(await faces(auth.userId, await seesColleagues(auth))));
