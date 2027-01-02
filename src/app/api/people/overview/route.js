/** GET ?of=staff or holder: everybody's photo, and who still has no photo or ID. */
import { SEE, allow, answer, rightsFor, withRight } from '@/lib/people/rights.js';
import { overview } from '@/lib/people/service.js';
export const dynamic = 'force-dynamic';
export const GET = withRight(SEE, async ({ auth, q }) => { const who = q.get('of') === 'holder' ? 'holder' : 'staff'; const may = await rightsFor(auth, who); allow(may.photo); return answer({ people: await overview(who, may.papers), may }); });
