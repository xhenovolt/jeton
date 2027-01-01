/**
 * The share register: who owns how many shares, how that changed, money between the company and its shareholders, and dividends.
 *
 * Ownership is always the sum of the completed changes, so it cannot drift. A change is asked for, approved with the decision
 * that the company took on paper, and completed with the paper that completes it. Money alone never changes who owns what,
 * and money from shareholders is share capital, not income.
 */
import { query, withTransaction } from '../db.js';
import { hasPermission } from '../permissions.js';
import { createNotification } from '../communication-notifications.js';
import { EQUITY_PERMISSIONS, EQUITY_SCHEMA } from './schema.js';
import { amountOf, count, fileType, heldBy, isDay, isId, issuedOf, no, OPEN, pastDay, PAYS_OUT, readClass, readDecision, readDividend, readFirstOffer, readHolder, readMove, readSettings, registerOf, SETTINGS, sharesOut, shortfall, standing, text, today, VALUE_KINDS } from './rules.js';

let ready;
export const ensureEquity = () => (ready ??= (async () => {
  await withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1005)'); await tx(EQUITY_SCHEMA); });
  for (const [module, action, what] of EQUITY_PERMISSIONS) {
    await query(`INSERT INTO permissions (module, action, description, name) SELECT $1::text, $2::text, $3::text, $1::text || '.' || $2::text WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = $1::text AND action = $2::text)`, [module, action, what])
      .catch((e) => console.error('[shareholders] permission', action, e.message));
  }
})().catch((e) => { ready = null; throw e; }));
/** One change at a time, so that the same shares are never given away twice. */
const locked = async (fn) => { await ensureEquity(); return withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1005)'); return fn(tx); }); };
const rows = async (run, sql, params) => (await run(sql, params)).rows;
const one = async (run, sql, params) => (await run(sql, params)).rows[0] ?? null;
const PERSON = (id) => `(SELECT COALESCE(NULLIF(to_jsonb(u)->>'name', ''), NULLIF(to_jsonb(u)->>'full_name', ''), u.email) FROM users u WHERE u.id = ${id})`;

export const getSettings = async (run = query) => ({ ...SETTINGS, ...(await one(run, 'SELECT value FROM equity_settings WHERE id = 1'))?.value });
export async function saveSettings(b, userId) {
  await ensureEquity(); const before = await getSettings(); const after = readSettings(b);
  await query('INSERT INTO equity_settings (id, value, updated_by) VALUES (1, $1, $2) ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()', [JSON.stringify(after), userId]);
  return { before, after };
}

/* ---- telling people ---- */
/** A message that does not arrive never stops the change itself. */
const tell = (ids, from, title, message, url = '/app/shareholders') => Promise.all([...new Set(ids)].filter((id) => id && id !== from).map((id) => createNotification({ recipientUserId: id, actorUserId: from, type: 'info', title, message, actionUrl: url }).catch((e) => console.error('[shareholders] notice', e.message))));
async function whoMay(action) {
  const people = await rows(query, 'SELECT id, role FROM users WHERE is_active = true');
  const can = await Promise.all(people.map((p) => hasPermission(p.id, 'shareholders', action, p.role))); return people.filter((_, i) => can[i]).map((p) => p.id);
}
const loginOf = async (holderId) => (holderId ? (await one(query, 'SELECT user_id FROM equity_holders WHERE id = $1', [holderId]))?.user_id : null);

/* ---- reading ---- */
const CLASSES = `SELECT id, name, authorised::float AS authorised, par::float AS par, votes::float AS votes, note FROM equity_classes ORDER BY created_at, name`;
const DONE = `SELECT id, kind, about, class_id, from_id, to_id, shares::float AS shares, done_on::text AS on FROM equity_moves WHERE state = 'done'`;
const MOVES = `SELECT m.id, m.number::int AS number, m.kind, m.about, (SELECT a.number::int FROM equity_moves a WHERE a.id = m.about) AS about_number, m.class_id, c.name AS class, m.from_id, f.name AS from_name, m.to_id, t.name AS to_name,
    m.shares::float AS shares, m.price::float AS price, m.note, m.state, m.asked_by, h.name AS asked_by_name, m.waits_for, w.name AS waits_for_name, m.created_at, ${PERSON('m.created_by')} AS created_by, m.body, m.decided_on::text AS decided_on, m.reference, m.first_offer,
    ${PERSON('m.approved_by')} AS approved_by, m.approved_at, m.done_on::text AS done_on, m.done_reference, ${PERSON('m.done_by')} AS done_by, m.done_at, m.close_reason, ${PERSON('m.closed_by')} AS closed_by,
    COALESCE((SELECT SUM(x.amount) FROM equity_money x WHERE x.move_id = m.id AND x.undone_at IS NULL), 0)::float AS paid,
    EXISTS (SELECT 1 FROM equity_moves u WHERE u.about = m.id AND u.state = 'done') AS corrected
  FROM equity_moves m JOIN equity_classes c ON c.id = m.class_id LEFT JOIN equity_holders f ON f.id = m.from_id LEFT JOIN equity_holders t ON t.id = m.to_id LEFT JOIN equity_holders h ON h.id = m.asked_by LEFT JOIN equity_holders w ON w.id = m.waits_for`;
const NEWEST = ` ORDER BY m.state IN ('asked', 'waiting', 'approved') DESC, COALESCE(m.done_on, m.created_at::date) DESC, m.number DESC`;
const MONEY = `SELECT x.id, x.kind, x.holder_id, h.name AS holder, x.move_id, m.number::int AS move, x.dividend_id, x.amount::float AS amount, x.paid_on::text AS paid_on, x.reference, a.name AS account, x.undone_at, x.undo_reason, ${PERSON('x.created_by')} AS created_by
  FROM equity_money x LEFT JOIN equity_holders h ON h.id = x.holder_id LEFT JOIN equity_moves m ON m.id = x.move_id LEFT JOIN accounts a ON a.id = x.account_id`;
