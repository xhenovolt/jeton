/**
 * Sending the salaries of an approved pay run through MarzPay.
 *
 * Everybody chosen is written down first as waiting, then sent one by one. A salary with a payment that may still move
 * can never get a second one: the database refuses it. An unclear answer is followed up, never sent again. Somebody
 * counts as paid only when MarzPay itself says the money arrived.
 */
import { query } from '../db.js';
import { comparePassword } from '../auth.js';
import { bankOwner, findPayout, listBanks, mobileCharge, payout, phoneOwner, send, walletBalance } from '../marzpay-send.js';
import { CHECK_SECONDS, judge, LOST_MINUTES, network, sameName, SLOW_MINUTES, toKey, usualCharge, whereTo } from './send-rules.js';
import { chosen, ensureSends, getSettings, hasSends, isId, locked, numbers, rowsOf, settingsOf, spend, theRun, today } from './service.js';
import { monthName, no } from './rules.js';

const ready = async () => { if (!(await ensureSends())) no('MarzPay is not set up in this database. Run migrations 984 and 985 under Control and Security, Database.', 503); };
const log = (action, userId, details) => query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1, $2, 'payroll_send', $3, $4)`, [userId ?? null, action, details.send ?? null, JSON.stringify(details)]).catch((e) => console.error('[payroll] audit', e.message));

/** MarzPay wallets that can pay salaries, with the Jeton account each belongs to. */
const WALLETS = `SELECT m.id, m.name, m.ledger_account_id AS account_id, a.name AS account, m.is_default FROM marzpay_accounts m LEFT JOIN accounts a ON a.id = m.ledger_account_id AND a.is_active AND a.currency = 'UGX' WHERE m.is_active ORDER BY m.is_default DESC, m.name`;
export async function listWallets() { return (await ensureSends()) ? (await query(WALLETS)).rows : []; }
const theWallet = async (id) => { const w = (await listWallets()).find((x) => x.id === id) ?? no('Choose the MarzPay wallet to send from'); if (!w.account) no(`“${w.name}” has no account in Jeton, so what it pays cannot be recorded. Choose one under Finance, MarzPay.`); return w; };
const allowed = async () => { if (!(await getSettings()).marz) no('Sending through MarzPay is switched off under Payroll, Settings.', 403); };

/** Who would get what, and where. The details under People count now; `was` is what the approved pay run says. */
async function targets(run, runId, ids, banks) {
  const lines = await chosen(run, runId, ids, ['unpaid', 'failed']);
  const rows = await rowsOf(run, 'SELECT l.id, l.name, l.net, l.person AS was, p.value AS now, l.pay_state FROM payroll_lines l LEFT JOIN payroll_people p ON p.staff_id = l.staff_id WHERE l.id = ANY($1::uuid[]) ORDER BY l.name, l.id', [lines.map((l) => l.id)]);
  return rows.map((l) => { const amount = Number(l.net); const to = whereTo(l.now ?? l.was, amount, banks); const was = whereTo(l.was, amount, banks); return { id: l.id, name: l.name, amount, to, changed: !to.problem && l.was?.payNumber && (was.problem || toKey(was) !== toKey(to)) ? [l.was.payName, l.was.payNumber].filter(Boolean).join(' ') : null }; });
}
const some = async (list, n, fn) => { const todo = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (todo.length) await fn(todo.shift()); })); };

/** Everything the person pressing Send has to see first. Moves nothing. askNames also asks for phone numbers, which costs money. */
export async function planSend(runId, { ids, wallet, askNames }) {
  await ready(); await allowed(); const w = await theWallet(wallet); const run = await theRun(query, runId, 'approved');
  const banks = await listBanks(w.id); const list = await targets(query, run.id, ids, banks); const good = list.filter((p) => !p.to.problem);
  const owners = new Map((await rowsOf(query, 'SELECT place, number, name FROM payroll_owners WHERE number = ANY($1)', [good.map((p) => p.to.number)])).map((o) => [`${o.place}|${o.number}`, o.name]));
  const charges = new Map(); let trouble = null; let noNames = null;
  const [money] = await Promise.all([walletBalance(w.id), some(good, 4, async (p) => {
    const { way, place, number } = p.to; const key = `${place}|${number}`; p.charge = usualCharge(way, p.amount); let owner = owners.get(key);
    if (way === 'mobile') {
      const same = `${network(number)}|${p.amount}`; if (!charges.has(same)) charges.set(same, mobileCharge(w.id, p.amount, number));
      const c = await charges.get(same); if (c.charge != null) p.charge = c.charge; else if (c.stop) trouble ??= c.error;
    }
    if (!owner && (way === 'bank' || (askNames && !noNames))) {
      const o = await (way === 'bank' ? bankOwner(w.id, place, number) : phoneOwner(w.id, number));
      if (o.name) { owner = o.name; await query('INSERT INTO payroll_owners (place, number, name) VALUES ($1, $2, $3) ON CONFLICT (place, number) DO UPDATE SET name = EXCLUDED.name, checked_at = NOW()', [place, number, o.name]); } else if (o.wrong) p.to = { problem: o.wrong }; else if (way === 'mobile') noNames ??= o.error; else trouble ??= o.error;
    }
    if (owner) { p.owner = owner; p.otherName = !sameName(owner, p.name); }
  })]);
  const seen = new Map(); for (const p of good) if (!p.to.problem) { const k = toKey(p.to); if (seen.has(k)) p.twin = seen.get(k); else seen.set(k, p.name); }
  return { wallet: { id: w.id, name: w.name, account: w.account }, balance: money.balance, people: list.map((p) => ({ ...p, to: p.to.problem ? null : p.to, key: p.to.problem ? null : toKey(p.to), problem: p.to.problem ?? null })), trouble: trouble ?? money.error ?? null, noNames };
}

/** Five wrong passwords in fifteen minutes and it stops, so a borrowed session cannot guess. */
async function checkPassword(userId, password) {
  const wrong = (await query(`SELECT COUNT(*)::int AS n FROM audit_logs WHERE user_id = $1 AND action = 'PAYROLL_SEND_WRONG_PASSWORD' AND created_at > NOW() - INTERVAL '15 minutes'`, [userId])).rows[0].n;
  if (wrong >= 5) no('Too many wrong passwords. Try again in 15 minutes.', 429);
  const hash = (await query('SELECT password_hash FROM users WHERE id = $1', [userId])).rows[0]?.password_hash;
  if (!password || !hash || !(await comparePassword(String(password), hash))) { await log('PAYROLL_SEND_WRONG_PASSWORD', userId, {}); no('The password is not right', 403); }
}

/** Puts people in the queue. people: [{ id, key, amount }] exactly as the person saw it; anything different is refused. */
export async function startSend(runId, { people, wallet, password }, userId) {
  await ready(); await allowed(); const w = await theWallet(wallet); if (!Array.isArray(people) || !people.length || people.length > 500) no('Choose at least one person');
  await checkPassword(userId, password); const banks = await listBanks(w.id); const saw = new Map(people.map((p) => [p?.id, p]));
  return locked(async (tx) => {
    if (!(await settingsOf(tx)).marz) no('Sending through MarzPay is switched off under Payroll, Settings.', 403);
    const run = await theRun(tx, runId, 'approved'); const list = await targets(tx, run.id, [...saw.keys()], banks);
    for (const p of list) { const s = saw.get(p.id); if (p.to.problem) no(`${p.name}: ${p.to.problem}`); if (s.key !== toKey(p.to) || Number(s.amount) !== p.amount) no(`The details of ${p.name} have just changed. Look at the list again; nobody was paid.`, 409); }
    for (const p of list) await tx(`INSERT INTO payroll_sends (run_id, line_id, name, wallet_id, account_id, way, place, number, owner, amount, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, (SELECT name FROM payroll_owners WHERE place = $7 AND number = $8), $9, $10)`, [run.id, p.id, p.name, w.id, w.account_id, p.to.way, p.to.place, p.to.number, p.amount, userId]);
    await tx(`UPDATE payroll_lines SET pay_state = 'sent', pay_note = '' WHERE id = ANY($1::uuid[])`, [list.map((p) => p.id)]);
    return { people: list.length, total: list.reduce((n, p) => n + p.amount, 0), wallet: w.name, lines: list.map((p) => p.id) };
  });
}

const BUSY = `EXISTS (SELECT 1 FROM payroll_sends b WHERE b.wallet_id = q.wallet_id AND b.way = 'bank' AND b.state IN ('asked', 'sent'))`;
/** Takes the next one out of the queue and sends it. MarzPay does one bank transfer at a time, so those wait for each other. */
async function sendNext(runId, callbackUrl, userId) {
  const s = await locked(async (tx) => {
    if (!(await settingsOf(tx)).marz) no('Sending through MarzPay is switched off under Payroll, Settings.', 403);
    const r = (await rowsOf(tx, `UPDATE payroll_sends SET state = 'asked', asked_at = NOW(), checked_at = NOW(), reason = '' WHERE id = (SELECT q.id FROM payroll_sends q WHERE q.run_id = $1 AND q.state = 'queued' AND NOT (q.way = 'bank' AND ${BUSY}) ORDER BY q.way = 'bank', q.created_at, q.name, q.id LIMIT 1) RETURNING *, (SELECT month FROM payroll_runs WHERE id = $1) AS month`, [runId]))[0];
    // MarzPay's own list in Finance shows it too. Without a name: not everybody who sees Finance may see salaries.
    if (r) await tx(`INSERT INTO marzpay_transactions (account_id, reference, direction, amount, currency, phone_number, description, status, initiated_by) VALUES ($1, $2, 'disbursement', $3, 'UGX', $4, $5, 'pending', $6) ON CONFLICT (reference) DO NOTHING`, [r.wallet_id, r.id, r.amount, r.way === 'mobile' ? r.number : null, `Salary ${monthName(r.month)}`, r.created_by]);
    return r ? numbers(r, ['amount']) : null;
  });
  if (!s) return null;
  // From here the money may be on its way. Whatever happens, this payment is followed up and never made again.
  const a = await send(s.wallet_id, s, { description: `Salary ${monthName(s.month)}`, callbackUrl });
  await log('PAYROLL_SEND', userId, { send: s.id, run: runId, amount: s.amount, way: s.way, outcome: a.outcome, error: a.error });
  if (a.outcome === 'later') { await query(`UPDATE payroll_sends SET state = 'queued', reason = $2 WHERE id = $1 AND state = 'asked'`, [s.id, a.error ?? '']); return { later: true }; }
  if (a.outcome === 'refused') { await close(s.id, 'failed', { reason: a.error }); if (a.stop) await cancelQueued(runId, a.error); return { stopped: a.stop ? a.error : null }; }
  await query(`UPDATE payroll_sends SET state = CASE WHEN state = 'asked' THEN 'sent' ELSE state END, marz_uuid = COALESCE(marz_uuid, $2), charge = COALESCE($3, charge), reason = $4 WHERE id = $1`, [s.id, a.payout?.uuid ?? null, a.payout?.charge ?? null, a.outcome === 'unknown' ? 'MarzPay gave no clear answer. Jeton is finding out whether it was sent.' : '']);
  if (a.payout) { await query('UPDATE marzpay_transactions SET provider_uuid = COALESCE(provider_uuid, $2) WHERE reference = $1', [s.id, a.payout.uuid]); await settle(s, a.payout); }
  return {};
}
const queue = async (runId) => (await rowsOf(query, `SELECT COUNT(*)::int AS left_over, COUNT(*) FILTER (WHERE NOT (q.way = 'bank' AND ${BUSY}))::int AS now FROM payroll_sends q WHERE q.run_id = $1 AND q.state = 'queued'`, [runId]))[0];
/** Sends for a few seconds and says what is left. The page calls it again until nothing is. */
export async function stepSend(runId, { callbackUrl }, userId) {
  await ready(); if (!isId(runId)) no('This pay run is gone', 404);
  const until = Date.now() + 5000; let slow = false; let stopped = null;
  do { const r = await sendNext(runId, callbackUrl, userId); if (!r) break; slow = !!r.later; stopped = r.stopped ?? null; } while (!slow && !stopped && Date.now() < until);
  const q = await queue(runId); return { left: q.left_over, wait: q.left_over > 0 && (slow || !q.now), stopped };
}
/** Takes back everybody who is still waiting. Nobody whose payment was already asked for. */
export const cancelQueued = (runId, reason = '') => locked(async (tx) => {
  const r = await rowsOf(tx, `UPDATE payroll_sends SET state = 'cancelled', reason = $2, ended_at = NOW() WHERE run_id = $1 AND state = 'queued' RETURNING line_id`, [runId, reason || 'Taken back before it was sent']);
  if (r.length) await tx(`UPDATE payroll_lines SET pay_state = 'unpaid', pay_note = $2 WHERE id = ANY($1::uuid[])`, [r.map((x) => x.line_id), reason ? 'Not sent, because the one before was refused' : '']);
  return r.length;
});

/** Ends one payment. Only 'done' moves money in Jeton: the salary, and MarzPay's charge as a cost of its own. */
async function close(id, to, { reason = '', charge = null, by = null } = {}) {
  const r = await locked(async (tx) => {
    const s = (await rowsOf(tx, `SELECT s.*, l.pay_state, r.month, r.state AS run_state FROM payroll_sends s LEFT JOIN payroll_lines l ON l.id = s.line_id LEFT JOIN payroll_runs r ON r.id = s.run_id WHERE s.id = $1 FOR UPDATE OF s`, [id]))[0];
    const late = to === 'done' && s?.state === 'failed';
    if (!s || !(['asked', 'sent', 'review'].includes(s.state) || late)) return null;
    if (to === 'review') { if (s.state === 'review' && s.reason === reason) return null; await tx(`UPDATE payroll_sends SET state = 'review', reason = $2 WHERE id = $1`, [id, reason]); return s; }
    if (to === 'failed') {
      await tx(`UPDATE payroll_sends SET state = 'failed', reason = $2, ended_at = NOW() WHERE id = $1`, [id, reason]); await tx(`UPDATE marzpay_transactions SET status = 'failed', updated_at = NOW() WHERE reference = $1`, [id]);
      await tx(`UPDATE payroll_lines SET pay_state = 'failed', pay_note = $2 WHERE id = $1 AND pay_state = 'sent'`, [s.line_id, reason.slice(0, 200)]); return s;
    }
    // Said to have failed, and now it turns out to have arrived. If the salary went out again meanwhile, a person has to sort it out.
    if (late && !(s.run_state === 'approved' && ['unpaid', 'failed'].includes(s.pay_state))) { const text = 'MarzPay says this one arrived after all, so this person may have been paid twice. It is not in Accounting yet.'; if (s.reason === text) return null; await tx('UPDATE payroll_sends SET reason = $2 WHERE id = $1', [id, text]); return { ...s, twice: true }; }
    const amount = Number(s.amount); const date = today(); const reference = s.marz_uuid ?? id; const took = charge ?? (s.charge == null ? usualCharge(s.way, amount) : Number(s.charge));
    const p = await spend(tx, { kind: 'pay', run: s.run_id, month: s.month, amount, what: `Salary for ${monthName(s.month)}, through MarzPay`, account: s.account_id, date, reference, gone: true }, by ?? s.created_by);
    if (took > 0) {
      const what = `MarzPay charge for a salary of ${monthName(s.month)}`;
      const e = (await rowsOf(tx, `INSERT INTO expenses (account_id, amount, currency, category, description, expense_date, is_recurring, status, tags, notes, created_by) VALUES ($1, $2, 'UGX', 'bank_charges', $3, $4, FALSE, 'recorded', '{}', $5, $6) RETURNING id`, [s.account_id, took, what, date, `Payroll. Reference ${reference}`, by ?? s.created_by]))[0].id;
      const l = (await rowsOf(tx, `INSERT INTO ledger (account_id, amount, currency, source_type, source_id, description, category, entry_date, created_by) VALUES ($1, $2, 'UGX', 'expense', $3, $4, 'bank_charges', $5, $6) RETURNING id`, [s.account_id, -took, e, what, date, by ?? s.created_by]))[0].id;
      await tx('UPDATE expenses SET ledger_entry_id = $1 WHERE id = $2', [l, e]);
    }
    await tx(`UPDATE payroll_lines SET pay_state = 'paid', payment_id = $2, pay_note = '' WHERE id = $1`, [s.line_id, p.id]);
    await tx(`UPDATE payroll_sends SET state = 'done', payment_id = $2, charge = $3, reason = $4, ended_at = NOW() WHERE id = $1`, [id, p.id, took, reason]);
    await tx(`UPDATE marzpay_transactions SET status = 'completed', ledger_entry_id = (SELECT ledger_id FROM payroll_payments WHERE id = $2), reconciled_at = NOW(), updated_at = NOW() WHERE reference = $1`, [id, p.id]);
    return s;
  });
  if (r) await log(`PAYROLL_SEND_${r.twice ? 'MAYBE_TWICE' : to.toUpperCase()}`, by, { send: id, run: r.run_id, amount: Number(r.amount), reason });
  return r;
}
async function settle(s, p) {
  const v = judge(p, Number(s.amount));
  // MarzPay does not always say what it took. Then its price for this wallet is asked for, and last its published one is used.
  if (v.kind === 'done' && p.charge == null && s.charge == null && s.way === 'mobile') p.charge = (await mobileCharge(s.wallet_id, Number(s.amount), s.number)).charge ?? null;
  if (v.kind !== 'wait') await close(s.id, v.kind, { reason: v.reason, charge: p.charge });
  return v.kind;
}

/** Asks MarzPay what became of one payment. An id from outside counts only if MarzPay itself ties it to ours. */
export async function checkSend(id, { uuid: hint = null, force = false } = {}) {
  if (!isId(id) || !(await hasSends(query))) return null;
  const states = force ? ['asked', 'sent', 'review', 'failed'] : ['asked', 'sent'];
  const s = (await rowsOf(query, `UPDATE payroll_sends SET checked_at = NOW() WHERE id = $1 AND state = ANY($2) AND ($3 OR checked_at IS NULL OR checked_at < NOW() - make_interval(secs => $4)) RETURNING *, EXTRACT(EPOCH FROM NOW() - asked_at) / 60 AS age`, [id, states, force, CHECK_SECONDS]))[0];
  if (!s) return (await rowsOf(query, 'SELECT state FROM payroll_sends WHERE id = $1', [id]))[0]?.state ?? null;
  let uuid = s.marz_uuid; let p = null;
  if (!uuid) for (const c of [hint, null]) { const x = c ?? (await findPayout(s.wallet_id, s.way, id)); if (!x) continue; const y = await payout(s.wallet_id, s.way, x); if (y?.refs.includes(id)) { uuid = x; p = y; await query('UPDATE payroll_sends SET marz_uuid = $2 WHERE id = $1 AND marz_uuid IS NULL', [id, uuid]); await query('UPDATE marzpay_transactions SET provider_uuid = COALESCE(provider_uuid, $2) WHERE reference = $1', [id, uuid]); break; } }
  p ??= uuid ? await payout(s.wallet_id, s.way, uuid) : null; const age = Number(s.age); const open = s.state === 'asked' || s.state === 'sent';
  if (p && (await settle(s, p)) !== 'wait') { /* settled */ } else if (open && !uuid && age >= LOST_MINUTES) await close(id, 'review', { reason: 'MarzPay does not seem to know this payment. Look for it in the MarzPay dashboard.' });
  else if (open && age >= SLOW_MINUTES) await close(id, 'review', { reason: 'MarzPay has not finished this payment for a day. Look for it in the MarzPay dashboard.' });
  return (await rowsOf(query, 'SELECT state FROM payroll_sends WHERE id = $1', [id]))[0].state;
}
/** Brings a few open payments of a pay run up to date. The one being sent this very moment is left alone. */
export async function checkRun(runId) {
  await ready(); if (!isId(runId)) no('This pay run is gone', 404);
  const due = await rowsOf(query, `SELECT id FROM payroll_sends WHERE run_id = $1 AND (state = 'sent' OR (state = 'asked' AND asked_at < NOW() - INTERVAL '1 minute')) AND (checked_at IS NULL OR checked_at < NOW() - make_interval(secs => $2)) ORDER BY checked_at NULLS FIRST LIMIT 5`, [runId, CHECK_SECONDS]);
  await Promise.all(due.map((s) => checkSend(s.id)));
}
/** A payment MarzPay cannot explain, decided by somebody who looked at the MarzPay dashboard. */
export async function decideSend(id, arrived, userId) {
  await ready(); await checkSend(id, { force: true });
  const s = isId(id) ? (await rowsOf(query, 'SELECT state FROM payroll_sends WHERE id = $1', [id]))[0] : null; if (!s) no('This payment is gone', 404);
  if (s.state !== 'review') no(`MarzPay has answered by now, so there is nothing left to decide. Refresh the page.`, 409);
  await close(id, arrived ? 'done' : 'failed', { reason: arrived ? 'Somebody checked that it arrived' : 'Somebody checked that it was not sent', by: userId });
}

export async function sendsOf(runId) {
  if (!isId(runId) || !(await hasSends(query))) return [];
  return (await rowsOf(query, `SELECT s.id, s.line_id, s.name, s.way, s.place, s.number, s.owner, s.amount, s.charge, s.state, s.reason, s.created_at, s.ended_at, u.name AS by, w.name AS wallet FROM payroll_sends s LEFT JOIN users u ON u.id = s.created_by JOIN marzpay_accounts w ON w.id = s.wallet_id WHERE s.run_id = $1 ORDER BY s.created_at DESC, s.name`, [runId])).map((s) => numbers(s, ['amount', 'charge']));
}
/** MarzPay's names for the banks, for the form under People. Empty when they cannot be had. */
export async function bankNames() { const w = (await listWallets())[0]; return w ? (await listBanks(w.id).catch(() => [])).map((b) => b.name) : []; }

