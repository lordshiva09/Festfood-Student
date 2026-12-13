const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const fs = require('fs');
const path = require('path');

const env = require('./config/env');
const authRoutes = require('./routes/auth.routes');
const registrationRoutes = require('./routes/registrations.routes');
const adminRoutes = require('./routes/admin.routes');
const verifyRoutes = require('./routes/verify.routes');
const scannerRoutes = require('./routes/scanner.routes');
const integrationsRoutes = require('./routes/integrations.routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const CAPACITOR_ORIGINS = new Set([
    'http://localhost',
    'https://localhost',
    'capacitor://localhost',
  ]);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (
          CAPACITOR_ORIGINS.has(origin) ||
          origin === env.frontendUrl ||
          env.corsOrigins.includes(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`CORS policy blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const createLimiter = ({ windowMs, max, error, skipSuccessfulRequests = false }) =>
    rateLimit({
      windowMs,
      max,
      skipSuccessfulRequests,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error },
    });

  const authLimiter = createLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60,
    skipSuccessfulRequests: true,
    error: 'Too many login attempts. Please wait 15 minutes and try again.',
  });

  const registrationLimiter = createLimiter({
    windowMs: 15 * 60 * 1000,
    max: 250,
    error: 'Too many registration submissions. Please try again later.',
  });

  const verifyLimiter = createLimiter({
    windowMs: 15 * 60 * 1000,
    max: 1500,
    error: 'Too many verification requests. Please wait a moment.',
  });

  const scannerLimiter = createLimiter({
    windowMs: 60 * 1000,
    max: 600,
    error: 'Scanner rate limit exceeded. Slow down briefly.',
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'festpass-backend', timestamp: new Date().toISOString() });
  });

  app.use('/uploads/photos', express.static(path.resolve(__dirname, '../uploads/photos')));

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/registrations', registrationLimiter, registrationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/verify', verifyLimiter, verifyRoutes);
  app.use('/api/scanner', scannerLimiter, scannerRoutes);
  app.use('/api/integrations', integrationsRoutes);

  const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
  const frontendIndexHtml = path.join(frontendDistDir, 'index.html');
  if (process.env.SERVE_FRONTEND !== 'false' && fs.existsSync(frontendIndexHtml)) {
    app.use(express.static(frontendDistDir));
    app.get(/^(?!\/api(?:\/|$)|\/uploads(?:\/|$)).*/, (_req, res) => {
      res.sendFile(frontendIndexHtml);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