const DIVIDENDS = `SELECT d.id, d.class_id, c.name AS class, d.each::float AS each, d.tax::float AS tax, d.held_on::text AS held_on, d.pay_on::text AS pay_on, d.note, d.state, d.body, d.declared_on::text AS declared_on, d.reference, d.close_reason, ${PERSON('d.declared_by')} AS declared_by, ${PERSON('d.created_by')} AS created_by,
    EXISTS (SELECT 1 FROM equity_money x WHERE x.dividend_id = d.id AND x.kind = 'tax' AND x.undone_at IS NULL) AS tax_paid
  FROM equity_dividends d JOIN equity_classes c ON c.id = d.class_id`;
const LINES = `SELECT l.id, l.dividend_id, l.holder_id, h.name, l.shares::float AS shares, l.gross::float AS gross, l.tax::float AS tax, l.net::float AS net, x.id AS payment_id, x.paid_on::text AS paid_on, a.name AS account
  FROM equity_dividend_lines l JOIN equity_holders h ON h.id = l.holder_id LEFT JOIN equity_money x ON x.line_id = l.id AND x.undone_at IS NULL LEFT JOIN accounts a ON a.id = x.account_id`;
const VALUES = `SELECT v.id, v.class_id, c.name AS class, v.kind, v.each::float AS each, v.valued_on::text AS valued_on, v.basis, ${PERSON('v.created_by')} AS created_by FROM equity_values v JOIN equity_classes c ON c.id = v.class_id WHERE v.removed_at IS NULL ORDER BY v.valued_on DESC, v.created_at DESC`;
const PAPERS = `SELECT p.id, p.holder_id, p.name, p.type, p.size, p.shared, p.created_at, ${PERSON('p.created_by')} AS created_by FROM equity_papers p WHERE p.removed_at IS NULL`;

async function shownDividends(where = '', params = []) {
  const [list, lines] = await Promise.all([rows(query, `${DIVIDENDS} ${where} ORDER BY d.created_at DESC`, params), rows(query, `${LINES} ORDER BY h.name`)]);
  return list.map((d) => { const own = lines.filter((l) => l.dividend_id === d.id); const sum = (k) => own.reduce((n, l) => n + l[k], 0); return { ...d, lines: own, gross: sum('gross'), taxed: sum('tax'), net: sum('net') }; });
}
const optional = async (sql, params) => { try { return (await query(sql, params)).rows; } catch (e) { if (['42P01', '42703'].includes(e?.code)) return []; throw e; } };

/** What Accounting says, once it is started: profit not yet given out, this year, and share capital. Null before that. */
async function accountingSays() {
  const books = await import('../books/service.js'); const s = await books.settings(); if (!s) return null;
  await books.sync(); const r = await books.report(s, {});
  const n = (await one(query, `SELECT COALESCE(SUM(l.credit - l.debit) FILTER (WHERE a.type IN ('income', 'expense') OR a.role IN ('dividends', 'drawings')), 0)::float AS left, COALESCE(SUM(l.credit - l.debit) FILTER (WHERE a.role = 'capital'), 0)::float AS capital,
      COALESCE(SUM(l.debit - l.credit) FILTER (WHERE a.money_account_id IS NOT NULL), 0)::float AS cash FROM gl_lines l JOIN gl_accounts a ON a.id = l.account_id JOIN gl_entries e ON e.id = l.entry_id WHERE e.entry_date <= $1`, [today()]));
  return { start: s.start_date, from: r.from, to: r.to, income: r.income.totalIncome, expense: r.income.totalExpense, profit: r.income.profit, ...n };
}
const accounting = () => accountingSays().catch((e) => { console.error('[shareholders] accounting', e.message); return null; });

/** Rows in the share tables of an earlier version. They are shown, never used in a sum. */
async function olderRecords() {
  const [a, b] = await Promise.all([
    optional(`SELECT s.name, (SELECT MAX(to_jsonb(x)->>'percentage') FROM share_allocations x WHERE to_jsonb(x)->>'shareholder_id' = s.id::text) AS percent, LEFT(to_jsonb(s)->>'created_at', 10) AS since FROM shareholders s ORDER BY s.name LIMIT 50`),
    optional(`SELECT to_jsonb(s)->>'shareholder_name' AS name, to_jsonb(s)->>'shares_owned' AS shares, LEFT(to_jsonb(s)->>'acquisition_date', 10) AS since FROM shareholdings s ORDER BY 1 LIMIT 50`),
  ]);
  return [...a, ...b].filter((r) => r.name);
}

/** Everything on the Shareholders page, for one day. */
export async function overview(on) {
  await ensureEquity(); const date = isDay(on) ? on : today();
  const [classes, holders, done, moves, money, values, settings, older, accountsList, users] = await Promise.all([
    rows(query, CLASSES), rows(query, `SELECT h.id, h.name, h.kind, h.details, h.user_id, ${PERSON('h.user_id')} AS login FROM equity_holders h ORDER BY h.name`), rows(query, DONE), rows(query, MOVES + NEWEST), rows(query, `${MONEY} ORDER BY x.paid_on DESC, x.created_at DESC`),
    rows(query, VALUES), getSettings(), olderRecords(), rows(query, `SELECT id, name FROM accounts WHERE is_active AND currency = 'UGX' ORDER BY name`), rows(query, `SELECT p.id, ${PERSON('p.id')} AS name FROM users p WHERE is_active = true ORDER BY 2`),
  ]);
  const r = registerOf(classes, holders, done, date); const info = new Map(holders.map((h) => [h.id, h])); const promised = (c) => moves.filter((m) => m.state === 'approved' && m.kind === 'issue' && m.class_id === c).reduce((n, m) => n + m.shares, 0);
  return {
    on: date, settings, issued: r.issued, classes: classes.map((c, i) => ({ ...c, ...r.classes[i], promised: promised(c.id) })),
    holders: r.holders.map((h) => ({ ...h, name: info.get(h.id).name, kind: info.get(h.id).kind, login: info.get(h.id).login })).sort((a, b) => b.shares - a.shares || a.name.localeCompare(b.name)),
    moves, money, values, older, accounts: accountsList, users: users.filter((u) => !holders.some((h) => h.user_id === u.id)), dividends: await shownDividends(), accounting: await accounting().then((a) => a && { start: a.start, left: a.left, capital: a.capital }),
  };
}

