import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db.js';
import { verifyAuth } from '@/lib/auth-utils.js';
import { requirePermission } from '@/lib/permissions.js';
import { withApproval } from '@/lib/approvals/guard.js';

export async function GET(request, { params }) {
  try {
    const perm = await requirePermission(request, 'finance.view');
    if (perm instanceof NextResponse) return perm;
    const { auth } = perm;
    const { id } = await params;
    const result = await query(
      `SELECT p.*, d.title as deal_title, a.name as account_name, COALESCE(c.company_name, d.client_name) as client_name
       FROM payments p JOIN deals d ON p.deal_id = d.id JOIN accounts a ON p.account_id = a.id LEFT JOIN clients c ON d.client_id = c.id
       WHERE p.id = $1`, [id]);
    if (!result.rows[0]) return NextResponse.json({ success: false, error: 'Payment not found' }, { status: 404 });
    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to fetch payment' }, { status: 500 });
  }
}

async function change(request, { params }) {
  try {
    const perm = await requirePermission(request, 'finance.create');
    if (perm instanceof NextResponse) return perm;
    const { auth } = perm;
    const { id } = await params;
    const body = await request.json();
    const fields = ['status','method','reference','payment_date','notes'];
    const updates = [];
    const values = [];
    fields.forEach(f => { if (body[f] !== undefined) { values.push(body[f]); updates.push(`${f} = $${values.length}`); } });
    if (updates.length === 0) return NextResponse.json({ success: false, error: 'No fields to update' }, { status: 400 });
    if (body.status === 'completed') updates.push(`received_at = NOW()`);
    values.push(id);
    // The money follows the status: completed puts it in the account, anything else takes it out again.
    const result = await withTransaction(async (tx) => {
      const before = (await tx(`SELECT status FROM payments WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      const saved = await tx(`UPDATE payments SET ${updates.join(', ')} WHERE id = $${values.length} RETURNING *, payment_date::text AS day`, values);
      const p = saved.rows[0];
      if (!p) return saved;
      const line = (amount, type, text, day) => tx(
        `INSERT INTO ledger (account_id, amount, currency, original_currency, exchange_rate, source_type, source_id, description, category, entry_date, created_by)
         SELECT $1, $2, 'UGX', $3, $4, $5, $6, $7 || COALESCE(d.title, 'a deal'), 'revenue', $8, $9 FROM (SELECT 1) one LEFT JOIN deals d ON d.id = $10 RETURNING id`,
        [p.account_id, amount, p.original_currency || p.currency, p.exchange_rate || 1, type, p.id, text, day, auth.userId, p.deal_id]);
      const ugx = Number(p.amount_ugx ?? p.amount);
      if (p.status === 'completed' && !p.ledger_entry_id) {
        const entry = (await line(ugx, 'payment', 'Payment for ', p.day)).rows[0].id;
        await tx(`UPDATE payments SET ledger_entry_id = $1 WHERE id = $2`, [entry, id]);
        p.ledger_entry_id = entry;
      } else if (before.status === 'completed' && p.status !== 'completed' && p.ledger_entry_id) {
        await line(-ugx, 'refund', `Payment no longer completed (${p.status}): `, new Date().toISOString().split('T')[0]);
        await tx(`UPDATE payments SET ledger_entry_id = NULL WHERE id = $1`, [id]);
        p.ledger_entry_id = null;
      }
      return saved;
    });
    if (!result.rows[0]) return NextResponse.json({ success: false, error: 'Payment not found' }, { status: 404 });
    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to update payment' }, { status: 500 });
  }
}

/** Taking a finished payment back takes its money out of the account again. */
export const PUT = withApproval(change, {
  rights: ['finance.create'], kinds: ['refund'], only: (b) => b.status !== undefined && b.status !== 'completed',
  describe: async (b, { params }) => {
    const p = (await query(`SELECT p.account_id, COALESCE(p.amount_ugx, p.amount)::float AS amount, d.title, p.payment_date::text AS day FROM payments p LEFT JOIN deals d ON d.id = p.deal_id WHERE p.id::text = $1 AND p.status = 'completed' AND p.ledger_entry_id IS NOT NULL`, [params.id])).rows[0];
    return p && { kind: 'refund', what: `Payment for ${p.title ?? 'a deal'} taken back`, amount: p.amount, accounts: [p.account_id], details: [['Paid on', p.day], ['New status', b.status]], link: '/app/payments' };
  },
});
