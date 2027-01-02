/**
 * POST /api/integrations/[id]/rotate-keys
 * 
 * Rotates API key and/or secret for a connection
 * Requires password verification token
 * Supports: auto-generate new keys OR manual input
 */

import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { query } from '@/lib/db.js';
import { encryptSecret, decryptSecret } from '@/lib/encryption.js';
import crypto from 'crypto';

export async function POST(request, { params }) {
  const perm = await requirePermission(request, 'integrations.edit');
  if (perm instanceof NextResponse) return perm;

  try {
    const { auth } = perm;
    const { id } = await params;
    const body = await request.json();

    const {
      token, // secret view token for auth
      mode, // 'auto' or 'manual'
      new_api_key,
      new_api_secret,
      revoke_old_immediately, // boolean
    } = body;

    // Verify token
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Secret view token required' },
        { status: 401 }
      );
    }

    const tokenResult = await query(
      `SELECT id, user_id FROM secret_view_tokens 
       WHERE token = $1 AND expires_at > NOW()`,
      [token]
    );

    if (tokenResult.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired token' },
        { status: 401 }
      );
    }

    if (tokenResult.rows[0].user_id !== auth.userId) {
      return NextResponse.json(
        { success: false, error: 'Token does not match user' },
        { status: 403 }
      );
    }

    // Get connection
    const connResult = await query(
      'SELECT * FROM external_connections WHERE id = $1',
      [id]
    );

    if (connResult.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Connection not found' },
        { status: 404 }
      );
    }

    const connection = connResult.rows[0];

    // Decrypt old values to store as backup
    let old_api_key, old_api_secret;
    try {
      old_api_key = decryptSecret(connection.api_key_encrypted);
      old_api_secret = decryptSecret(connection.api_secret_encrypted);
    } catch (err) {
      return NextResponse.json(
        { success: false, error: 'Failed to process current credentials' },
        { status: 500 }
      );
    }

    // Determine new values based on mode
    let new_key_for_db, new_secret_for_db;

    if (mode === 'auto' && connection.system_type === 'drais') {
      // DRAIS makes its own keys and cannot be told new ones: made-up keys here would only cut the connection.
      return NextResponse.json(
        { success: false, error: 'DRAIS makes its own keys. Create new ones in DRAIS, then choose manual here and type them in.' },
        { status: 400 }
      );
    }
    if (mode === 'auto') {
      // Auto-generate new keys
      new_key_for_db = 'sk_' + crypto.randomBytes(32).toString('hex');
      new_secret_for_db = 'ss_' + crypto.randomBytes(32).toString('hex');
    } else if (mode === 'manual') {
      // Use manually provided values
      if (!new_api_key || !new_api_secret) {
        return NextResponse.json(
          { success: false, error: 'API key and secret required for manual mode' },
          { status: 400 }
        );
      }
      new_key_for_db = new_api_key;
      new_secret_for_db = new_api_secret;
    } else {
      return NextResponse.json(
        { success: false, error: 'Mode must be "auto" or "manual"' },
        { status: 400 }
      );
    }

    // Encrypt new values
    let new_key_encrypted, new_secret_encrypted;
    try {
      new_key_encrypted = encryptSecret(new_key_for_db);
      new_secret_encrypted = encryptSecret(new_secret_for_db);
    } catch (err) {
      console.error('[Integrations] Encryption failed:', err);
      return NextResponse.json(
        { success: false, error: 'Failed to encrypt new credentials' },
        { status: 500 }
      );
    }

    // Update connection in database
    try {
      await query(
        `UPDATE external_connections 
         SET api_key_encrypted = $1, 
             api_secret_encrypted = $2,
             rotated_at = NOW(),
             updated_at = NOW()
         WHERE id = $3`,
        [new_key_encrypted, new_secret_encrypted, id]
      );
    } catch (err) {
      console.error('[Integrations] Database update failed:', err);
      return NextResponse.json(
        { success: false, error: 'Failed to update credentials' },
        { status: 500 }
      );
    }

    // Store rotation history in audit log
    try {
      await query(
        `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, status, metadata)
         VALUES ($1, 'ROTATED_API_KEYS', 'integration_secret', $2, 'success', $3)`,
        [
          auth.userId,
          id,
          JSON.stringify({
            connection_name: connection.name,
            mode: mode,
            old_key_masked: old_api_key.substring(0, 4) + '****',
            new_key_masked: new_key_for_db.substring(0, 4) + '****',
            revoke_old_immediately: revoke_old_immediately,
          }),
        ]
      );
    } catch (logErr) {
      console.warn('[Integrations] Failed to log key rotation:', logErr);
    }

    return NextResponse.json({
      success: true,
      data: {
        id: connection.id,
        name: connection.name,
        rotated_at: new Date(),
      },
      message: 'Keys changed',
    });
  } catch (error) {
    console.error('[Integrations] Key rotation error:', error);
    return NextResponse.json(
      { success: false, error: 'Key rotation failed' },
      { status: 500 }
    );
  }
}
