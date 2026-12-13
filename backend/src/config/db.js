const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const env = require('../config/env');

let pool = null;
let embeddedPg = null;
let initialized = false;

async function ensureDatabaseReady() {
  if (initialized && pool) return pool;

  let connectionString = env.databaseUrl;

  if (env.useEmbeddedPostgres || !connectionString) {
    let EmbeddedPostgres;
    try {
      EmbeddedPostgres = require('embedded-postgres').default || require('embedded-postgres');
    } catch (err) {
      throw new Error(
        'DATABASE_URL is not set and embedded-postgres is not installed. Set DATABASE_URL in backend/.env.'
      );
    }

    const dataDir = path.resolve(
      __dirname,
      '../../',
      process.env.EMBEDDED_PG_DIR || '.postgres-data'
    );
    const pgPort = Number.parseInt(process.env.EMBEDDED_PG_PORT, 10) || env.embeddedPgPort;
    const isFreshDir = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));

    embeddedPg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres_local_dev',
      port: pgPort,
      persistent: true,
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => {},
    });

    if (isFreshDir) {
      await embeddedPg.initialise();
    }
    await embeddedPg.start();

    if (isFreshDir) {
      try {
        await embeddedPg.createDatabase('festpass');
      } catch (err) {
        if (!String(err.message).includes('already exists')) {
          throw err;
        }
      }
    }

    connectionString = `postgresql://postgres:postgres_local_dev@127.0.0.1:${pgPort}/festpass`;
  }

  const useSsl = env.pgSslExplicit
    ? env.pgSsl
    : /sslmode=(require|verify-full|verify-ca)|\.render\.com|neon\.tech|supabase|rlwy\.net/i.test(
        connectionString
      );

  pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
    query_timeout: 15000,
    keepAlive: true,
  });

  // Prevent unhandled idle-client errors from crashing the Node process on transient cloud DB drops.
  pool.on('error', (err) => {
    console.error('[DB Pool Error]', err.message);
  });

  await pool.query('SELECT 1');
  initialized = true;
  return pool;
}

function getPool() {
  if (!pool) {
    throw new Error('Database pool has not been initialized. Call ensureDatabaseReady() first.');
  }
  return pool;
}

async function query(text, params = []) {
  const activePool = await ensureDatabaseReady();
  return activePool.query(text, params);
}

async function withTransaction(fn) {
  const activePool = await ensureDatabaseReady();
  const client = await activePool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // Ignore rollback errors after failed connection/query
    }
    throw err;
  } finally {
    client.release();
  }
}

async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (embeddedPg) {
    await embeddedPg.stop();
    embeddedPg = null;
  }
  initialized = false;
}

module.exports = {
  ensureDatabaseReady,
  getPool,
  query,
  withTransaction,
  closeDatabase,
};
