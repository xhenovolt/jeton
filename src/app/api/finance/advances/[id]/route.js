import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { query } from '@/lib/db.js';

export async function PATCH(request, { params }) {
  const perm = await requirePermission(request, 'finance.manage');
  if (perm instanceof NextResponse) return perm;

  try {
    const { id } = await params;
    const { status } = await request.json();

    if (!status) {
      return NextResponse.json({ error: 'Status required' }, { status: 400 });
    }

    const validStatuses = ['pending', 'approved', 'rejected', 'disbursed', 'recovered'];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    // Money that goes out or comes back has to be recorded, and only Payroll does that.
    if (status === 'disbursed' || status === 'recovered') {
      return NextResponse.json({ error: 'Pay it out under Payroll, Advances. Then the money is recorded as well.' }, { status: 409 });
    }

    let updateQuery = `UPDATE salary_advances 
                      SET status = $1, updated_at = NOW()`;
    const values = [status];
    let paramIndex = 2;

    if (status === 'approved') { // whoever is signed in, never a name that was sent
      updateQuery += `, approved_by = $${paramIndex}, approved_at = NOW()`;
      values.push(perm.auth.userId);
      paramIndex++;
    }

    if (status === 'disbursed') {
      updateQuery += `, disbursed_at = NOW()`;
    }

    updateQuery += ` WHERE id = $${paramIndex} RETURNING *`;
    values.push(id);

    const result = await query(updateQuery, values);

    if (!result.rows.length) {
      return NextResponse.json({ error: 'Salary advance not found' }, { status: 404 });
    }

    return NextResponse.json(result.rows[0]);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
