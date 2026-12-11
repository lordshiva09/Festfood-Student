const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { ensureDatabaseReady, closeDatabase } = require('../config/db');
const { runMigrations } = require('./migrate');

async function upsertSeededAccount(pool, { lookupSql, lookupParams, updateSql, updateParams, insertSql, insertParams }) {
  const existing = await pool.query(lookupSql, lookupParams);
  if (existing.rowCount > 0) {
    await pool.query(updateSql, [...updateParams, existing.rows[0].id]);
  } else {
    await pool.query(insertSql, insertParams);
  }
}

async function seedDefaultUsers() {
  await runMigrations();
  const pool = await ensureDatabaseReady();

  const adminPasswordHash = await bcrypt.hash(env.seed.adminPassword, 12);
  const adminBaseParams = [
    env.seed.adminUsername,
    env.seed.adminEmail.toLowerCase(),
    env.seed.adminName,
    adminPasswordHash,
  ];
  await upsertSeededAccount(pool, {
    lookupSql: `SELECT id FROM admin_users
                WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)
                ORDER BY (LOWER(username) = LOWER($1)) DESC
                LIMIT 1`,
    lookupParams: [env.seed.adminUsername, env.seed.adminEmail],
    updateSql: `UPDATE admin_users
                SET username = $1,
                    email = $2,
                    full_name = $3,
                    password_hash = $4,
                    is_active = TRUE,
                    updated_at = NOW()
                WHERE id = $5`,
    updateParams: adminBaseParams,
    insertSql: `INSERT INTO admin_users (username, email, full_name, password_hash, is_active)
                VALUES ($1, $2, $3, $4, TRUE)`,
    insertParams: adminBaseParams,
  });

  const adminRes = await pool.query('SELECT id FROM admin_users WHERE username = $1', [
    env.seed.adminUsername,
  ]);
  const adminId = adminRes.rows[0]?.id || null;

  const scannerPasswordHash = await bcrypt.hash(env.seed.scannerPassword, 12);
  const scannerBaseParams = [
    env.seed.scannerUsername,
    env.seed.scannerEmail.toLowerCase(),
    env.seed.scannerName,
    env.seed.scannerCounter,
    scannerPasswordHash,
  ];
  await upsertSeededAccount(pool, {
    lookupSql: `SELECT id FROM scanner_users
                WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)
                ORDER BY (LOWER(username) = LOWER($1)) DESC
                LIMIT 1`,
    lookupParams: [env.seed.scannerUsername, env.seed.scannerEmail],
    updateSql: `UPDATE scanner_users
                SET username = $1,
                    email = $2,
                    full_name = $3,
                    counter_name = $4,
                    password_hash = $5,
                    created_by = COALESCE(created_by, $6),
                    is_active = TRUE,
                    updated_at = NOW()
                WHERE id = $7`,
    updateParams: [...scannerBaseParams, adminId],
    insertSql: `INSERT INTO scanner_users (username, email, full_name, counter_name, password_hash, is_active, created_by)
                VALUES ($1, $2, $3, $4, $5, TRUE, $6)`,
    insertParams: [...scannerBaseParams, adminId],
  });
}

if (require.main === module) {
  seedDefaultUsers()
    .then(async () => {
      console.log('Seeded default admin and scanner accounts successfully.');
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seeding failed:', err);
      await closeDatabase();
      process.exit(1);
    });
}

module.exports = { seedDefaultUsers };
