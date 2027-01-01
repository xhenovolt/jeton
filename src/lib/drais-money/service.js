/**
 * DRAIS money in Jeton. DRAIS lists every finished movement (control-center/money-feed); each one is kept here under its own
 * key and becomes ordinary money records (ledger, transfers) once. The accounts, the finance screens and the books all read
 * those, so nothing is counted twice. A correction adds an opposite record; nothing is changed or deleted.
 */
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '@/lib/db.js';
import { draisControl, DraisControlError } from '@/lib/drais-control.js';
import { isDay, today } from '@/lib/books/rules.js';
import { DRAIS_MONEY_SCHEMA } from './schema.js';
import { SPENT, markOf, placeOf, rowsFor } from './rules.js';

/** Something the person can put right; the message is shown to them. */
export class DraisMoneyError extends Error {}
const need = (ok, message) => { if (!ok) throw new DraisMoneyError(message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Rows, or none when this database has no such table or column. Only outside a transaction. */
const optional = async (sql, params) => { try { return (await query(sql, params)).rows; } catch (e) { if (['42P01', '42703'].includes(e?.code)) return []; throw e; } };
const locked = (fn) => withTransaction(async (tx) => { await tx(`SELECT pg_advisory_xact_lock(995)`); return fn(tx); });
const audit = (tx, user, action, details) => tx(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1, $2, 'drais_money', NULL, $3)`, [user, action, JSON.stringify(details)]);
const FRESH_MS = 10 * 60_000;

export const setup = async () => (await optional(
  `SELECT is_on, account_id, system_id, start_date::text, sms_from::text, now, pulled_at, last_error, last_error_at FROM drais_money_setup WHERE id = 1`))[0] ?? null;
const booksStart = async () => (await optional(`SELECT start_date::text FROM gl_settings WHERE id = 1`))[0]?.start_date ?? null;

/* ---- reading DRAIS ---- */

async function read(from, who) {
  const items = []; let after = ''; let sms = null; let now = null;
  for (let page = 0; ; page++) {
    need(page < 200, 'DRAIS keeps sending more pages. Nothing was changed.');
    const r = await draisControl({ path: `money-feed?from=${from}&after=${after}${page ? '' : '&now=1'}`, user: who.user, ip: who.ip });
    if (r.status !== 200 || !Array.isArray(r.data.items)) {
      throw new DraisMoneyError(r.status === 404 ? 'This version of DRAIS cannot list its money yet. Update DRAIS first.'
        : [401, 403].includes(r.status) ? `DRAIS did not let you see its money: ${r.data.error ?? 'check your link on the Connection page'}` : `DRAIS could not list its money (${r.status}).`);
    }
    items.push(...r.data.items);
    if (!page) ({ sms, now } = r.data);
    if (!r.data.next) return { items, sms, now };
    after = encodeURIComponent(r.data.next);
  }
}

/** Keeps what DRAIS said. What DRAIS no longer lists is marked, never removed. */
async function keep(tx, from, { items, sms, now }) {
  const charges = new Map((now?.charges ?? []).flatMap((c) => [[c.uuid, c.charge], [c.reference, c.charge]].filter(([k]) => k)));
  const rows = items.map(({ key, kind, day, ...data }) => ({ key, kind, day, data, charge: kind === 'out' ? data.charge : charges.get(data.uuid) ?? charges.get(key.slice(3)) ?? null }));
  need(rows.every((r) => r.key && isDay(r.day)), 'DRAIS sent a payment without a date. Nothing was changed.');
  await tx(
    `INSERT INTO drais_money (key, kind, day, data, charge) SELECT key, kind, day, data, charge FROM jsonb_to_recordset($1::jsonb) AS x(key text, kind text, day date, data jsonb, charge numeric)
     ON CONFLICT (key) DO UPDATE SET day = EXCLUDED.day, data = EXCLUDED.data, charge = COALESCE(EXCLUDED.charge, drais_money.charge), missing_since = NULL`, [JSON.stringify(rows)]);
  await tx(`UPDATE drais_money SET missing_since = NOW() WHERE missing_since IS NULL AND day >= $1 AND NOT key = ANY($2::text[])`, [from, rows.map((r) => r.key)]);
  // A finished month keeps the price it had; the running month follows DRAIS.
  const month = today().slice(0, 7);
  if (sms?.months?.length) {
    await tx(
      `INSERT INTO drais_money_sms (month, units, cost_each, complete) SELECT month, units, $2::numeric, month < $3 FROM jsonb_to_recordset($1::jsonb) AS x(month text, units int)
       ON CONFLICT (month) DO UPDATE SET units = EXCLUDED.units, complete = EXCLUDED.complete,
         cost_each = CASE WHEN drais_money_sms.complete THEN COALESCE(drais_money_sms.cost_each, EXCLUDED.cost_each) ELSE COALESCE(EXCLUDED.cost_each, drais_money_sms.cost_each) END`, [JSON.stringify(sms.months), sms.costUgx, month]);
  }
}

/* ---- money records ---- */

/** Makes the money records agree with what DRAIS said and what people chose. Returns how many movements changed. */
async function post(tx, user) {
  const s = (await tx(`SELECT account_id, start_date::text FROM drais_money_setup WHERE id = 1`)).rows[0];
  const [items, places, mine] = [
    (await tx(`SELECT key, kind, day::text, data, charge::float, choice, waiting, already, mark FROM drais_money ORDER BY day, key`)).rows,
    new Map((await tx(`SELECT place, choice FROM drais_money_places`)).rows.map((p) => [p.place, p.choice])),
    // The same MarzPay payment, already recorded through Jeton's own MarzPay page.
    (await tx(`SELECT to_regclass('marzpay_transactions') IS NOT NULL AS ok`)).rows[0].ok
      ? new Set((await tx(`SELECT provider_uuid::text AS id FROM marzpay_transactions WHERE ledger_entry_id IS NOT NULL AND provider_uuid IS NOT NULL`)).rows.map((r) => r.id)) : new Set(),
  ];
  const changed = []; const ledger = []; const links = []; const transfers = [];
  const undo = []; const now = Date.now(); let n = 0;
  const add = (key, rows, { undone = false } = {}) => {
    const move = rows.some((r) => r.transfer) ? randomUUID() : null; const ids = {};
    for (const r of rows) {
      const id = randomUUID(); if (r.transfer) ids[r.amount < 0 ? 'out' : 'in'] = { id, r };
      ledger.push({
        id, account_id: r.account, amount: r.amount, currency: r.currency, source_type: r.type, source_id: r.transfer ? move : null, description: r.text.slice(0, 500), category: r.category, entry_date: r.day,
        metadata: { drais: key }, created_by: user, created_at: new Date(now + n++).toISOString(),
      });
      links.push({ ledger_id: id, key, part: r.part, role: r.role, from_date: r.from, to_date: r.to, undone });
    }
    if (move) {
      transfers.push({ id: move, from_account_id: ids.out.r.account, to_account_id: ids.in.r.account, amount: ids.in.r.amount, currency: ids.in.r.currency, description: ids.in.r.text.slice(0, 500), reference: key,
        transfer_date: ids.in.r.day, created_by: user, ledger_debit_id: ids.out.id, ledger_credit_id: ids.in.id });
    }
  };
  for (const i of items) {
    const item = { ...i.data, kind: i.kind }; const place = placeOf(item)?.place;
    const already = i.kind === 'online' && mine.has(i.data.uuid);
    const made = already || i.day < s.start_date ? { rows: [] } : rowsFor(item, { account: s.account_id, charge: i.charge, choice: i.choice ?? places.get(place) ?? null });
    const rows = made.rows.map((r) => ({ ...r, day: i.day })); const mark = markOf(rows); const waiting = made.waiting ?? null;
    if (mark === (i.mark ?? '[]') && waiting === i.waiting && already === i.already) continue;
    changed.push({ key: i.key, mark, waiting, already });
    if (mark === (i.mark ?? '[]')) continue;
    if (i.mark && i.mark !== '[]') undo.push(i.key);
    add(i.key, rows);
  }
  if (undo.length) {
    const old = (await tx(
      `SELECT d.ledger_id, d.key, d.part, d.role, l.account_id AS account, l.amount::float, l.currency, l.source_type, l.category, l.description, l.entry_date::text AS day
         FROM drais_money_rows d JOIN ledger l ON l.id = d.ledger_id WHERE d.key = ANY($1) AND NOT d.undone`, [undo])).rows;
    await tx(`UPDATE drais_money_rows SET undone = TRUE WHERE ledger_id = ANY($1::uuid[])`, [old.map((r) => r.ledger_id)]);
    for (const key of undo) {
      // Money that had moved between our accounts goes back the same way.
      add(key, old.filter((r) => r.key === key).map((r) => ({
        ...r, amount: -r.amount, transfer: r.source_type.startsWith('transfer'), text: `Corrected: ${r.description}`, from: null, to: null,
        type: { transfer_out: 'transfer_in', transfer_in: 'transfer_out' }[r.source_type] ?? r.source_type,
      })), { undone: true });
    }
  }
  if (transfers.length) {
    await tx(`INSERT INTO transfers (id, from_account_id, to_account_id, amount, currency, description, reference, transfer_date, status, created_by)
      SELECT id, from_account_id, to_account_id, amount, currency, description, reference, transfer_date, 'completed', created_by FROM jsonb_to_recordset($1::jsonb)
        AS x(id uuid, from_account_id uuid, to_account_id uuid, amount numeric, currency text, description text, reference text, transfer_date date, created_by uuid)`, [JSON.stringify(transfers)]);
  }
  if (ledger.length) {
    await tx(`INSERT INTO ledger (id, account_id, amount, currency, source_type, source_id, description, category, entry_date, metadata, created_by, created_at)
      SELECT id, account_id, amount, currency, source_type, source_id, description, category, entry_date, metadata, created_by, created_at FROM jsonb_to_recordset($1::jsonb)
        AS x(id uuid, account_id uuid, amount numeric, currency text, source_type text, source_id uuid, description text, category text, entry_date date, metadata jsonb, created_by uuid, created_at timestamptz)`, [JSON.stringify(ledger)]);
    await tx(`INSERT INTO drais_money_rows (ledger_id, key, part, role, from_date, to_date, undone)
      SELECT ledger_id, key, part, role, from_date, to_date, undone FROM jsonb_to_recordset($1::jsonb) AS x(ledger_id uuid, key text, part text, role text, from_date date, to_date date, undone boolean)`, [JSON.stringify(links)]);
  }
  if (transfers.length) {
    await tx(`UPDATE transfers t SET ledger_debit_id = x.ledger_debit_id, ledger_credit_id = x.ledger_credit_id FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, ledger_debit_id uuid, ledger_credit_id uuid) WHERE t.id = x.id`, [JSON.stringify(transfers)]);
  }
  if (changed.length) {
    await tx(`UPDATE drais_money d SET mark = x.mark, waiting = x.waiting, already = x.already FROM jsonb_to_recordset($1::jsonb) AS x(key text, mark text, waiting text, already boolean) WHERE d.key = x.key`, [JSON.stringify(changed)]);
  }
  return changed.length;
}

/* ---- what people do ---- */

/** Asks DRAIS again. A failure is kept and shown until a later try succeeds; the next try asks for everything, so nothing is missed. */
export async function pull(who, { auto = false } = {}) {
  const s = await setup();
  if (!s?.is_on) { need(auto, 'DRAIS money is switched off.'); return { skipped: true }; }
  if (auto && s.pulled_at && Date.now() - new Date(s.pulled_at) < FRESH_MS) return { skipped: true };
  let got;
  try { got = await read(s.start_date, who); } catch (e) {
    if (!(e instanceof DraisMoneyError || e instanceof DraisControlError)) throw e;
    // Somebody who is not linked to DRAIS opening a page is not a fault of the connection.
    if (!auto || ['NO_ANSWER', 'BAD_ANSWER'].includes(e.code)) await query(`UPDATE drais_money_setup SET last_error = $1, last_error_at = NOW() WHERE id = 1`, [e.message]);
    throw e;
  }
  return locked(async (tx) => {
    await keep(tx, s.start_date, got);
    const changed = await post(tx, who.user.id);
    await tx(`UPDATE drais_money_setup SET now = $1, pulled_at = NOW(), last_error = NULL, last_error_at = NULL WHERE id = 1`, [JSON.stringify({ ...got.now, charges: undefined, smsCostUgx: got.sms?.costUgx ?? null })]);
    if (changed) await audit(tx, who.user.id, 'DRAIS_MONEY_RECORDED', { movements: changed });
    return { changed };
  });
}

const plainAccount = async (tx, id, currency = 'UGX') => {
  need(UUID.test(id ?? ''), 'Choose an account.');
  const a = (await tx(`SELECT id, name, currency FROM accounts WHERE id = $1 AND is_active`, [id])).rows[0];
  need(a, 'That account is not in use.'); need(a.currency === currency, `${a.name} is in ${a.currency}, but this money is in ${currency}.`);
  return a;
};

/** Switches DRAIS money on, or changes how it is recorded. DRAIS is asked first, so nothing is saved when it cannot answer. */
export async function saveSetup({ accountId, newAccount, opening, startDate, smsCost, systemId }, who) {
  const before = await setup(); const books = await booksStart();
  const start = startDate || before?.start_date; need(isDay(start), 'Choose the first day.'); need(start <= today(), 'The first day cannot be in the future.');
  need(!books || start >= books, `Accounting starts on ${books}. Money before that day is part of the opening balances.`);
  const held = newAccount ? Number(opening || 0) : 0; need(Number.isFinite(held) && held >= 0, 'Write the money in the account as a number.');
  const name = newAccount ? String(accountId ?? '').trim() : null; need(!newAccount || (name && name.length <= 80), 'Give the account a name of up to 80 letters.');
  need(!systemId || UUID.test(systemId), 'Choose the product.');
  const got = await read(start, who);
  need(!smsCost || got.sms?.costUgx, 'DRAIS does not know yet what one SMS costs the company. Enter it in DRAIS under SMS prices first.');
  return locked(async (tx) => {
    await tx(DRAIS_MONEY_SCHEMA);
    let account;
    if (newAccount) {
      need(!(await tx(`SELECT 1 FROM accounts WHERE LOWER(name) = LOWER($1)`, [name])).rowCount, `There is already an account called ${name}. Choose it from the list.`);
      account = (await tx(`INSERT INTO accounts (name, type, currency, description, is_active) VALUES ($1, 'mobile_money', 'UGX', 'The MarzPay account schools pay into through DRAIS', TRUE) RETURNING id, name`, [name])).rows[0];
      if (held) {
        await tx(`INSERT INTO ledger (account_id, amount, currency, source_type, description, category, entry_date, created_by) VALUES ($1, $2, 'UGX', 'initial_balance', $3, 'initial_balance', $4, $5)`,
          [account.id, held, `Money in ${name} at the start of ${start}`, start, who.user.id]);
      }
    } else account = await plainAccount(tx, accountId);
    // SMS are counted from the first day of a month, because one entry is made per month.
    const smsFrom = smsCost ? before?.sms_from ?? (start.endsWith('-01') ? start : `${today().slice(0, 7)}-01`) : null;
    await tx(
      `INSERT INTO drais_money_setup (id, is_on, account_id, start_date, sms_from, changed_by, system_id) VALUES (1, TRUE, $1, $2, $3, $4, (SELECT id FROM systems WHERE id = $5))
       ON CONFLICT (id) DO UPDATE SET is_on = TRUE, account_id = EXCLUDED.account_id, start_date = EXCLUDED.start_date, sms_from = EXCLUDED.sms_from, system_id = EXCLUDED.system_id, changed_by = EXCLUDED.changed_by, changed_at = NOW()`, [account.id, start, smsFrom, who.user.id, systemId || null]);
    await keep(tx, start, got); const changed = await post(tx, who.user.id);
    await tx(`UPDATE drais_money_setup SET now = $1, pulled_at = NOW(), last_error = NULL, last_error_at = NULL WHERE id = 1`, [JSON.stringify({ ...got.now, charges: undefined, smsCostUgx: got.sms?.costUgx ?? null })]);
    await audit(tx, who.user.id, before ? 'DRAIS_MONEY_CHANGED' : 'DRAIS_MONEY_SWITCHED_ON', { account: account.name, start, smsFrom, movements: changed, before: before && { account: before.account_id, start: before.start_date, smsFrom: before.sms_from } });
    return { changed };
  });
}

/** Stops asking DRAIS. What is already recorded stays. */
export const switchOff = (who) => locked(async (tx) => {
  await tx(`UPDATE drais_money_setup SET is_on = FALSE, changed_by = $1, changed_at = NOW() WHERE id = 1`, [who.user.id]);
  await audit(tx, who.user.id, 'DRAIS_MONEY_SWITCHED_OFF', {});
});

/** Says where one payment or withdrawal went, and when asked, all others like it from now on. */
export async function choose({ key, kind, account, role, ledger, remember }, who) {
  const s = await setup(); need(s?.is_on, 'DRAIS money is switched off.');
  return locked(async (tx) => {
    const row = (await tx(`SELECT key, kind, data, day::text FROM drais_money WHERE key = $1`, [String(key ?? '')])).rows[0]; need(row, 'That payment no longer exists. Refresh the page.');
    const place = placeOf({ ...row.data, kind: row.kind }); need(place, 'Jeton already knows what this was for.');
    let choice;
    if (kind === 'account') {
      const a = await plainAccount(tx, account, row.data.currency ?? 'UGX'); need(row.kind !== 'out' || a.id !== s.account_id, 'The money left that account. Choose where it went.');
      choice = { kind, account: a.id };
    } else if (kind === 'spent') { need(row.kind === 'out' && SPENT.some(([r]) => r === role), 'Choose what it was spent on.'); choice = { kind, role }; }
    else if (kind === 'recorded') { need(row.kind === 'recorded', 'Choose where the money went.'); choice = { kind }; }
    else if (kind === 'matched') {
      need(row.kind === 'out' && !remember, 'This can only be chosen for one withdrawal at a time.');
      need((await candidates(tx, [row])).some((c) => c.id === ledger), 'That money record does not fit this withdrawal any more. Refresh the page.'); choice = { kind, ledger };
    } else need(false, 'Choose where the money went.');
    await tx(`UPDATE drais_money SET choice = $2 WHERE key = $1`, [row.key, JSON.stringify(choice)]);
    if (remember) await tx(`INSERT INTO drais_money_places (place, label, choice) VALUES ($1, $2, $3) ON CONFLICT (place) DO UPDATE SET label = EXCLUDED.label, choice = EXCLUDED.choice`, [place.place, place.label, JSON.stringify(choice)]);
    const changed = await post(tx, who.user.id);
    await audit(tx, who.user.id, 'DRAIS_MONEY_CHOSEN', { key: row.key, choice, remembered: remember ? place.place : null, movements: changed });
    return { changed };
  });
}

/** Stops choosing by itself for a destination. Earlier movements keep what was chosen for them. */
export const forget = ({ place }, who) => locked(async (tx) => {
  const old = (await tx(`SELECT choice FROM drais_money_places WHERE place = $1`, [String(place ?? '')])).rows[0]; need(old, 'That choice no longer exists. Refresh the page.');
  for (const r of (await tx(`SELECT key, kind, data FROM drais_money WHERE choice IS NULL AND kind <> 'online'`)).rows) {
    if (placeOf({ ...r.data, kind: r.kind })?.place === place) await tx(`UPDATE drais_money SET choice = $2 WHERE key = $1`, [r.key, JSON.stringify(old.choice)]);
  }
  await tx(`DELETE FROM drais_money_places WHERE place = $1`, [place]);
  await audit(tx, who.user.id, 'DRAIS_MONEY_FORGOTTEN', { place, choice: old.choice });
});

/** Money typed in by hand that could be the other half of a withdrawal: same amount, close in time, not used yet. */
async function candidates(run, items) {
  const out = items.filter((i) => i.kind === 'out');
  if (!out.length) return [];
  return (await run(
    `SELECT x.key, l.id, l.entry_date::text AS date, l.description, a.name AS account FROM jsonb_to_recordset($1::jsonb) AS x(key text, day date, amount numeric)
       JOIN ledger l ON l.source_type = 'adjustment' AND l.currency = 'UGX' AND l.amount = x.amount AND l.entry_date BETWEEN x.day - 3 AND x.day + 14
       JOIN accounts a ON a.id = l.account_id
      WHERE l.account_id <> (SELECT account_id FROM drais_money_setup WHERE id = 1) AND NOT EXISTS (SELECT 1 FROM drais_money_rows r WHERE r.ledger_id = l.id)
        AND NOT EXISTS (SELECT 1 FROM drais_money d WHERE d.choice->>'ledger' = l.id::text)`, [JSON.stringify(out.map((i) => ({ key: i.key, day: i.day, amount: i.data.amount })))])).rows;
}

/* ---- the screen ---- */

const PER_PAGE = 50;
export async function overview({ page = 1, show = '' }) {
  const [s, books, accounts, systems] = await Promise.all([setup(), booksStart(), query(`SELECT id, name, currency, is_active FROM accounts ORDER BY name`), optional(`SELECT id, name FROM systems WHERE status <> 'archived' ORDER BY name`)]);
  const base = { setup: s, booksStart: books, accounts: accounts.rows.filter((a) => a.is_active), systems, spent: SPENT };
  if (!s) return base;
  const n = Math.max(1, Math.floor(Number(page)) || 1);
  const where = { online: `d.kind = 'online'`, recorded: `d.kind = 'recorded'`, out: `d.kind = 'out'` }[show] ?? 'TRUE';
  const [waiting, missing, sums, list, count, places, sms, held] = await Promise.all([
    query(`SELECT key, kind, day::text, data, charge::float FROM drais_money WHERE waiting IS NOT NULL ORDER BY day, key LIMIT 200`),
    query(`SELECT key, kind, day::text, data, charge::float FROM drais_money WHERE missing_since IS NOT NULL AND day >= $1 ORDER BY day, key LIMIT 200`, [s.start_date]),
    query(
      `SELECT COALESCE(SUM((data->>'amount')::numeric) FILTER (WHERE kind = 'online'), 0)::float AS online, COUNT(*) FILTER (WHERE kind = 'online')::int AS online_n,
          COALESCE(SUM((data->>'amount')::numeric) FILTER (WHERE kind = 'recorded' AND COALESCE(data->>'currency', 'UGX') = 'UGX'), 0)::float AS recorded, COUNT(*) FILTER (WHERE kind = 'recorded')::int AS recorded_n,
          COALESCE(SUM((data->>'amount')::numeric) FILTER (WHERE kind = 'out'), 0)::float AS out, COUNT(*) FILTER (WHERE kind = 'out')::int AS out_n,
          COALESCE(SUM(charge), 0)::float AS fees, COUNT(*) FILTER (WHERE charge IS NULL AND NOT already)::int - COUNT(*) FILTER (WHERE kind = 'recorded' AND charge IS NULL AND NOT already)::int AS no_fee,
          COALESCE(SUM((data->>'amount')::numeric + COALESCE(charge, 0)) FILTER (WHERE waiting = 'out'), 0)::float AS waiting_out, COUNT(*) FILTER (WHERE waiting IS NOT NULL)::int AS waiting_n
         FROM drais_money WHERE day >= $1`, [s.start_date]),
    query(
      `SELECT d.key, d.kind, d.day::text, d.data, d.charge::float, d.waiting, d.already, d.choice, COALESCE((SELECT jsonb_agg(DISTINCT a.name) FROM drais_money_rows r JOIN ledger l ON l.id = r.ledger_id JOIN accounts a ON a.id = l.account_id WHERE r.key = d.key AND NOT r.undone), '[]') AS recorded_in
         FROM drais_money d WHERE ${where} AND d.day >= $1 ORDER BY d.day DESC, d.key LIMIT ${PER_PAGE} OFFSET ${(n - 1) * PER_PAGE}`, [s.start_date]),
    query(`SELECT COUNT(*)::int AS n FROM drais_money d WHERE ${where} AND d.day >= $1`, [s.start_date]),
    query(`SELECT place, label, choice FROM drais_money_places ORDER BY label`),
    query(`SELECT month, units, cost_each::float, complete FROM drais_money_sms WHERE $1::date IS NOT NULL AND month >= to_char($1::date, 'YYYY-MM') ORDER BY month DESC LIMIT 12`, [s.sms_from]),
    query(`SELECT COALESCE(SUM(amount), 0)::float AS n FROM ledger WHERE account_id = $1`, [s.account_id]),
  ]);
  const fits = await candidates(query, waiting.rows); const t = sums.rows[0];
  const should = held.rows[0].n - t.waiting_out; const marz = s.now?.balanceUgx ?? null;
  return {
    ...base, totals: t, sms: sms.rows, places: places.rows, missing: missing.rows,
    waiting: waiting.rows.map((r) => ({ ...r, place: placeOf({ ...r.data, kind: r.kind })?.label, fits: fits.filter((f) => f.key === r.key) })),
    balance: { marz, error: s.now?.balanceError ?? null, jeton: held.rows[0].n, waitingOut: t.waiting_out, should, difference: marz == null ? null : Math.round((marz - should) * 100) / 100, goingOut: s.now?.goingOut ?? 0, goingOutUgx: s.now?.goingOutUgx ?? 0, review: s.now?.review ?? 0 },
    rows: list.rows, total: count.rows[0].n, page: n, pages: Math.max(1, Math.ceil(count.rows[0].n / PER_PAGE)),
  };
}
