import { NextResponse } from 'next/server';
import { query } from '@/lib/db.js';
import { requirePermission, requireAnyPermission } from '@/lib/permissions.js';
import { RIGHTS } from '@/lib/change-rights.js';

// GET /api/products
export async function GET(request) {
  try {
    const perm = await requirePermission(request, 'products', 'view');
    if (perm instanceof NextResponse) return perm;
    const { auth } = perm;

    const result = await query(`SELECT * FROM products ORDER BY created_at DESC`);
    return NextResponse.json({ success: true, data: result.rows });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to fetch products' }, { status: 500 });
  }
}

// POST /api/products
export async function POST(request) {
  try {
    const perm = await requireAnyPermission(request, RIGHTS.products.add);
    if (perm instanceof NextResponse) return perm;

    const body = await request.json();
    const { name, description, price, currency, category, status } = body;

    if (!name) return NextResponse.json({ success: false, error: 'name is required' }, { status: 400 });

    const result = await query(
      `INSERT INTO products (name, description, price, currency, category, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [name, description || null, price || null, currency || 'UGX', category || null, status || 'active']
    );
    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to create product' }, { status: 500 });
  }
}

// DELETE /api/products?id=xxx
export async function DELETE(request) {
  try {
    const perm = await requireAnyPermission(request, RIGHTS.products.remove);
    if (perm instanceof NextResponse) return perm;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, error: 'id required' }, { status: 400 });

    await query(`DELETE FROM products WHERE id=$1`, [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to delete product' }, { status: 500 });
  }
}
