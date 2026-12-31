import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { query } from '@/lib/db.js';
import { encryptSecret, isEncryptionKeyValid } from '@/lib/encryption.js';
import { readOldCredential } from '@/lib/old-credentials.js';

/**
 * Values saved before 1.1.4 may be locked with a key that was written in this
 * public code. Lock them again with ENCRYPTION_KEY. New values have no colon.
 */
async function relockOldCredentials(stackId) {
  if (!isEncryptionKeyValid()) return;
  const old = await query(
    `SELECT id, value_encrypted FROM tech_stack_credentials
      WHERE tech_stack_id = $1 AND value_encrypted LIKE '%:%'`,
    [stackId]
  );
  for (const row of old.rows) {
    const plain = readOldCredential(row.value_encrypted);
    if (plain === null) continue; // locked with a key we no longer have: leave it alone
    await query(
      'UPDATE tech_stack_credentials SET value_encrypted = $1 WHERE id = $2 AND value_encrypted = $3',
      [encryptSecret(plain), row.id, row.value_encrypted]
    );
  }
}

export async function GET(request, { params }) {
  const perm = await requirePermission(request, 'systems.manage');
  if (perm instanceof NextResponse) return perm;

  try {
    const { id } = await params;

    const result = await query(
      `SELECT id, key_name, description, created_at 
       FROM tech_stack_credentials 
       WHERE tech_stack_id = $1
       ORDER BY created_at`,
      [id]
    );

    await relockOldCredentials(id).catch((e) => console.error('[credentials] relock failed:', e.message));

    // Return only metadata, never the encrypted value
    return NextResponse.json({ credentials: result.rows });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}

export async function POST(request, { params }) {
  const perm = await requirePermission(request, 'systems.manage');
  if (perm instanceof NextResponse) return perm;

  try {
    const { id } = await params;
    const { key_name, value, description } = await request.json();

    if (!key_name || !value) {
      return NextResponse.json({ error: 'Key name and value required' }, { status: 400 });
    }

    if (!isEncryptionKeyValid()) {
      return NextResponse.json(
        { error: 'Credentials cannot be saved until ENCRYPTION_KEY is set in the hosting settings.' },
        { status: 503 }
      );
    }
    const encryptedValue = encryptSecret(value);

    const result = await query(
      `INSERT INTO tech_stack_credentials (tech_stack_id, key_name, value_encrypted, description)
       VALUES ($1, $2, $3, $4)
       RETURNING id, key_name, description, created_at`,
      [id, key_name, encryptedValue, description]
    );

    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
