import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db.js';
import { requirePermission, buildDataScopeFilter, requireAnyPermission } from '@/lib/permissions.js';
import { dispatch } from '@/lib/system-events.js';
import { withApproval } from '@/lib/approvals/guard.js';

// GET /api/expenses (data-scope enforced)
export async function GET(request) {
  try {
    const perm = await requirePermission(request, 'expenses', 'view');
    if (perm instanceof NextResponse) return perm;
    const { auth, dataScope, departmentId } = perm;

    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const from_date = searchParams.get('from_date');
    const to_date = searchParams.get('to_date');
    const sort = searchParams.get('sort') || 'newest';

    const params = [];
    let sql = `SELECT e.*, a.name as account_name FROM expenses e JOIN accounts a ON e.account_id = a.id WHERE 1=1`;

    if (category) { params.push(category); sql += ` AND e.category = $${params.length}`; }
    if (from_date) { params.push(from_date); sql += ` AND e.expense_date >= $${params.length}`; }
    if (to_date) { params.push(to_date); sql += ` AND e.expense_date <= $${params.length}`; }

    // ── Data scope enforcement ───────────────────────────────────────────────
    const scopeFilter = buildDataScopeFilter({
      dataScope: dataScope ?? 'GLOBAL',
      userId: auth.userId,
      departmentId,
      tableAlias: 'e',
      paramOffset: params.length,
    });
    sql += scopeFilter.clause;
    params.push(...scopeFilter.params);

    // Ordering is sorted server-side and always fully deterministic.
    //
    // This was `ORDER BY e.expense_date DESC` alone. Several expenses commonly
    // share one date, and with no tiebreaker Postgres is free to return those
    // rows in any order — and to return them in a DIFFERENT order next time.
    // That is why a just-recorded expense would sometimes appear behind older
    // ones from the same day and then move on refresh.
    //
    // Every option below ends with created_at DESC, id DESC, so rows can never
    // tie and the list is stable across requests.
    const ORDER_BY = {
      newest:         'e.expense_date DESC, e.created_at DESC, e.id DESC',
      oldest:         'e.expense_date ASC,  e.created_at ASC,  e.id ASC',
      highest_amount: 'e.amount DESC, e.created_at DESC, e.id DESC',
      lowest_amount:  'e.amount ASC,  e.created_at DESC, e.id DESC',
      category:       'e.category ASC NULLS LAST, e.expense_date DESC, e.created_at DESC, e.id DESC',
      account:        'a.name ASC NULLS LAST, e.expense_date DESC, e.created_at DESC, e.id DESC',
      vendor:         'e.vendor ASC NULLS LAST, e.expense_date DESC, e.created_at DESC, e.id DESC',
    };
    // Whitelisted lookup, never interpolated from the query string.
    sql += ` ORDER BY ${ORDER_BY[sort] || ORDER_BY.newest}`;

    const result = await query(sql, params);
    return NextResponse.json({
      success: true,
      data: result.rows,
      sort: ORDER_BY[sort] ? sort : 'newest',
      sort_options: Object.keys(ORDER_BY),
    });
  } catch (error) {
    console.error('[Expenses] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

// POST /api/expenses - Create expense WITH automatic ledger entry
async function record(request) {
  try {
    const perm = await requireAnyPermission(request, ['expenses.create', 'finance.create']);
    if (perm instanceof NextResponse) return perm;
    const { auth } = perm;

    const body = await request.json();
    const { account_id, amount, currency, category, subcategory, vendor, description, expense_date, receipt_url, is_recurring, recurrence_interval, budget_id, tags, notes } = body;
    
    if (!account_id || !amount || !category || !description) {
      return NextResponse.json({ success: false, error: 'account_id, amount, category, and description are required' }, { status: 400 });
    }

    // Saved together or not at all, so an expense can never be missing from the accounts.
    const expense = await withTransaction(async (tx) => {
    const expResult = await tx(
      `INSERT INTO expenses (account_id, amount, currency, category, subcategory, vendor, description, expense_date, receipt_url, is_recurring, recurrence_interval, status, budget_id, tags, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'recorded',$12,$13,$14,$15) RETURNING *`,
      [account_id, amount, currency||'UGX', category, subcategory||null, vendor||null, description,
       expense_date||new Date().toISOString().split('T')[0], receipt_url||null,
       is_recurring||false, recurrence_interval||null, budget_id||null, tags||'{}', notes||null, auth.userId]
    );

    const expense = expResult.rows[0];

    // Create ledger entry (DEBIT from account - negative amount)
    const ledgerResult = await tx(
      `INSERT INTO ledger (account_id, amount, currency, source_type, source_id, description, category, entry_date, created_by)
       VALUES ($1,$2,$3,'expense',$4,$5,$6,$7,$8) RETURNING id`,
      [account_id, -Math.abs(amount), currency||'UGX', expense.id,
       `${category}: ${description}${vendor ? ' (' + vendor + ')' : ''}`,
       category, expense_date||new Date().toISOString().split('T')[0], auth.userId]
    );

    await tx(`UPDATE expenses SET ledger_entry_id = $1 WHERE id = $2`, [ledgerResult.rows[0].id, expense.id]);
    expense.ledger_entry_id = ledgerResult.rows[0].id;
    return expense;
    });

    await query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)`,
      [auth.userId, 'CREATE', 'expense', expense.id, JSON.stringify({ category, amount, vendor })]);

    dispatch('expense_recorded', { entityType: 'expense', entityId: expense.id, description: `Expense recorded: ${currency || 'UGX'} ${Number(amount).toLocaleString()} — ${description}`, metadata: { amount, currency: currency || 'UGX', category, description, vendor }, actorId: auth.userId }).catch(() => {});

    return NextResponse.json({ success: true, data: expense }, { status: 201 });
  } catch (error) {
    console.error('[Expenses] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create expense' }, { status: 500 });
  }
}

/** Above the approval limit a second person decides first. */
export const POST = withApproval(record, {
  rights: ['expenses.create', 'finance.create'], kinds: ['spend'],
  describe: (b) => b.account_id && b.amount && b.category && b.description && { kind: 'spend', what: `Cost: ${b.description}`, amount: b.amount, currency: b.currency, accounts: [b.account_id], details: [['Kind', b.category], ['Paid to', b.vendor], ['Date', b.expense_date], ['Notes', b.notes]] },
});
