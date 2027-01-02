/** The Approvals page must reach real routes, and must know every record that can wait for a decision. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, existsSync } from 'node:fs';
const src = readFileSync('src/lib/waiting/service.js', 'utf8'); const read = (f) => readFileSync(f, 'utf8');
test('every answer goes to a route that exists and takes that method', () => {
  const asks = [...src.matchAll(/path: (?:'([^']+)'|`([^`]+)`), method: '(\w+)'/g)]; assert.ok(asks.length >= 8);
  for (const [, a, b, method] of asks) {
    const parts = (a ?? b).replace(/^\//, '').split('/'); let dir = 'src/app';
    for (const p of parts) { dir += `/${p.startsWith('${') ? ['[id]', '[userId]'].find((n) => existsSync(`${dir}/${n}`)) : p}`; }
    assert.match(read(`${dir}/route.js`), new RegExp(`export (async function|const) ${method}\\b`), `${method} ${dir}`);
  }
});
test('every kind of request that waits is on the page', () => { for (const t of ['equity_moves', 'equity_dividends', 'listApprovals', 'salary_advances', 'employee_loans', 'payroll_runs', 'generated_documents', 'document_approvals', "FROM users u WHERE status = 'pending'", 'approval_requests']) assert.ok(src.includes(t), t); });
test('a part that fails is named on the page, not left out in silence', () => { assert.match(src, /problems\.push\(name\)/); assert.match(read('src/app/app/approvals/page.js'), /d\.problems\.length > 0/); });
