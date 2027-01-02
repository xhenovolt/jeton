/**
 * Which client each DRAIS school belongs to. DRAIS owns the school and Jeton owns the client; this is only the link,
 * by DRAIS's own school number. A school has one client, and a client may have many schools.
 */
import { beginAs } from './history/write.js';
import { query, getPool } from '@/lib/db.js';

/** Same text as migrations/996_client_schools.sql (a test compares them). */
export const CLIENT_SCHOOLS_SCHEMA = `
CREATE TABLE IF NOT EXISTS client_schools (
  school_id BIGINT PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  school_name TEXT NOT NULL,
  linked_by UUID,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_client_schools_client ON client_schools (client_id);
`;

const missing = (e) => e?.code === '42P01';
const orNone = async (sql, params) => { try { return (await query(sql, params)).rows; } catch (e) { if (missing(e)) return []; throw e; } };
const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Every client by name, and every link. */
export async function clientsAndLinks() {
  const [clients, links] = await Promise.all([
    query('SELECT id, company_name AS name FROM clients ORDER BY LOWER(company_name), id'),
    orNone('SELECT s.school_id, s.client_id, c.company_name AS client_name FROM client_schools s JOIN clients c ON c.id = s.client_id'),
  ]);
  return { clients: clients.rows, links: links.map((l) => ({ ...l, school_id: Number(l.school_id) })) };
}

/** One client's schools. What they paid is left out (null) for somebody who may not see finance. */
export async function schoolsOfClient(clientId, withMoney) {
  const schools = await orNone('SELECT school_id, school_name, linked_at FROM client_schools WHERE client_id = $1 ORDER BY LOWER(school_name)', [clientId]);
  const paid = withMoney && schools.length ? await orNone(
    `SELECT data->>'schoolId' AS school_id, COUNT(*)::int AS n, SUM((data->>'amount')::numeric) AS total, MAX(day)::text AS last
       FROM drais_money WHERE kind IN ('online', 'recorded') AND missing_since IS NULL AND COALESCE(data->>'currency', 'UGX') = 'UGX' AND data->>'schoolId' = ANY($1) GROUP BY 1`,
    [schools.map((s) => String(s.school_id))]) : [];
  const by = new Map(paid.map((p) => [p.school_id, p]));
  return schools.map((s) => { const p = by.get(String(s.school_id)); return { id: Number(s.school_id), name: s.school_name, linkedAt: s.linked_at, paid: withMoney ? Number(p?.total ?? 0) : null, payments: p?.n ?? 0, lastPaid: p?.last ?? null }; });
}

/** Links a school to a client, or to a new one with the school's name. An existing client of that name is used, never doubled. */
export async function linkSchool({ school, clientId, contact, userId }) {
  const client = await getPool().connect();
  try {
    await beginAs(client);
    await client.query('SELECT pg_advisory_xact_lock(996)'); // one link at a time, so a client is not made twice
    await client.query(CLIENT_SCHOOLS_SCHEMA);
    let row; let made = false;
    if (clientId) row = (await client.query('SELECT id, company_name AS name FROM clients WHERE id = $1', [clientId])).rows[0];
    else {
      const same = (await client.query(`SELECT id, company_name AS name FROM clients WHERE LOWER(REGEXP_REPLACE(TRIM(company_name), '\\s+', ' ', 'g')) = LOWER($1) LIMIT 2`, [plain(school.name)])).rows;
      if (same.length > 1) { await client.query('ROLLBACK'); return { error: `There are several clients called ${school.name}. Choose one from the list.`, status: 409 }; }
      row = same[0];
      if (!row) {
        made = true;
        row = (await client.query(
          `INSERT INTO clients (company_name, contact_name, email, phone, industry, preferred_currency, created_by) VALUES ($1, $2, $3, $4, 'Education', 'UGX', $5) RETURNING id, company_name AS name`,
          [plain(school.name).slice(0, 255), plain(contact?.name).slice(0, 255) || null, plain(contact?.email).slice(0, 255) || null, plain(contact?.phone).slice(0, 50) || null, userId])).rows[0];
      }
    }
    if (!row) { await client.query('ROLLBACK'); return { error: 'That client no longer exists', status: 404 }; }
    const before = (await client.query('SELECT client_id FROM client_schools WHERE school_id = $1', [school.id])).rows[0]?.client_id ?? null;
    await client.query(
      `INSERT INTO client_schools (school_id, client_id, school_name, linked_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (school_id) DO UPDATE SET client_id = EXCLUDED.client_id, school_name = EXCLUDED.school_name, linked_by = EXCLUDED.linked_by, linked_at = NOW()`,
      [school.id, row.id, plain(school.name), userId]);
    await client.query('COMMIT');
    return { client: row, made, before };
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

export async function unlinkSchool(schoolId) {
  return (await orNone('DELETE FROM client_schools WHERE school_id = $1 RETURNING client_id', [schoolId]))[0] ?? null;
}
