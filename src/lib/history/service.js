/** Reading the change history. Writing is done by the database itself, see schema.js. */
import { getPool, query } from '../db.js';
import { KEPT } from './schema.js';
import { CONTRACTS, PAY, PAY_FIELDS, POINTS, SHARES, TABLES, nameOf } from './labels.js';
import { startHistory } from './write.js';

const rows = async (sql, p) => (await query(sql, p)).rows;
const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v ?? '');
const ready = async () => { const c = await getPool().connect(); try { await startHistory(c); } finally { c.release(); } };

/** Names of everything these rows point to, one question for each table. */
async function namesFor(wanted) {
  const names = {};
  const there = new Set((await rows(`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = current_schema() AND column_name = 'id' AND data_type = 'uuid' AND table_name = ANY($1::text[])`, [Object.keys(wanted)])).map((r) => r.t));
  await Promise.all(Object.entries(wanted).map(async ([t, ids]) => {
    if (!there.has(t) || !Object.hasOwn(TABLES, t)) return;
    // The table name comes from our own list above, never from the request.
    for (const r of await rows(`SELECT x.id, to_jsonb(x) AS j FROM ${t} x WHERE x.id = ANY($1::uuid[])`, [[...ids]])) names[`${t} ${r.id}`] = nameOf(t, r.j);
  }));
  return names;
}

/** sees: { pay, shares, contracts }. Newest first; `before` is the last id of the page before. */
export async function changes({ tbl, who, row, before }, sees) {
  await ready(); const hidden = [...(sees.pay ? [] : PAY), ...(sees.shares ? [] : SHARES), ...(sees.contracts ? [] : CONTRACTS)];
  const p = [hidden]; const where = ['NOT (h.tbl = ANY($1::text[]))']; const add = (v, sql) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
  if (tbl && Object.hasOwn(TABLES, tbl)) add(tbl, 'h.tbl = ?');
  if (isId(who)) add(who, 'h.who = ?'); else if (who === 'none') where.push('h.who IS NULL');
  if (row) add(String(row).slice(0, 200), 'h.row_id = ?');
  if (/^\d{1,18}$/.test(before ?? '')) add(before, 'h.id < ?');
  const list = await rows(`SELECT h.id::text, h.at, h.who, h.via, h.ip, h.tbl, h.row_id, h.what, h.before, h.after FROM change_history h WHERE ${where.join(' AND ')} ORDER BY h.id DESC LIMIT 51`, p);
  const more = list.length > 50; const page = list.slice(0, 50); const wanted = {}; const want = (t, id) => { if (t && isId(id)) (wanted[t] ??= new Set()).add(id); };
  for (const r of page) { want('users', r.who); want(r.tbl, r.row_id); for (const side of [r.before, r.after]) for (const [k, v] of Object.entries(side ?? {})) want(POINTS[k], v); }
  const names = await namesFor(wanted);
  const show = (k, v) => (v != null && POINTS[k] && names[`${POINTS[k]} ${v}`]) || v;
  return { more, list: page.map((r) => {
    const keys = [...new Set([...Object.keys(r.before ?? {}), ...Object.keys(r.after ?? {})])].filter((k) => k !== 'id' && k !== 'created_at' && k !== 'updated_at');
    const noPay = r.tbl === 'staff' && !sees.pay;
    return { id: r.id, at: r.at, by: r.who ? names[`users ${r.who}`] ?? 'A deleted login' : null, via: r.via, ip: r.ip, tbl: r.tbl, label: TABLES[r.tbl] ?? r.tbl, row: r.row_id, what: r.what,
      name: nameOf(r.tbl, { ...r.before, ...r.after }) ?? names[`${r.tbl} ${r.row_id}`] ?? null,
      fields: keys.map((k) => (noPay && PAY_FIELDS.includes(k) ? { k, hidden: true } : { k, before: show(k, r.before?.[k]), after: show(k, r.after?.[k]) })) };
  }) };
}

/** What can be chosen above the list. */
export async function choices(sees) {
  const hidden = [...(sees.pay ? [] : PAY), ...(sees.shares ? [] : SHARES), ...(sees.contracts ? [] : CONTRACTS)];
  const people = await rows(`SELECT u.id, to_jsonb(u) AS j FROM users u WHERE u.id IN (SELECT DISTINCT who FROM change_history WHERE who IS NOT NULL)`);
  return { tables: Object.entries(TABLES).filter(([t]) => !hidden.includes(t)).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    people: people.map((u) => ({ value: u.id, label: nameOf('users', u.j) ?? 'A login' })).sort((a, b) => a.label.localeCompare(b.label)) };
}

/** Is everything really being watched, and can audit records be changed? For the control check. */
export async function watching() {
  await ready();
  const t = (await rows(`SELECT COUNT(*) FILTER (WHERE tgname = 'jeton_history')::int AS watched, COUNT(*) FILTER (WHERE tgname = 'jeton_keep')::int AS kept, COUNT(*) FILTER (WHERE tgenabled = 'D')::int AS off FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('jeton_history', 'jeton_keep', 'jeton_keep_all')`))[0];
  const open = (await rows(`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = current_schema() AND c.relkind IN ('r', 'p') AND c.relname = ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'jeton_keep')`, [KEPT])).map((r) => r.name);
  return { ...t, open };
}
