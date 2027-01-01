/**
 * PURE: splits a PostgreSQL script into single statements and says which ones can lose data.
 * Knows text, E'text', "names", $$ blocks $$ and comments, so a ";" inside one never cuts a statement in half.
 * The Database page (preview) and the server (the run) both use it, so both see the same thing.
 */
const WORD = /[\w$\u0080-\uffff]/;

/** Why this statement can lose data, or null. `s` is the statement in capitals, without comments or quoted text. */
function riskOf(s) {
  if (/^DROP (DATABASE|SCHEMA)\b/.test(s)) return 'Deletes a whole database or schema';
  if (/^DROP (FOREIGN )?TABLE\b/.test(s)) return 'Deletes a table and all its data';
  if (/^DROP OWNED\b/.test(s)) return 'Deletes everything an account owns';
  if (/^DROP (INDEX|TRIGGER|RULE|POLICY)\b/.test(s)) return null;
  if (/^DROP\b/.test(s)) return /\bCASCADE\b/.test(s) ? 'Deletes this and everything that uses it' : null;
  if (/^TRUNCATE\b/.test(s)) return 'Empties a table';
  if (/^ALTER (FOREIGN )?TABLE\b/.test(s) && /\bDROP (?!CONSTRAINT\b|DEFAULT\b|NOT NULL\b|EXPRESSION\b|IDENTITY\b)/.test(s)) return 'Deletes a column and its data';
  if (/^ALTER (FOREIGN )?TABLE\b/.test(s) && /\bALTER (COLUMN )?\S+ (SET DATA )?TYPE\b/.test(s)) return 'Changes the type of a column';
  if (/\bDELETE FROM\b/.test(s)) return /\bWHERE\b/.test(s) ? 'Deletes rows' : 'Deletes EVERY row in the table';
  if (/^(WITH\b.*|EXPLAIN\b.*)?\bUPDATE (ONLY )?\S+ .*\bSET\b/.test(s) && !/^INSERT\b/.test(s)) return /\bWHERE\b/.test(s) ? 'Changes existing rows' : 'Changes EVERY row in the table';
  if (/\bON CONFLICT\b.*\bDO UPDATE\b/.test(s) || /^MERGE\b/.test(s)) return 'Can overwrite existing rows';
  if (/^(DO|CALL)\b/.test(s)) return 'Runs a program block. Read what it does';
  if (/^(GRANT|REVOKE|REASSIGN|(CREATE|ALTER) (ROLE|USER|GROUP|SYSTEM|DATABASE))\b/.test(s)) return 'Changes database accounts or settings';
  return null;
}

/** 'begin' is left out, because the page runs everything as one piece anyway. 'alone' cannot run inside one piece. */
function kindOf(s) {
  if (/^(BEGIN|START TRANSACTION|COMMIT|END)\b/.test(s)) return 'begin';
  if (/^(VACUUM|(CREATE|DROP) DATABASE|ALTER SYSTEM|(CREATE|DROP) TABLESPACE)\b/.test(s) || /^(CREATE (UNIQUE )?INDEX|DROP INDEX|REINDEX)\b.*\bCONCURRENTLY\b/.test(s)) return 'alone';
  return 'normal';
}

const REFUSED = [
  [/^(ROLLBACK|ABORT|SAVEPOINT|RELEASE|PREPARE TRANSACTION)\b/, 'ROLLBACK and SAVEPOINT cannot be used here. If a statement fails, everything is undone by itself.'],
  [/^COPY\b.*\b(STDIN|STDOUT)\b/, 'COPY with pasted rows belongs to the psql program and does not work here. Use INSERT.'],
  [/^CREATE\b.*\b(FUNCTION|PROCEDURE)\b.*\bBEGIN ATOMIC\b/, 'Write the body of the function between $$ and $$ instead of BEGIN ATOMIC.'],
];

/** { ok: true, statements: [{ sql, risk }], alone } or { ok: false, error } */
export function splitSql(script) {
  const n = script.length; const out = [];
  let start = 0; let i = 0; let plain = '';
  const open = (what, at) => ({ ok: false, error: `${what} is opened but never closed, near: ${script.slice(at, at + 40)}` });
  const push = (end) => { const s = plain.replace(/\s+/g, ' ').trim().toUpperCase(); if (s) out.push({ sql: script.slice(start, end).trim(), s }); plain = ''; };
  while (i < n) {
    const c = script[i]; const next = script[i + 1]; const from = i;
    if (c === "'" || c === '"') {
      const escapes = c === "'" && /e/i.test(script[i - 1] ?? '') && !WORD.test(script[i - 2] ?? ' ');
      for (i++; i < n; i++) {
        if (escapes && script[i] === '\\') i++;
        else if (script[i] === c) { if (script[i + 1] === c) i++; else break; }
      }
      if (i >= n) return open(c === "'" ? "A ' text" : 'A " name', from);
      i++; plain += c === "'" ? " '' " : ' X ';
    } else if (c === '$' && !WORD.test(script[i - 1] ?? ' ')) {
      const tag = /^\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/.exec(script.slice(i, i + 130))?.[0];
      if (!tag) { plain += c; i++; continue; }
      const end = script.indexOf(tag, i + tag.length);
      if (end < 0) return open(`A ${tag} block`, from);
      i = end + tag.length; plain += " '' ";
    } else if (c === '-' && next === '-') {
      const end = script.indexOf('\n', i); i = end < 0 ? n : end + 1; plain += ' ';
    } else if (c === '/' && next === '*') { // comments can hold comments in PostgreSQL
      let depth = 0;
      do {
        if (script.startsWith('/*', i)) { depth++; i += 2; } else if (script.startsWith('*/', i)) { depth--; i += 2; } else i++;
      } while (depth && i < n);
      if (depth) return open('A /* comment', from);
      plain += ' ';
    } else if (c === ';') { push(i); start = ++i; } else if (c === '\\' && !plain.trim()) {
      return { ok: false, error: `Lines that start with \\ belong to the psql program and do not work here: ${script.slice(i, i + 40).split('\n')[0]}` };
    } else { plain += c; i++; }
  }
  push(n);
  for (const { s } of out) for (const [re, error] of REFUSED) if (re.test(s)) return { ok: false, error };
  const left = out.filter((o) => kindOf(o.s) !== 'begin'); const alone = left.some((o) => kindOf(o.s) === 'alone');
  if (alone && left.length > 1) return { ok: false, error: `This statement has to be run by itself, without the others: ${left.find((o) => kindOf(o.s) === 'alone').sql.slice(0, 120)}` };
  return { ok: true, alone, statements: left.map((o) => ({ sql: o.sql, risk: riskOf(o.s) })) };
}
