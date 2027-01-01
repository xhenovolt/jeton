/**
 * Contracts and NDAs for workers.
 *   GET                                        the list, and what this person may do           contracts.view
 *   GET ?start=1                               staff and kinds of worker, for a new one         contracts.manage
 *   POST { paper, textId, staffId | name }     starts one                                      contracts.manage
 */
import { answer, may, withRight } from '@/lib/contracts/route.js';
import { company, listContracts, listStaff, listTexts, makeContract } from '@/lib/contracts/service.js';

export const dynamic = 'force-dynamic';

const list = withRight('view', async ({ auth }) => {
  const [contracts, co, mayManage, maySign] = await Promise.all([listContracts(), company(), may(auth, 'manage'), may(auth, 'sign')]);
  return answer({ contracts, companyNamed: co.named, mayManage, maySign });
});
const start = withRight('manage', async () => answer({ staff: await listStaff(), texts: (await listTexts()).map(({ id, paper, kind }) => ({ id, paper, kind })) }));
export const GET = (request, ctx) => (new URL(request.url).searchParams.has('start') ? start : list)(request, ctx);

export const POST = withRight('manage', async ({ body, auth, log }) => {
  const b = await body(); const id = await makeContract(b, auth);
  await log('CONTRACT_STARTED', { contract: id, paper: b.paper });
  return answer({ id });
});