/** One shareholder, with everything that ever happened to their shares. */
export async function holderPage(id, { own = false } = {}) {
  await ensureEquity(); const h = isId(id) ? await one(query, `SELECT h.id, h.name, h.kind, h.details, h.user_id, ${PERSON('h.user_id')} AS login FROM equity_holders h WHERE h.id = $1`, [id]) : null; if (!h) no('This shareholder is not in the register', 404);
  const [classes, done, moves, money, lines, papers] = await Promise.all([
    rows(query, CLASSES), rows(query, DONE), rows(query, `${MOVES} WHERE (m.from_id = $1 OR m.to_id = $1 OR m.asked_by = $1)${NEWEST}`, [id]), rows(query, `${MONEY} WHERE x.holder_id = $1 ORDER BY x.paid_on DESC, x.created_at DESC`, [id]),
    shownDividends(`WHERE d.state = 'declared' AND EXISTS (SELECT 1 FROM equity_dividend_lines l WHERE l.dividend_id = d.id AND l.holder_id = $1)`, [id]), rows(query, `${PAPERS} AND p.holder_id = $1${own ? ' AND p.shared' : ''} ORDER BY p.created_at DESC`, [id]),
  ]);
  const part = registerOf(classes, [h], done, today()).holders[0]; const live = money.filter((m) => !m.undone_at); const sum = (kinds) => live.filter((m) => kinds.includes(m.kind)).reduce((n, m) => n + m.amount, 0);
  const dividends = lines.map(({ lines: all, gross, taxed, net, ...d }) => ({ ...d, ...all.find((l) => l.holder_id === id), id: d.id }));
  return { holder: { ...h, ...part }, moves, money, papers, dividends, totals: { contributed: sum(['in', 'before', 'other']), back: sum(['back']), dividends: sum(['dividend']), coming: dividends.filter((d) => !d.payment_id).reduce((n, d) => n + d.net, 0) } };
}

