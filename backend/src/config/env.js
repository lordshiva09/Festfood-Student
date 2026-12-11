const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseBoolean = (val, defaultVal = false) => {
  if (val === undefined || val === null || val === '') return defaultVal;
  return String(val).toLowerCase() === 'true';
};

const parseIntWithDefault = (val, defaultVal) => {
  const num = Number.parseInt(val, 10);
  return Number.isFinite(num) && num > 0 ? num : defaultVal;
};

const nodeEnv = process.env.NODE_ENV || 'development';

if (nodeEnv === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production.');
  }
  if (!process.env.QR_ENCRYPTION_SECRET || process.env.QR_ENCRYPTION_SECRET.length < 16) {
    throw new Error('QR_ENCRYPTION_SECRET must be set in production.');
  }
}

const detectedPublicUrl =
  process.env.RENDER_EXTERNAL_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '');

const env = {
  nodeEnv,
  port: parseIntWithDefault(process.env.PORT, 5000),
  frontendUrl: (process.env.FRONTEND_URL || detectedPublicUrl || 'http://localhost:5173').replace(
    /\/+$/,
    ''
  ),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL || '',
  useEmbeddedPostgres: parseBoolean(process.env.USE_EMBEDDED_POSTGRES, false),
  embeddedPgPort: parseIntWithDefault(process.env.EMBEDDED_PG_PORT, 55432),
  pgSslExplicit: process.env.PG_SSL !== undefined && process.env.PG_SSL !== '',
  pgSsl: parseBoolean(process.env.PG_SSL, false),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-festpass-jwt-secret-change-in-production-64chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  qrEncryptionSecret: process.env.QR_ENCRYPTION_SECRET || 'dev-only-festpass-qr-encryption-secret-32bytes',
  verificationTokenTtlHours: parseIntWithDefault(process.env.VERIFICATION_TOKEN_TTL_HOURS, 168),
  maxFoodScans: parseIntWithDefault(process.env.MAX_FOOD_SCANS, 3),
  googleSheetUrl: process.env.GOOGLE_SHEET_URL || '',
  googleFormUrl:
    process.env.GOOGLE_FORM_URL ||
    'https://docs.google.com/forms/d/e/1FAIpQLSeKxwfXjiAFn4KV5ZwlM0j8ejdy9F_4IjPoJArxDJu2rLQw7A/viewform',
  googleSheetAutoSync: parseBoolean(process.env.GOOGLE_SHEET_AUTO_SYNC, false),
  googleSheetSyncIntervalSeconds: parseIntWithDefault(
    process.env.GOOGLE_SHEET_SYNC_INTERVAL_SECONDS,
    60
  ),
  googleWebhookSecret:
    process.env.GOOGLE_WEBHOOK_SECRET || 'festpass-dev-google-webhook-secret-change-me',
  emailProvider: (process.env.EMAIL_PROVIDER || 'preview').toLowerCase(),
  emailFrom: process.env.EMAIL_FROM || 'FestPass <noreply@festpass.local>',
  resendApiKey: process.env.RESEND_API_KEY || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseIntWithDefault(process.env.SMTP_PORT, 587),
    secure: parseBoolean(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
  seed: {
    adminUsername: process.env.SEED_ADMIN_USERNAME || 'admin',
    adminEmail: process.env.SEED_ADMIN_EMAIL || 'admin@festpass.edu',
    adminName: process.env.SEED_ADMIN_NAME || 'FestPass Chief Coordinator',
    adminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@FestPass2026!',
    scannerUsername: process.env.SEED_SCANNER_USERNAME || 'counter1',
    scannerEmail: process.env.SEED_SCANNER_EMAIL || 'counter1@festpass.edu',
    scannerName: process.env.SEED_SCANNER_NAME || 'Food Counter Staff 1',
    scannerCounter: process.env.SEED_SCANNER_COUNTER || 'Main Food Court - Gate A',
    scannerPassword: process.env.SEED_SCANNER_PASSWORD || 'Scanner@FestPass2026!',
  },
};

module.exports = env;
