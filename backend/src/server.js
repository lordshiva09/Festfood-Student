const env = require('./config/env');
const { ensureDatabaseReady, closeDatabase } = require('./config/db');
const { runMigrations } = require('./db/migrate');
const { seedDefaultUsers } = require('./db/seed');
const { createApp } = require('./app');
const {
  refreshAutoSyncScheduler,
  stopAutoSyncScheduler,
} = require('./services/googleSheetSync.service');

async function startServer() {
  await ensureDatabaseReady();
  await runMigrations();

  // Ensure default admin/scanner accounts exist in dev or when explicitly requested
  if (env.nodeEnv !== 'production' || process.env.AUTO_SEED_ON_BOOT === 'true') {
    await seedDefaultUsers();
  }

  await refreshAutoSyncScheduler();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`FestPass backend listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log('Shutting down FestPass backend...');
    stopAutoSyncScheduler();
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start FestPass backend:', err);
  process.exit(1);
});
