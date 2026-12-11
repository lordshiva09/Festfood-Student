const fs = require('fs');
const path = require('path');
const { ensureDatabaseReady, closeDatabase } = require('../config/db');

async function runMigrations() {
  const pool = await ensureDatabaseReady();
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      console.log('Database schema migrated successfully.');
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await closeDatabase();
      process.exit(1);
    });
}

module.exports = { runMigrations };
