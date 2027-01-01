/**
 * One contract or NDA.
 *   GET                                                       contracts.view
 *   PATCH  saves the draft and answers with the paper         contracts.manage
 *   DELETE removes a draft                                    contracts.manage
 *   POST { action: 'finish', version } | { action: 'new_version' } | { action: 'cancel', reason }     contracts.manage
 * A saved signature also needs contracts.sign.
 */
import { answer, may, withRight } from '@/lib/contracts/route.js';
import { cancelContract, finishContract, getContract, newVersion, removeContract, saveContract } from '@/lib/contracts/service.js';

export const dynamic = 'force-dynamic';

export const GET = withRight('view', async ({ id, auth }) => {
  const [contract, mayManage, maySign] = await Promise.all([getContract(id), may(auth, 'manage'), may(auth, 'sign')]);
  return answer({ contract, mayManage, maySign });
});
export const PATCH = withRight('manage', async ({ id, auth, body }) => answer(await saveContract(id, await body(), await may(auth, 'sign'))));
export const DELETE = withRight('manage', async ({ id, log }) => {
  const c = await removeContract(id); await log('CONTRACT_DRAFT_DELETED', { contract: id, title: c.title, worker: c.worker_name });
  return answer({ success: true });
});
export const POST = withRight('manage', async ({ id, auth, body, log }) => {
  const b = await body();
  if (b.action === 'finish') { const r = await finishContract(id, b.version, auth, await may(auth, 'sign')); await log('CONTRACT_FINISHED', { contract: id, number: r.number, savedSignatures: r.saved }); return answer(r); }
  if (b.action === 'new_version') { const next = await newVersion(id, auth); await log('CONTRACT_NEW_VERSION', { contract: id, next }); return answer({ id: next }); }
  if (b.action === 'cancel') { const number = await cancelContract(id, b.reason, auth.userId); await log('CONTRACT_CANCELLED', { contract: id, number, reason: String(b.reason).slice(0, 300) }); return answer({ success: true }); }
  return answer({ error: 'Invalid request' }, 400);
});
