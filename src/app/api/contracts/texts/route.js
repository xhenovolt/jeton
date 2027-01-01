/** The texts that contracts and NDAs start from. GET, POST { id?, paper, kind, title, intro, clauses }, DELETE ?id=. contracts.manage */
import { answer, withRight } from '@/lib/contracts/route.js';
import { isId, listTexts, removeText, saveText } from '@/lib/contracts/service.js';

export const dynamic = 'force-dynamic';

export const GET = withRight('manage', async () => answer({ texts: await listTexts() }));
export const POST = withRight('manage', async ({ body, auth, log }) => {
  const b = await body(); if (b.id && !isId(b.id)) return answer({ error: 'Invalid request' }, 400);
  const id = await saveText(b, auth.userId); await log('CONTRACT_TEXT_SAVED', { text: id, paper: b.paper, kind: String(b.kind).slice(0, 80) });
  return answer({ id });
});
export const DELETE = withRight('manage', async ({ q, log }) => {
  if (!isId(q.get('id'))) return answer({ error: 'Invalid request' }, 400);
  await log('CONTRACT_TEXT_DELETED', await removeText(q.get('id'))); return answer({ success: true });
});
