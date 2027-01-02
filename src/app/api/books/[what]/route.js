/**
 * The company's books. Reading needs finance.view, every change finance.manage; opening a closed
 * month again needs a super admin.
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { withApproval } from '@/lib/approvals/guard.js';
import * as books from '@/lib/books/service.js';
import * as bank from '@/lib/books/bank.js';

const answer = (data, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
const failed = (e) => {
  if (e instanceof books.BooksError) return answer({ error: e.message }, 400);
  // P0001 is a rule the database itself keeps; its text is written for people.
  if (e?.code === 'P0001') return answer({ error: e.message.replace('The books are', 'Accounting is').replace('The books start', 'Accounting starts').replace('in the books', 'in Accounting').replace('is not open yet', 'has not started yet') }, 409);
  console.error('[books]', e?.message);
  return answer({ error: 'Accounting could not be reached. Nothing was changed. Try again.' }, 500);
};

const READ = {
  state: async (q) => {
    const settings = await books.settings();
    return settings ? { settings } : { settings: null, balances: await books.balancesBefore(q.start ?? '2027-01-01') };
  },
  opening: async () => { const s = await books.settings(); return { settings: s, balances: await books.openingNow() }; },
  report: async (q, s) => books.report(s, q),
  months: async (q, s) => books.byMonth(s, q),
  history: async (q, s) => books.history(q, s),
  bank: async () => bank.bankList(),
  'bank-check': async (q) => bank.bankOne(q),
  products: async (q, s) => books.productIncome(s, q),
  entries: async (q) => books.entries(q),
  check: async (q, s, done) => books.toCheck(s, done),
  accounts: async () => ({ accounts: await books.accounts(), categories: await books.categories() }),
};
const CHANGE = {
  open: books.openBooks, close: books.closeMonth, account: books.saveAccount, category: books.saveCategory,
  entry: books.writeEntry, move: books.moveEntry, undo: books.undoEntry, spread: books.spreadEntry,
  'bank-start': bank.bankStart, 'bank-tick': bank.bankTick, 'bank-finish': bank.bankFinish, 'bank-reopen': bank.bankReopen, 'bank-drop': bank.bankDrop,
};

export async function GET(request, { params }) {
  const perm = await requirePermission(request, 'finance.view');
  if (perm instanceof NextResponse) return perm;
  const { what } = await params; const q = Object.fromEntries(new URL(request.url).searchParams);
  if (!Object.hasOwn(READ, what)) return answer({ error: 'Not found' }, 404);
  try {
    if (what === 'state') return answer(await READ.state(q));
    const done = await books.sync();
    if (!done) return answer({ error: 'Accounting has not started yet.' }, 409);
    return answer(await READ[what](q, await books.settings(), done));
  } catch (e) { return failed(e); }
}

async function change(request, { params }) {
  const perm = await requirePermission(request, 'finance.manage');
  if (perm instanceof NextResponse) return perm;
  const { what } = await params;
  if (!Object.hasOwn(CHANGE, what)) return answer({ error: 'Not found' }, 404);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return answer({ error: 'Nothing was sent.' }, 400);
  if (what === 'close' && body.again && perm.auth.role !== 'superadmin') return answer({ error: 'Only a super admin can open a closed month again.' }, 403);
  try {
    if (what !== 'open' && !(await books.settings())) return answer({ error: 'Accounting has not started yet.' }, 409);
    return answer({ ok: true, id: (await CHANGE[what](body, perm.auth.userId)) ?? undefined });
  } catch (e) { return failed(e); }
}

export const POST = withApproval(change, {
  rights: ['finance.manage'], kinds: ['journal', 'close'], only: (b, { what }) => ['entry', 'undo'].includes(what) || (what === 'close' && !b.again),
  describe: (b, { params }) => books.costOf(params.what, b),
});
