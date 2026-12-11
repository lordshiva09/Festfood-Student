const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool, Client } = require('pg');
const env = require('../config/env');
const { decryptSecret } = require('../utils/crypto');

function encryptWithSecret(plaintext, secret) {
  const key = crypto.createHash('sha256').update(secret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function reencryptIfNeeded(ciphertext, targetSecret) {
  if (!ciphertext || !targetSecret || targetSecret === env.qrEncryptionSecret) {
    return ciphertext;
  }
  const plaintext = decryptSecret(ciphertext);
  return encryptWithSecret(plaintext, targetSecret);
}

async function createSourcePool() {
  if (process.env.SOURCE_DATABASE_URL) {
    return {
      pool: new Pool({ connectionString: process.env.SOURCE_DATABASE_URL }),
      closeExtra: async () => {},
    };
  }

  const localUrl = `postgresql://postgres:postgres_local_dev@127.0.0.1:${env.embeddedPgPort}/festpass`;
  const directPool = new Pool({ connectionString: localUrl, connectionTimeoutMillis: 3000 });
  try {
    await directPool.query('SELECT 1');
    return { pool: directPool, closeExtra: async () => {} };
  } catch (err) {
    await directPool.end().catch(() => {});
    if (err.code !== 'ECONNREFUSED') {
      throw err;
    }
    const { ensureDatabaseReady, closeDatabase } = require('../config/db');
    const embeddedPool = await ensureDatabaseReady();
    return { pool: embeddedPool, closeExtra: closeDatabase };
  }
}

async function upsertRow(client, tableName, cols, conflictCol, row) {
  const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
  const updates = cols
    .filter((c) => c !== conflictCol)
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(', ');

  await client.query(
    `INSERT INTO ${tableName} (${cols.join(', ')})
     VALUES (${placeholders})
     ON CONFLICT (${conflictCol}) DO UPDATE SET ${updates}`,
    cols.map((c) => row[c])
  );
}

async function migrateLocalToRemote(
  targetUrl,
  targetQrSecret = process.env.TARGET_QR_ENCRYPTION_SECRET || ''
) {
  if (!targetUrl) {
    throw new Error(
      'Provide TARGET_DATABASE_URL env var or pass the PostgreSQL URL as the first argument.'
    );
  }

  const useSsl =
    process.env.TARGET_PG_SSL !== undefined
      ? String(process.env.TARGET_PG_SSL).toLowerCase() === 'true'
      : /sslmode=(require|verify-full|verify-ca)|\.render\.com|neon\.tech|supabase|rlwy\.net/i.test(
          targetUrl
        );

  const { pool: sourcePool, closeExtra } = await createSourcePool();
  const targetHost = new URL(targetUrl).hostname;
  const client = new Client({
    connectionString: targetUrl,
    ssl: useSsl ? { rejectUnauthorized: false, servername: targetHost } : false,
    keepAlive: true,
    connectionTimeoutMillis: 20000,
  });
  await client.connect();

  try {
    console.log('Connected to target PostgreSQL. Ensuring schema...');
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(schemaSql);
    console.log('Schema verified. Copying local FestPass data...');

    try {
      await client.query('BEGIN');

      const userIdMap = new Map();
      const adminIdMap = new Map();
      const scannerIdMap = new Map();
      const regIdMap = new Map();
      const qrIdMap = new Map();

      // 1. Users (conflict by email)
      const usersRes = await sourcePool.query(
        'SELECT id, first_name, last_name, full_name, email, mobile_number, whatsapp_number, address_location, created_at, updated_at FROM users'
      );
      for (const row of usersRes.rows) {
        const existing = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [
          row.email,
        ]);
        const targetId = existing.rows[0]?.id || row.id;
        userIdMap.set(row.id, targetId);
        await upsertRow(
          client,
          'users',
          [
            'id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'mobile_number',
            'whatsapp_number',
            'address_location',
            'created_at',
            'updated_at',
          ],
          'id',
          { ...row, id: targetId }
        );
      }

      // 2. Admin users (conflict by username/email)
      const adminsRes = await sourcePool.query(
        'SELECT id, username, email, full_name, password_hash, is_active, last_login_at, created_at, updated_at FROM admin_users'
      );
      for (const row of adminsRes.rows) {
        const existing = await client.query(
          'SELECT id FROM admin_users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1',
          [row.username, row.email]
        );
        const targetId = existing.rows[0]?.id || row.id;
        adminIdMap.set(row.id, targetId);
        await upsertRow(
          client,
          'admin_users',
          [
            'id',
            'username',
            'email',
            'full_name',
            'password_hash',
            'is_active',
            'last_login_at',
            'created_at',
            'updated_at',
          ],
          'id',
          { ...row, id: targetId }
        );
      }

      // 3. Scanner users
      const scannersRes = await sourcePool.query(
        'SELECT id, username, email, full_name, counter_name, password_hash, is_active, created_by, last_login_at, created_at, updated_at FROM scanner_users'
      );
      for (const row of scannersRes.rows) {
        const existing = await client.query(
          'SELECT id FROM scanner_users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1',
          [row.username, row.email]
        );
        const targetId = existing.rows[0]?.id || row.id;
        scannerIdMap.set(row.id, targetId);
        await upsertRow(
          client,
          'scanner_users',
          [
            'id',
            'username',
            'email',
            'full_name',
            'counter_name',
            'password_hash',
            'is_active',
            'created_by',
            'last_login_at',
            'created_at',
            'updated_at',
          ],
          'id',
          {
            ...row,
            id: targetId,
            created_by: row.created_by ? adminIdMap.get(row.created_by) || null : null,
          }
        );
      }

      // 4. Registrations (conflict by registration_code)
      const regsRes = await sourcePool.query(
        'SELECT id, registration_code, user_id, college_name, department, year_of_study, course, roll_number, registration_type, team_name, events, other_event_note, photo_path, source, external_submission_id, status, rejection_reason, approved_by, approved_at, rejected_by, rejected_at, created_at, updated_at FROM registrations'
      );
      for (const row of regsRes.rows) {
        const existing = await client.query(
          'SELECT id FROM registrations WHERE registration_code = $1 LIMIT 1',
          [row.registration_code]
        );
        const targetId = existing.rows[0]?.id || row.id;
        regIdMap.set(row.id, targetId);
        await upsertRow(
          client,
          'registrations',
          [
            'id',
            'registration_code',
            'user_id',
            'college_name',
            'department',
            'year_of_study',
            'course',
            'roll_number',
            'registration_type',
            'team_name',
            'events',
            'other_event_note',
            'photo_path',
            'source',
            'external_submission_id',
            'status',
            'rejection_reason',
            'approved_by',
            'approved_at',
            'rejected_by',
            'rejected_at',
            'created_at',
            'updated_at',
          ],
          'id',
          {
            ...row,
            id: targetId,
            user_id: userIdMap.get(row.user_id) || row.user_id,
            approved_by: row.approved_by ? adminIdMap.get(row.approved_by) || null : null,
            rejected_by: row.rejected_by ? adminIdMap.get(row.rejected_by) || null : null,
          }
        );
      }

      // 5. QR codes (conflict by registration_id)
      const qrRes = await sourcePool.query(
        'SELECT id, registration_id, token_hash, token_ciphertext, token_preview, scan_count, max_scans, is_active, status, last_scanned_at, exhausted_at, fest_access_granted, fest_access_at, fest_access_by, created_at, updated_at FROM qr_codes'
      );
      for (const row of qrRes.rows) {
        const mappedRegId = regIdMap.get(row.registration_id) || row.registration_id;
        const existing = await client.query(
          'SELECT id FROM qr_codes WHERE registration_id = $1 LIMIT 1',
          [mappedRegId]
        );
        const targetId = existing.rows[0]?.id || row.id;
        qrIdMap.set(row.id, targetId);
        await upsertRow(
          client,
          'qr_codes',
          [
            'id',
            'registration_id',
            'token_hash',
            'token_ciphertext',
            'token_preview',
            'scan_count',
            'max_scans',
            'is_active',
            'status',
            'last_scanned_at',
            'exhausted_at',
            'fest_access_granted',
            'fest_access_at',
            'fest_access_by',
            'created_at',
            'updated_at',
          ],
          'id',
          {
            ...row,
            id: targetId,
            registration_id: mappedRegId,
            token_ciphertext: reencryptIfNeeded(row.token_ciphertext, targetQrSecret),
            fest_access_by: row.fest_access_by
              ? scannerIdMap.get(row.fest_access_by) || null
              : null,
          }
        );
      }

      // 6. Email verification tokens
      const evtRes = await sourcePool.query(
        'SELECT id, registration_id, token_hash, expires_at, is_revoked, access_count, last_accessed_at, created_at FROM email_verification_tokens'
      );
      for (const row of evtRes.rows) {
        await upsertRow(
          client,
          'email_verification_tokens',
          [
            'id',
            'registration_id',
            'token_hash',
            'expires_at',
            'is_revoked',
            'access_count',
            'last_accessed_at',
            'created_at',
          ],
          'id',
          {
            ...row,
            registration_id: regIdMap.get(row.registration_id) || row.registration_id,
          }
        );
      }

      // 7. Scan logs
      const scansRes = await sourcePool.query(
        'SELECT id, qr_code_id, registration_id, registration_code, student_name, qr_token_ref, scanner_user_id, scanner_username, device_info, ip_address, idempotency_key, scan_result, reason, scan_number, scanned_at FROM scan_logs'
      );
      for (const row of scansRes.rows) {
        await upsertRow(
          client,
          'scan_logs',
          [
            'id',
            'qr_code_id',
            'registration_id',
            'registration_code',
            'student_name',
            'qr_token_ref',
            'scanner_user_id',
            'scanner_username',
            'device_info',
            'ip_address',
            'idempotency_key',
            'scan_result',
            'reason',
            'scan_number',
            'scanned_at',
          ],
          'id',
          {
            ...row,
            qr_code_id: row.qr_code_id ? qrIdMap.get(row.qr_code_id) || row.qr_code_id : null,
            registration_id: row.registration_id
              ? regIdMap.get(row.registration_id) || row.registration_id
              : null,
            scanner_user_id: row.scanner_user_id
              ? scannerIdMap.get(row.scanner_user_id) || null
              : null,
          }
        );
      }

      // 8. Admin audit logs
      const auditRes = await sourcePool.query(
        'SELECT id, admin_user_id, admin_email, action, target_type, target_id, details, ip_address, created_at FROM admin_audit_logs'
      );
      for (const row of auditRes.rows) {
        await upsertRow(
          client,
          'admin_audit_logs',
          [
            'id',
            'admin_user_id',
            'admin_email',
            'action',
            'target_type',
            'target_id',
            'details',
            'ip_address',
            'created_at',
          ],
          'id',
          {
            ...row,
            admin_user_id: row.admin_user_id ? adminIdMap.get(row.admin_user_id) || null : null,
          }
        );
      }

      // 9. Email logs
      const emailRes = await sourcePool.query(
        'SELECT id, registration_id, recipient_email, subject, provider, delivery_status, verification_url_preview, error_message, sent_at FROM email_logs'
      );
      for (const row of emailRes.rows) {
        await upsertRow(
          client,
          'email_logs',
          [
            'id',
            'registration_id',
            'recipient_email',
            'subject',
            'provider',
            'delivery_status',
            'verification_url_preview',
            'error_message',
            'sent_at',
          ],
          'id',
          {
            ...row,
            registration_id: row.registration_id
              ? regIdMap.get(row.registration_id) || row.registration_id
              : null,
          }
        );
      }

      // 10. Integration settings (Google Sheet & Email SMTP)
      const settingsRes = await sourcePool.query(
        'SELECT key, config, updated_by, updated_at FROM integration_settings'
      );
      for (const row of settingsRes.rows) {
        let cfg = row.config;
        if (row.key === 'email_provider' && cfg && targetQrSecret) {
          cfg = { ...cfg };
          if (cfg.smtpPassEncrypted) {
            cfg.smtpPassEncrypted = reencryptIfNeeded(cfg.smtpPassEncrypted, targetQrSecret);
          }
          if (cfg.resendApiKeyEncrypted) {
            cfg.resendApiKeyEncrypted = reencryptIfNeeded(
              cfg.resendApiKeyEncrypted,
              targetQrSecret
            );
          }
        }
        await upsertRow(
          client,
          'integration_settings',
          ['key', 'config', 'updated_by', 'updated_at'],
          'key',
          {
            ...row,
            config: cfg,
            updated_by: row.updated_by ? adminIdMap.get(row.updated_by) || null : null,
          }
        );
      }

      // 11. Sync runs (latest 50 runs so cross-region migration stays fast)
      const syncRes = await sourcePool.query(
        'SELECT id, trigger_type, sheet_id, rows_total, rows_imported, rows_skipped, rows_failed, error_message, details, triggered_by, created_at FROM sync_runs ORDER BY created_at DESC LIMIT 50'
      );
      for (const row of syncRes.rows) {
        await upsertRow(
          client,
          'sync_runs',
          [
            'id',
            'trigger_type',
            'sheet_id',
            'rows_total',
            'rows_imported',
            'rows_skipped',
            'rows_failed',
            'error_message',
            'details',
            'triggered_by',
            'created_at',
          ],
          'id',
          {
            ...row,
            triggered_by: row.triggered_by ? adminIdMap.get(row.triggered_by) || null : null,
          }
        );
      }

      await client.query('COMMIT');
      console.log('Successfully migrated local FestPass database:', {
        users: usersRes.rowCount,
        admin_users: adminsRes.rowCount,
        scanner_users: scannersRes.rowCount,
        registrations: regsRes.rowCount,
        qr_codes: qrRes.rowCount,
        email_verification_tokens: evtRes.rowCount,
        scan_logs: scansRes.rowCount,
        admin_audit_logs: auditRes.rowCount,
        email_logs: emailRes.rowCount,
        integration_settings: settingsRes.rowCount,
        sync_runs: syncRes.rowCount,
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  } finally {
    await client.end().catch(() => {});
    await sourcePool.end().catch(() => {});
    await closeExtra().catch(() => {});
  }
}

if (require.main === module) {
  const targetUrl = process.argv[2] || process.env.TARGET_DATABASE_URL;
  migrateLocalToRemote(targetUrl)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { migrateLocalToRemote };