/* ---- classes and shareholders ---- */
export const saveClass = (id, b, userId) => locked(async (tx) => {
  const v = readClass(b); if (id && !isId(id)) no('Choose the kind of share');
  if (await one(tx, 'SELECT 1 FROM equity_classes WHERE LOWER(name) = LOWER($1) AND id IS DISTINCT FROM $2::uuid', [v.name, id ?? null])) no('There is already a kind of share with this name');
  if (!id) return { id: (await one(tx, 'INSERT INTO equity_classes (name, authorised, par, votes, note, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [v.name, v.authorised, v.par, v.votes, v.note, userId])).id, after: v };
  const before = await one(tx, 'SELECT name, authorised::float AS authorised, par::float AS par, votes::float AS votes, note FROM equity_classes WHERE id = $1', [id]) ?? no('This kind of share is gone', 404);
  const issued = issuedOf(standing(await rows(tx, DONE)), id); if (v.authorised < issued) no(`${count(issued)} of these shares are already issued, so the company cannot be allowed fewer than that`);
  await tx('UPDATE equity_classes SET name = $2, authorised = $3, par = $4, votes = $5, note = $6 WHERE id = $1', [id, v.name, v.authorised, v.par, v.votes, v.note]); return { id, before, after: v };
});
export const saveHolder = (id, b, userId) => locked(async (tx) => {
  const v = readHolder(b); if (id && !isId(id)) no('Choose a shareholder');
  if (v.user) { if (!(await one(tx, 'SELECT 1 FROM users WHERE id = $1', [v.user]))) no('This login is gone'); if (await one(tx, 'SELECT 1 FROM equity_holders WHERE user_id = $1 AND id IS DISTINCT FROM $2::uuid', [v.user, id ?? null])) no('This login already belongs to another shareholder'); }
  if (!id) return { id: (await one(tx, 'INSERT INTO equity_holders (name, kind, user_id, details, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id', [v.name, v.kind, v.user, JSON.stringify(v.details), userId])).id, name: v.name, login: v.user };
  const old = await one(tx, 'SELECT name, kind, user_id, details FROM equity_holders WHERE id = $1 FOR UPDATE', [id]) ?? no('This shareholder is not in the register', 404);
  await tx('UPDATE equity_holders SET name = $2, kind = $3, user_id = $4, details = $5 WHERE id = $1', [id, v.name, v.kind, v.user, JSON.stringify(v.details)]);
  // The log says what changed, not the numbers themselves.
  return { id, name: v.name, nameBefore: old.name, loginBefore: old.user_id, login: v.user, changed: Object.keys(v.details).filter((k) => (old.details[k] ?? '') !== v.details[k]) };
});

/* ---- changes in who owns what ---- */
const theMove = async (tx, id, ...states) => {
  const m = isId(id) ? await one(tx, 'SELECT m.*, m.shares::float AS shares, m.price::float AS price, m.done_on::text AS done_on, m.decided_on::text AS decided_on FROM equity_moves m WHERE id = $1 FOR UPDATE', [id]) : null; if (!m) no('This share change is gone', 404);
  if (states.length && !states.includes(m.state)) no('Somebody has already dealt with this. Refresh the page.', 409); return m;
};
/** Shares of a holder that are not yet promised to somebody else. What others merely ask for does not count. */
async function free(tx, classId, holderId) {
  const held = heldBy(standing(await rows(tx, DONE)), classId, holderId);
  const going = (await one(tx, `SELECT COALESCE(SUM(shares), 0)::float AS n FROM equity_moves WHERE class_id = $1 AND from_id = $2 AND (state IN ('waiting', 'approved') OR (state = 'asked' AND asked_by = $2)) AND kind <> 'undo'`, [classId, holderId])).n; return { held, free: held - going };
}
/** asked_by: the shareholder who asks; waits_for: the other one, who has to agree first. */
async function addMove(tx, v, userId, { askedBy = null, waitsFor = null } = {}) {
  const c = await one(tx, 'SELECT id, authorised::float AS authorised FROM equity_classes WHERE id = $1', [v.class]) ?? no('This kind of share is gone', 404);
  for (const h of [v.from, v.to]) if (h && !(await one(tx, 'SELECT 1 FROM equity_holders WHERE id = $1', [h]))) no('This shareholder is not in the register', 404);
  if (v.from) { const s = await free(tx, v.class, v.from); if (v.shares > s.free) no(s.held === s.free ? `They hold ${count(s.held)} of these shares, so ${count(v.shares)} cannot be given away` : `They hold ${count(s.held)} of these shares, and ${count(s.held - s.free)} are already promised in another change`); }
  if (v.kind === 'issue') { const left = c.authorised - issuedOf(standing(await rows(tx, DONE)), v.class); if (v.shares > left) no(`The company may issue ${count(Math.max(0, left))} more of these shares. To issue ${count(v.shares)}, the allowed number has to be raised first.`); }
  return (await one(tx, `INSERT INTO equity_moves (kind, class_id, from_id, to_id, shares, price, note, state, asked_by, waits_for, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, number::int AS number`, [v.kind, v.class, v.from, v.to, v.shares, v.price, v.note, waitsFor ? 'asked' : 'waiting', askedBy, waitsFor, userId]));
}
export async function proposeMove(b, userId) {
  const v = readMove(b); const m = await locked((tx) => addMove(tx, v, userId));
  await tell(await whoMay('approve'), userId, 'A share change waits for approval', `Share change ${m.number}`); return { ...m, ...v };
}
/** A wrong entry is corrected by the same change the other way round, which goes through the same steps. */
export async function proposeUndo(id, why, userId) {
  const note = text(why, 500); if (!note) no('Say what was wrong');
  const m = await locked(async (tx) => {
    const old = await theMove(tx, id, 'done'); if (old.kind === 'undo') no('A correction cannot be corrected. Enter the right change as a new one.');
    if (await one(tx, `SELECT 1 FROM equity_moves WHERE about = $1 AND state NOT IN ('refused', 'withdrawn')`, [id])) no('There is already a correction for this change', 409);
    return { ...(await one(tx, `INSERT INTO equity_moves (kind, about, class_id, from_id, to_id, shares, price, note, state, created_by) VALUES ('undo', $1, $2, $3, $4, $5, $6, $7, 'waiting', $8) RETURNING id, number::int AS number`, [id, old.class_id, old.to_id, old.from_id, old.shares, old.price, note, userId])), corrects: Number(old.number) };
  });
  await tell(await whoMay('approve'), userId, 'A correction of the share register waits for approval', `Share change ${m.number} corrects change ${m.corrects}`); return m;
}

/** With a second person switched on, whoever asked for it or is on one side of it cannot approve it. */
async function notTheSame(tx, m, userId) {
  if (!(await getSettings(tx)).second) return;
  if (m.created_by === userId) no('You entered this yourself, so somebody else has to approve it. This can be changed under Settings on this page.', 403);
  if (await one(tx, 'SELECT 1 FROM equity_holders WHERE user_id = $1 AND id = ANY($2::uuid[])', [userId, [m.from_id, m.to_id].filter(Boolean)])) no('These are your own shares, so somebody else has to approve it', 403);
}
async function approveIn(tx, m, b, userId) {
  const d = readDecision(b); const first = readFirstOffer(m.kind, b.firstOffer); await notTheSame(tx, m, userId);
  const price = m.price ?? amountOf(b.price, 'the price of one share'); if (m.kind === 'issue' && price === null) no('Type the price of one share, or 0 when nothing is paid for them');
  await tx(`UPDATE equity_moves SET state = 'approved', body = $2, decided_on = $3, reference = $4, first_offer = $5, price = $6, approved_by = $7, approved_at = NOW() WHERE id = $1`, [m.id, d.body, d.on, d.reference, first, price, userId]); return { ...d, firstOffer: first, price };
}
async function completeIn(tx, m, b, userId) {
  const reference = text(b.doneReference, 200); if (!reference) no('Type which paper completes this, such as the signed transfer form or the return of allotment');
  let on;
  if (m.kind === 'undo') {
    const old = await theMove(tx, m.about, 'done'); on = old.done_on;
    if (await one(tx, 'SELECT 1 FROM equity_money WHERE move_id = $1 AND undone_at IS NULL', [m.about])) no('There is money recorded for the change that is being corrected. Undo that first.', 409);
  } else on = pastDay(b.doneOn, 'the day the shares changed hands');
  const done = [...(await rows(tx, DONE)), { class_id: m.class_id, from_id: m.from_id, to_id: m.to_id, shares: m.shares, on }]; const short = shortfall(done);
  if (short) { const h = await one(tx, 'SELECT name FROM equity_holders WHERE id = $1', [short.holder_id]); no(`${h.name} would be ${count(short.shares)} shares short on ${short.on}. Check the date and the number of shares.`, 409); }
  const c = await one(tx, 'SELECT authorised::float AS authorised FROM equity_classes WHERE id = $1', [m.class_id]); const issued = issuedOf(standing(done), m.class_id); if (issued > c.authorised) no(`The company may issue ${count(c.authorised)} of these shares in all. This would make ${count(issued)}.`, 409);
  await tx(`UPDATE equity_moves SET state = 'done', done_on = $2, done_reference = $3, done_by = $4, done_at = NOW() WHERE id = $1`, [m.id, on, reference, userId]); return { on, reference };
}
/** A dividend that is declared keeps its list, so a change from before the deciding day is said out loud. */
const touchesDividend = (tx, m, on) => one(tx, `SELECT 1 FROM equity_dividends WHERE class_id = $1 AND state = 'declared' AND held_on >= $2`, [m.class_id, on]).then(Boolean);

async function sayTo(m, userId, title, message) { await tell(await Promise.all([m.from_id, m.to_id, m.asked_by].map(loginOf)), userId, title, message, '/app/my-shares'); }

/** do: answer (for a shareholder without a login), approve, complete, refuse, withdraw. */
export async function actOnMove(id, b, userId) {
  const r = await locked(async (tx) => {
    if (b.do === 'approve') { const m = await theMove(tx, id, 'waiting'); return { m, event: 'SHARES_APPROVED', details: await approveIn(tx, m, b, userId), say: ['Share change approved', 'It still has to be completed before the shares change hands.'] }; }
    if (b.do === 'complete') { const m = await theMove(tx, id, 'approved'); const details = await completeIn(tx, m, b, userId); return { m, event: 'SHARES_COMPLETED', details, say: ['Share change completed', 'The share register has been brought up to date.'], dividend: await touchesDividend(tx, m, details.on) }; }
    if (b.do === 'answer') {
      const m = await theMove(tx, id, 'asked'); const note = text(b.reason, 200); if (!note) no('Type how they answered, such as a letter or a call, and when');
      await tx(b.yes === true ? `UPDATE equity_moves SET state = 'waiting', waits_for = NULL, note = CONCAT_WS(' ', NULLIF(note, ''), 'Agreed: ' || $2::text) WHERE id = $1` : `UPDATE equity_moves SET state = 'refused', close_reason = $2, closed_by = $3, closed_at = NOW() WHERE id = $1`, b.yes === true ? [id, note] : [id, note, userId]);
      return { m, event: 'SHARES_ANSWERED', details: { yes: b.yes === true, note }, say: [b.yes === true ? 'The other shareholder agreed' : 'The other shareholder said no', note] };
    }
    if (b.do === 'refuse' || b.do === 'withdraw') {
      const m = await theMove(tx, id, ...OPEN); const why = text(b.reason); if (!why) no('Say why');
      if (await one(tx, 'SELECT 1 FROM equity_money WHERE move_id = $1 AND undone_at IS NULL', [id])) no('There is money recorded for this change. Undo that first.', 409);
      await tx('UPDATE equity_moves SET state = $2, close_reason = $3, closed_by = $4, closed_at = NOW() WHERE id = $1', [id, b.do === 'refuse' ? 'refused' : 'withdrawn', why, userId]);
      return { m, event: b.do === 'refuse' ? 'SHARES_REFUSED' : 'SHARES_WITHDRAWN', details: { reason: why }, say: [b.do === 'refuse' ? 'Share change refused' : 'Share change withdrawn', why] };
    }
    return no('Choose what to do');
  });
  await sayTo(r.m, userId, ...r.say); return { event: r.event, details: { move: Number(r.m.number), id, ...r.details }, dividend: r.dividend };
}
/** From the papers: a change that happened before, entered with its decision in one go. */
export async function enterMove(b, userId) {
  const v = readMove(b); const kind = b.paid === 'other' ? 'other' : 'before'; const paid = v.kind === 'issue' ? amountOf(b.paidAmount, 'what was paid') : null;
  return locked(async (tx) => {
    if ((await getSettings(tx)).second) no('A second person has to approve every change, so this goes step by step. Leave the tick out.', 403);
    const { id, number } = await addMove(tx, v, userId); const decision = await approveIn(tx, await theMove(tx, id, 'waiting'), b, userId); const done = await completeIn(tx, await theMove(tx, id, 'approved'), b, userId);
    if (paid) await noteMoney(tx, await theMove(tx, id, 'done'), { kind, amount: paid, on: done.on, reference: done.reference }, userId);
    return { id, number, ...v, decision, done, paid };
  });
}

/* ---- money ---- */
async function roomFor(tx, m, amount, kinds) {
  const due = m.shares * (m.price ?? 0); const had = (await one(tx, 'SELECT COALESCE(SUM(amount), 0)::float AS n FROM equity_money WHERE move_id = $1 AND kind = ANY($2) AND undone_at IS NULL', [m.id, kinds])).n;
  if (Math.round((had + amount) * 100) > Math.round(due * 100)) no(due ? `The agreed price is UGX ${count(due)} and UGX ${count(had)} is already recorded, so at most UGX ${count(Math.max(0, due - had))} can be added` : 'No price was agreed for these shares, so there is nothing to pay');
}
const IN = ['in', 'before', 'other'];
async function noteMoney(tx, m, { kind, amount, on, reference }, userId) {
  await roomFor(tx, m, amount, IN);
  return (await one(tx, 'INSERT INTO equity_money (kind, holder_id, move_id, amount, paid_on, reference, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id', [kind, m.to_id, m.id, amount, on, reference, userId])).id;
}
/** A row in equity_money with its row on the account. The ledger says "adjustment", which no report counts as income or cost. */
async function moveMoney(tx, { kind, holder = null, move = null, dividend = null, line = null, account, amount, on, reference, what }, userId) {
  if (!isId(account)) no('Choose the account'); const a = await one(tx, `SELECT name FROM accounts WHERE id = $1 AND is_active AND currency = 'UGX'`, [account]) ?? no('Choose an account in UGX that is in use');
  const id = (await one(tx, 'SELECT gen_random_uuid() AS id')).id; const out = PAYS_OUT.includes(kind);
  const ledger = (await one(tx, `INSERT INTO ledger (account_id, amount, currency, source_type, source_id, description, category, entry_date, created_by) VALUES ($1, $2, 'UGX', 'adjustment', $3, $4, $5, $6, $7) RETURNING id`, [account, out ? -amount : amount, id, what, ['dividend', 'tax'].includes(kind) ? 'dividends' : 'share_capital', on, userId])).id;
  await tx('INSERT INTO equity_money (id, kind, holder_id, move_id, dividend_id, line_id, account_id, amount, paid_on, reference, ledger_id, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)', [id, kind, holder, move, dividend, line, account, amount, on, reference, ledger, userId]);
  return { id, kind, amount, account: a.name };
}
const nameOf = async (tx, id) => (await one(tx, 'SELECT name FROM equity_holders WHERE id = $1', [id]))?.name;

/** What a payment out would be, for the approval limit. Read only. */
export async function costOf(b) {
  await ensureEquity(); const common = { kind: 'owners', accounts: [b.account], link: '/app/shareholders' }; const details = [['Date', b.on], ['Reference', text(b.reference, 120)]];
  if (b.kind === 'back' && isId(b.move)) { const m = await one(query, `SELECT m.number, h.name FROM equity_moves m JOIN equity_holders h ON h.id = m.from_id WHERE m.id = $1 AND m.kind = 'cancel'`, [b.move]); return m && Number(b.amount) > 0 && { ...common, what: `Paid back to ${m.name} for shares taken back, change ${m.number}`, amount: amountOf(b.amount, 'the amount'), details }; }
  if (!isId(b.dividend)) return null;
  if (b.kind === 'tax') { const t = await one(query, `SELECT SUM(tax)::float AS n FROM equity_dividend_lines WHERE dividend_id = $1`, [b.dividend]); return t?.n > 0 && { ...common, what: 'Tax kept back from a dividend', amount: t.n, details }; }
  if (b.kind === 'dividend' && Array.isArray(b.lines) && b.lines.length && b.lines.every(isId)) { const l = await one(query, `SELECT COUNT(*)::int AS people, SUM(net)::float AS n, STRING_AGG(h.name, ', ' ORDER BY h.name) AS names FROM equity_dividend_lines l JOIN equity_holders h ON h.id = l.holder_id WHERE l.dividend_id = $1 AND l.id = ANY($2::uuid[])`, [b.dividend, b.lines]); return l?.n > 0 && { ...common, what: `Dividend for ${l.people === 1 ? '1 shareholder' : `${l.people} shareholders`}`, amount: l.n, details: [['To', l.names], ...details] }; }
  return null;
}
export const isMoneyIn = async (id) => { await ensureEquity(); return isId(id) && await one(query, `SELECT x.amount::float AS amount, x.account_id, h.name FROM equity_money x JOIN equity_holders h ON h.id = x.holder_id WHERE x.id = $1 AND x.kind = 'in' AND x.undone_at IS NULL`, [id]); };

/** Only what was really paid. One kind at a time. */
export const recordMoney = (b, userId) => locked(async (tx) => {
  const on = pastDay(b.on, 'the day it was paid'); const reference = text(b.reference, 120); const base = { account: b.account, on, reference };
  if (['in', 'before', 'other', 'back'].includes(b.kind)) {
    const m = await theMove(tx, b.move); if (!['approved', 'done'].includes(m.state)) no('This share change has to be approved first', 409); if ((b.kind === 'back') !== (m.kind === 'cancel') || !['issue', 'cancel'].includes(m.kind)) no('This money does not belong to this kind of change');
    if (await one(tx, `SELECT 1 FROM equity_moves WHERE about = $1 AND state NOT IN ('refused', 'withdrawn')`, [m.id])) no('This change is being corrected, so no money can be added', 409);
    const amount = amountOf(b.amount, 'the amount', { zero: false }) ?? no('Type the amount');
    if (b.kind === 'before' || b.kind === 'other') { if (!reference) no(b.kind === 'other' ? 'Type what was given instead of money, and how its worth was decided' : 'Type where this is written, such as a receipt or the minutes'); return [{ id: await noteMoney(tx, m, { kind: b.kind, amount, on, reference }, userId), kind: b.kind, amount }]; }
    await roomFor(tx, m, amount, b.kind === 'in' ? IN : ['back']); const holder = m.to_id ?? m.from_id; const name = await nameOf(tx, holder);
    return [await moveMoney(tx, { ...base, kind: b.kind, holder, move: m.id, amount, what: b.kind === 'in' ? `Share capital from ${name}` : `Shares taken back from ${name}` }, userId)];
  }
  const d = isId(b.dividend) ? await one(tx, 'SELECT d.*, d.declared_on::text AS declared_on FROM equity_dividends d WHERE id = $1 FOR UPDATE', [b.dividend]) : null; if (!d) no('This dividend is gone', 404);
  if (d.state !== 'declared') no('Only a dividend that is declared can be paid', 409); if (on < d.declared_on) no(`This dividend was declared on ${d.declared_on}, so it cannot be paid before that`);
  if (b.kind === 'tax') {
    const sum = (await one(tx, 'SELECT SUM(tax)::float AS n FROM equity_dividend_lines WHERE dividend_id = $1', [d.id])).n; if (!(sum > 0)) no('No tax was kept back from this dividend');
    if (await one(tx, `SELECT 1 FROM equity_money WHERE dividend_id = $1 AND kind = 'tax' AND undone_at IS NULL`, [d.id])) no('This tax is already recorded as paid. Refresh the page.', 409);
    return [await moveMoney(tx, { ...base, kind: 'tax', dividend: d.id, amount: sum, what: 'Tax kept back from a dividend' }, userId)];
  }
  if (b.kind !== 'dividend') no('Choose what was paid');
  const ids = [...new Set(Array.isArray(b.lines) ? b.lines : [])]; if (!ids.length || !ids.every(isId)) no('Choose at least one shareholder');
  const lines = await rows(tx, `${LINES} WHERE l.dividend_id = $1 AND l.id = ANY($2::uuid[]) ORDER BY h.name`, [d.id, ids]); if (lines.length !== ids.length) no('One of these is gone. Refresh the page.', 409); const paid = lines.find((l) => l.payment_id); if (paid) no(`${paid.name} is already recorded as paid. Refresh the page.`, 409);
  const out = []; for (const l of lines) if (l.net > 0) out.push(await moveMoney(tx, { ...base, kind: 'dividend', holder: l.holder_id, dividend: d.id, line: l.id, amount: l.net, what: `Dividend for ${l.name}` }, userId));
  return out.length ? out : no('There is nothing to pay');
});
export const undoMoney = (id, reason, userId) => locked(async (tx) => {
  const why = text(reason, 200); if (!why) no('Say why'); const x = isId(id) ? await one(tx, 'SELECT x.*, x.amount::float AS amount FROM equity_money x WHERE id = $1 FOR UPDATE', [id]) : null; if (!x) no('This record is gone', 404); if (x.undone_at) no('This was already undone. Refresh the page.', 409);
  const was = x.ledger_id && await one(tx, 'SELECT description, category FROM ledger WHERE id = $1', [x.ledger_id]);
  const back = x.ledger_id ? (await one(tx, `INSERT INTO ledger (account_id, amount, currency, source_type, source_id, description, category, entry_date, created_by) VALUES ($1, $2, 'UGX', 'adjustment', $3, $4, $5, $6, $7) RETURNING id`, [x.account_id, PAYS_OUT.includes(x.kind) ? x.amount : -x.amount, x.id, `VOID: ${was?.description ?? 'Shareholders'}`, was?.category ?? 'share_capital', today(), userId])).id : null;
  await tx('UPDATE equity_money SET undo_ledger_id = $2, undone_by = $3, undone_at = NOW(), undo_reason = $4 WHERE id = $1', [id, back, userId, why]); return { money: id, kind: x.kind, amount: x.amount, reason: why };
});

/* ---- dividends ---- */
const heldFor = async (tx, heldOn) => standing(await rows(tx, DONE), heldOn);
export const proposeDividend = async (b, userId) => {
  const v = readDividend(b);
  const r = await locked(async (tx) => {
    if (!(await one(tx, 'SELECT 1 FROM equity_classes WHERE id = $1', [v.class]))) no('This kind of share is gone', 404);
    if (!sharesOut({ class_id: v.class, ...v }, await heldFor(tx, v.heldOn)).length) no(`Nobody held these shares on ${v.heldOn}`);
    return (await one(tx, 'INSERT INTO equity_dividends (class_id, each, tax, held_on, pay_on, note, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id', [v.class, v.each, v.tax, v.heldOn, v.payOn, v.note, userId])).id;
  });
  await tell(await whoMay('approve'), userId, 'A dividend waits to be declared', v.note || `UGX ${count(v.each)} for each share`); return { dividend: r, ...v };
};
/** What everybody would get if it were declared now. */
export async function previewDividend(id) { await ensureEquity(); const d = isId(id) ? await one(query, 'SELECT class_id, each::float AS each, tax::float AS tax, held_on::text AS held_on FROM equity_dividends WHERE id = $1', [id]) : null; if (!d) no('This dividend is gone', 404); return sharesOut(d, await heldFor(query, d.held_on)); }
export async function actOnDividend(id, b, userId) {
  const r = await locked(async (tx) => {
    const d = isId(id) ? await one(tx, 'SELECT d.*, d.each::float AS each, d.tax::float AS tax, d.held_on::text AS held_on FROM equity_dividends d WHERE id = $1 FOR UPDATE', [id]) : null; if (!d) no('This dividend is gone', 404);
    if (b.do === 'declare') {
      if (d.state !== 'waiting') no('Somebody has already dealt with this dividend. Refresh the page.', 409); await notTheSame(tx, d, userId); const v = readDecision(b);
      const lines = sharesOut(d, await heldFor(tx, d.held_on)); if (!lines.length) no('Nobody would get anything');
      const gross = lines.reduce((n, l) => n + l.gross, 0); if (Number(b.seen) !== gross) no('The register changed since you opened this. Look at the amounts again.', 409);
      await tx('INSERT INTO equity_dividend_lines (dividend_id, holder_id, shares, gross, tax, net) SELECT $1, x.holder_id, x.shares, x.gross, x.tax, x.net FROM jsonb_to_recordset($2::jsonb) AS x(holder_id uuid, shares bigint, gross numeric, tax numeric, net numeric)', [id, JSON.stringify(lines)]);
      await tx(`UPDATE equity_dividends SET state = 'declared', body = $2, declared_on = $3, reference = $4, declared_by = $5, declared_at = NOW() WHERE id = $1`, [id, v.body, v.on, v.reference, userId]); return { event: 'DIVIDEND_DECLARED', details: { ...v, gross, people: lines.length }, tell: lines.map((l) => l.holder_id) };
    }
    if (b.do === 'cancel') {
      if (d.state === 'cancelled') no('This dividend is already cancelled. Refresh the page.', 409); const why = text(b.reason); if (!why) no('Say why');
      if (await one(tx, 'SELECT 1 FROM equity_money WHERE dividend_id = $1 AND undone_at IS NULL', [id])) no('Some of this dividend is already paid. Undo those payments first.', 409);
      await tx(`UPDATE equity_dividends SET state = 'cancelled', close_reason = $2, closed_by = $3, closed_at = NOW() WHERE id = $1`, [id, why, userId]); return { event: 'DIVIDEND_CANCELLED', details: { was: d.state, reason: why }, tell: [] };
    }
    return no('Choose what to do');
  });
  await tell(await Promise.all(r.tell.map(loginOf)), userId, 'A dividend was declared', 'You can see your part under My Shares.', '/app/my-shares'); return { event: r.event, details: { dividend: id, ...r.details } };
}

/* ---- worth and papers ---- */
export async function addValue(b, userId) {
  await ensureEquity(); if (!isId(b.class)) no('Choose the kind of share'); if (!VALUE_KINDS[b.kind]) no('Choose where this price comes from'); const each = amountOf(b.each, 'what one share is worth', { zero: false }) ?? no('Type what one share is worth'); const on = pastDay(b.on, 'the day it was worth this'); const basis = text(b.basis, 500); if (!basis) no('Say how this price was worked out, or which report it comes from');
  return { value: (await one(query, 'INSERT INTO equity_values (class_id, kind, each, valued_on, basis, created_by) SELECT id, $2, $3, $4, $5, $6 FROM equity_classes WHERE id = $1 RETURNING id', [b.class, b.kind, each, on, basis, userId]) ?? no('This kind of share is gone', 404)).id, kind: b.kind, each, on };
}
export async function removeValue(id, userId) { await ensureEquity(); if (!isId(id) || !(await one(query, 'UPDATE equity_values SET removed_by = $2, removed_at = NOW() WHERE id = $1 AND removed_at IS NULL RETURNING id', [id, userId]))) no('This is already gone', 404); return { value: id }; }

const MOST = 3 * 1024 * 1024;
export async function addPaper(b, userId) {
  await ensureEquity(); if (!isId(b.holder)) no('Choose a shareholder'); const name = text(b.name, 150); if (!name) no('Give the paper a name'); const content = Buffer.from(String(b.content ?? '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!content.length) no('Choose a file'); if (content.length > MOST) no('The file is larger than 3 MB. Make it smaller first.'); const type = fileType(content) ?? no('Only PDF, JPG and PNG files can be kept here');
  return { paper: (await one(query, 'INSERT INTO equity_papers (holder_id, name, type, size, content, shared, created_by) SELECT id, $2, $3, $4, $5, $6, $7 FROM equity_holders WHERE id = $1 RETURNING id', [b.holder, name, type, content.length, content, b.shared === true, userId]) ?? no('This shareholder is not in the register', 404)).id, name, holder: b.holder, shared: b.shared === true };
}
/** The file itself. For a shareholder only when it is theirs and was shared with them. */
export async function getPaper(id, { all, userId }) {
  await ensureEquity(); return (isId(id) && await one(query, `SELECT p.name, p.type, p.content FROM equity_papers p LEFT JOIN equity_holders h ON h.id = p.holder_id WHERE p.id = $1 AND p.removed_at IS NULL AND ($2::boolean OR (p.shared AND h.user_id = $3))`, [id, all, userId])) || no('This paper is not there', 404);
}
/** Taken off the list. The file itself stays in the database, with who removed it. */
export async function removePaper(id, userId) { await ensureEquity(); if (!isId(id) || !(await one(query, 'UPDATE equity_papers SET removed_by = $2, removed_at = NOW() WHERE id = $1 AND removed_at IS NULL RETURNING id', [id, userId]))) no('This paper is already gone', 404); return { paper: id }; }

/* ---- what a shareholder sees and may ask ---- */
export const holderOf = async (userId) => { await ensureEquity(); return (await one(query, 'SELECT id, name FROM equity_holders WHERE user_id = $1', [userId])); };
export async function mine(userId) {
  const me = await holderOf(userId); if (!me) return { me: null };
  const [page, settings, classes, done, values] = await Promise.all([holderPage(me.id, { own: true }), getSettings(), rows(query, CLASSES), rows(query, DONE), rows(query, VALUES)]);
  const others = settings.others ? await rows(query, 'SELECT id, name, (user_id IS NOT NULL) AS login FROM equity_holders WHERE id <> $1 ORDER BY name', [me.id]) : []; const held = standing(done, today()); const money = settings.accounts ? await accounting() : null;
  const { details, login, user_id, ...holder } = page.holder;
  // Who in the company typed or approved something is not for shareholders; the decision itself is.
  const plain = ({ created_by, approved_by, done_by, closed_by, ...m }) => m;
  // The other side of a change is named only to those who may see the other shareholders, or who are asked by name.
  const named = (m) => { const p = plain(m); const other = (id, name) => (id && id !== me.id && !settings.others && m.waits_for !== me.id ? 'Another shareholder' : name); return { ...p, from_name: other(m.from_id, m.from_name), to_name: other(m.to_id, m.to_name), asked_by_name: other(m.asked_by, m.asked_by_name), waits_for_name: other(m.waits_for, m.waits_for_name) }; };
  return {
    me: holder, settings: { others: settings.others, requests: settings.requests, accounts: settings.accounts }, moves: page.moves.map(named), money: page.money.filter((x) => !x.undone_at).map(({ account, ...x }) => plain(x)), papers: page.papers.map(plain), dividends: page.dividends.map(({ account, name, ...d }) => plain(d)), totals: page.totals,
    classes: classes.map((c) => ({ id: c.id, name: c.name, par: c.par, votes: c.votes, issued: issuedOf(held, c.id), left: c.authorised - issuedOf(held, c.id) })), values: values.map(plain),
    others: others.map((o) => ({ ...o, parts: classes.map((c) => ({ class_id: c.id, name: c.name, shares: heldBy(held, c.id, o.id) })).filter((p) => p.shares) })), accounting: money && { from: money.from, to: money.to, income: money.income, expense: money.expense, profit: money.profit, left: money.left, cash: money.cash },
  };
}
/** do: new, offer, ask, answer, withdraw. Nothing here changes who owns what; it only starts the steps. */
export async function actAsHolder(b, userId) {
  const me = await holderOf(userId) ?? no('Your login is not linked to a shareholder', 403); const settings = await getSettings();
  if (['new', 'offer', 'ask'].includes(b.do)) {
    if (!settings.requests) no('The company has switched requests off', 403); if (b.do !== 'new' && !settings.others) no('The company has not opened the list of shareholders. Ask the company directly.', 403);
    const other = b.do === 'new' ? null : b.other; const v = readMove({ kind: b.do === 'new' ? 'issue' : 'transfer', class: b.class, from: b.do === 'offer' ? me.id : other, to: b.do === 'offer' ? other : me.id, shares: b.shares, price: b.do === 'new' ? null : b.price, note: b.note });
    if (b.do !== 'new' && v.price === null) no('Type the price of one share, or 0 when they are given away');
    const m = await locked((tx) => addMove(tx, v, userId, { askedBy: me.id, waitsFor: other }));
    const login = await loginOf(other); await tell(login ? [login] : await whoMay('approve'), userId, b.do === 'new' ? 'A shareholder asks for new shares' : 'A shareholder proposes a transfer', `${me.name}: ${count(v.shares)} shares`, login ? '/app/my-shares' : '/app/shareholders');
    return { event: 'SHARES_ASKED', details: { move: m.number, id: m.id, by: me.id, what: b.do, shares: v.shares } };
  }
  const r = await locked(async (tx) => {
    if (b.do === 'answer') {
      const m = await theMove(tx, b.id, 'asked'); if (m.waits_for !== me.id) no('This does not wait for you', 403);
      await tx(b.yes === true ? `UPDATE equity_moves SET state = 'waiting', waits_for = NULL WHERE id = $1` : `UPDATE equity_moves SET state = 'refused', close_reason = 'The other shareholder said no', closed_by = $2, closed_at = NOW() WHERE id = $1`, b.yes === true ? [m.id] : [m.id, userId]); return m;
    }
    if (b.do === 'withdraw') { const m = await theMove(tx, b.id, 'asked', 'waiting'); if (m.asked_by !== me.id) no('You did not ask for this', 403); await tx(`UPDATE equity_moves SET state = 'withdrawn', close_reason = 'Taken back by the shareholder', closed_by = $2, closed_at = NOW() WHERE id = $1`, [m.id, userId]); return m; }
    return no('Choose what to do');
  });
  if (b.do === 'answer') { await tell([await loginOf(r.asked_by)], userId, b.yes === true ? 'Your proposal was accepted' : 'Your proposal was not accepted', b.yes === true ? 'The company decides next.' : `Share change ${r.number}`, '/app/my-shares'); if (b.yes === true) await tell(await whoMay('approve'), userId, 'A share change waits for approval', `Share change ${r.number}`); }
  return { event: b.do === 'answer' ? 'SHARES_ANSWERED' : 'SHARES_WITHDRAWN', details: { move: Number(r.number), id: r.id, by: me.id, ...(b.do === 'answer' && { yes: b.yes === true }) } };
}

