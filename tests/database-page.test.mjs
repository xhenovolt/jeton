import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { splitSql } from '../src/lib/sql-split.js';
import { DATABASE_RUNS_SCHEMA, newestFirst } from '../src/lib/database-runs.js';
const dir = new URL('../migrations/', import.meta.url); const read = (f) => readFileSync(new URL(f, dir), 'utf8');
const cut = (s) => { const r = splitSql(s); return r.ok ? r.statements.map((x) => x.sql) : r.error; };
const risk = (s) => splitSql(s).statements[0].risk;

test('the migration is the schema the program makes', () => assert.ok(read('997_database_runs.sql').endsWith(DATABASE_RUNS_SCHEMA.trimStart())));
test('a ; inside text, names, blocks and comments does not cut', () => {
  assert.equal(cut(`SELECT 'a;''b;'; SELECT "x;y" FROM t -- a;b'\n; /* x; /* y; */ ; */ SELECT 1;`).length, 3);
  assert.equal(cut(`DO $$ BEGIN x; y; END $$; CREATE FUNCTION f() RETURNS int AS $b$ SELECT $$;$$; $b$ LANGUAGE sql; SELECT 1`).length, 3);
  assert.equal(cut(`SELECT E'it\\'s; ok'; SELECT 'C:\\'; SELECT 2`).length, 3);
  assert.equal(cut(`SELECT $1; SELECT a$b$c; SELECT 1`).length, 3);
  assert.deepEqual(cut(' ;; -- nothing\n'), []);
});
test('what is not closed is refused', () => { for (const s of ["SELECT 'a", 'SELECT "a', 'DO $$ x', '/* a /* b */', "SELECT E'a\\'"]) assert.match(cut(s), /never closed/); });
test('BEGIN and COMMIT are left out, ROLLBACK and psql commands are refused', () => {
  assert.deepEqual(cut('BEGIN; SELECT 1; COMMIT;'), ['SELECT 1']);
  for (const s of ['ROLLBACK', 'SAVEPOINT a', '\\i file.sql', 'COPY t FROM STDIN']) assert.equal(typeof cut(s), 'string', s);
});
test('what cannot be undone runs alone', () => {
  assert.equal(splitSql('CREATE INDEX CONCURRENTLY i ON t (a);').alone, true); assert.equal(splitSql('VACUUM t').alone, true);
  assert.match(cut('SELECT 1; VACUUM t'), /by itself/); assert.equal(splitSql('CREATE INDEX i ON t (a)').alone, false);
});
test('dangerous statements are pointed out', () => {
  for (const s of ['drop table x', 'TRUNCATE x', 'DELETE FROM x', 'delete from x where a=1', 'UPDATE x SET a=1', 'WITH q AS (DELETE FROM x RETURNING *) SELECT * FROM q', 'EXPLAIN ANALYZE DELETE FROM x', 'ALTER TABLE x DROP COLUMN a', 'ALTER TABLE x DROP a', 'ALTER TABLE x ALTER COLUMN a TYPE int', 'DROP VIEW v CASCADE', 'DO $$ BEGIN END $$', '/* hi */ DROP TABLE x', 'GRANT ALL ON x TO y', 'INSERT INTO x VALUES (1) ON CONFLICT (a) DO UPDATE SET a=1', 'UPDATE "my t" SET a = 1']) assert.ok(risk(s), s);
  for (const s of ['SELECT 1', "SELECT 'DROP TABLE x'", 'CREATE TABLE x (a int REFERENCES y ON DELETE CASCADE ON UPDATE CASCADE)', 'ALTER TABLE x ADD COLUMN a int', 'ALTER TABLE x DROP CONSTRAINT c', 'SELECT * FROM x FOR UPDATE', 'CREATE TRIGGER t BEFORE UPDATE ON x FOR EACH ROW EXECUTE FUNCTION f()', 'INSERT INTO x VALUES (1) ON CONFLICT DO NOTHING', '-- DROP TABLE x\nSELECT 1']) assert.equal(risk(s), null, s);
  assert.match(risk('DELETE FROM x'), /EVERY/); assert.match(risk('UPDATE x SET a=1'), /EVERY/);
});
test('every migration file can be read', () => { for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql'))) { const r = splitSql(read(f)); assert.ok(r.ok, `${f}: ${r.error}`); } });
test('newest files first', () => assert.deepEqual(['create_x.sql', '001_a.sql', '997_b_down.sql', '997_b.sql', '200_c.sql'].sort(newestFirst), ['997_b.sql', '997_b_down.sql', '200_c.sql', '001_a.sql', 'create_x.sql']));
test('only a superadmin gets in, before anything else happens', () => {
  const s = readFileSync(new URL('../src/app/api/admin/database/route.js', import.meta.url), 'utf8');
  for (const part of s.split('export async function ').slice(1)) assert.match(part, /^\w+\(request\) \{\n {2}const auth = await superadmin\(request\);\n {2}if \(auth instanceof NextResponse\) return auth;/);
  assert.match(s, /auth\.is_superadmin \? auth : fail/);
});
