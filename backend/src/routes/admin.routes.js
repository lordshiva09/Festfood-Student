const express = require('express');
const bcrypt = require('bcryptjs');
const { requireRole } = require('../middleware/auth');
const {
  adminUpdateRegistrationSchema,
  rejectSchema,
  createScannerSchema,
  updateScannerSchema,
  formatZodError,
} = require('../middleware/validate');
const {
  getDashboardStats,
  listRegistrations,
  getRegistrationDetails,
  updateRegistration,
  approveRegistration,
  resendVerificationEmail,
  rejectRegistration,
  deleteRegistration,
  deleteAllRegistrations,
} = require('../services/registration.service');
const { listScanLogs, listFestAccessLogs } = require('../services/qr.service');
const {
  generateCsvBuffer,
  generateXlsxBuffer,
  generateFestAccessCsvBuffer,
  generateFestAccessXlsxBuffer,
} = require('../services/export.service');
const { query } = require('../config/db');
const { logAdminAction } = require('../utils/audit');
const { AppError } = require('../middleware/errorHandler');
const env = require('../config/env');
const {
  getGoogleSheetSettings,
  updateGoogleSheetSettings,
  syncFromGoogleSheet,
  listSyncRuns,
  buildAppsScriptTemplate,
  countSuppressedSheetSubmissions,
  resetSuppressedSheetSubmissions,
} = require('../services/googleSheetSync.service');
const {
  getEmailSettingsForAdmin,
  saveEmailSettings,
  sendTestEmail,
} = require('../services/email.service');

const router = express.Router();

router.use(requireRole('admin'));

function getClientIp(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || null;
}

function getPublicFrontendUrl(req) {
  const configured = env.frontendUrl || '';
  const isLocalConfigured = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);
  if (configured && !isLocalConfigured) {
    return configured;
  }
  const host = req.get('host');
  if (host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol || 'https';
    return `${proto}://${host}`;
  }
  return configured;
}

router.get('/stats', async (req, res, next) => {
  try {
    const stats = await getDashboardStats();
    res.json({ stats });
  } catch (err) {
    next(err);
  }
});

router.get('/registrations', async (req, res, next) => {
  try {
    const data = await listRegistrations({
      status: req.query.status,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/registrations/:id', async (req, res, next) => {
  try {
    const details = await getRegistrationDetails(req.params.id);
    res.json(details);
  } catch (err) {
    next(err);
  }
});

router.patch('/registrations/:id', async (req, res, next) => {
  try {
    const parsed = adminUpdateRegistrationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    await updateRegistration(req.params.id, parsed.data, req.user, getClientIp(req));
    const updated = await getRegistrationDetails(req.params.id);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/approve', async (req, res, next) => {
  try {
    const result = await approveRegistration(
      req.params.id,
      req.user,
      getClientIp(req),
      getPublicFrontendUrl(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/resend-email', async (req, res, next) => {
  try {
    const result = await resendVerificationEmail(
      req.params.id,
      req.user,
      getClientIp(req),
      getPublicFrontendUrl(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/reject', async (req, res, next) => {
  try {
    const parsed = rejectSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const result = await rejectRegistration(
      req.params.id,
      parsed.data,
      req.user,
      getClientIp(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/registrations', async (req, res, next) => {
  try {
    const result = await deleteAllRegistrations(
      { status: req.query.status || req.body?.status || 'ALL' },
      req.user,
      getClientIp(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/registrations/:id', async (req, res, next) => {
  try {
    const result = await deleteRegistration(req.params.id, req.user, getClientIp(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/scans', async (req, res, next) => {
  try {
    const data = await listScanLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/scans/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const data = await listScanLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: 1,
      limit: 500,
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx' || format === 'excel') {
      const buffer = generateXlsxBuffer(data.items);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="festpass-scan-report-${timestamp}.xlsx"`
      );
      return res.send(buffer);
    }

    const buffer = generateCsvBuffer(data.items);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="festpass-scan-report-${timestamp}.csv"`
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.get('/scanners', async (_req, res, next) => {
  try {
    const resRows = await query(
      `SELECT id, username, email, full_name, counter_name, is_active, last_login_at, created_at
       FROM scanner_users
       ORDER BY created_at DESC`
    );
    res.json({ items: resRows.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/scanners', async (req, res, next) => {
  try {
    const parsed = createScannerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const { username, email, fullName, counterName, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);

    const created = await query(
      `INSERT INTO scanner_users (username, email, full_name, counter_name, password_hash, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6)
       RETURNING id, username, email, full_name, counter_name, is_active, created_at`,
      [username.trim(), email.toLowerCase(), fullName, counterName, passwordHash, req.user.id]
    );

    await logAdminAction(
      { query },
      {
        adminUser: req.user,
        action: 'CREATE_SCANNER_USER',
        targetType: 'scanner_user',
        targetId: created.rows[0].username,
        details: { email: created.rows[0].email, counterName },
        ipAddress: getClientIp(req),
      }
    );

    res.status(201).json({ scanner: created.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/scanners/:id', async (req, res, next) => {
  try {
    const parsed = updateScannerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const existing = await query('SELECT * FROM scanner_users WHERE id = $1', [req.params.id]);
    if (existing.rowCount === 0) {
      throw new AppError('Scanner user not found.', 404);
    }

    const current = existing.rows[0];
    const nextPasswordHash = parsed.data.password
      ? await bcrypt.hash(parsed.data.password, 12)
      : current.password_hash;

    const updated = await query(
      `UPDATE scanner_users
       SET full_name = $1,
           counter_name = $2,
           is_active = $3,
           password_hash = $4,
           updated_at = NOW()
       WHERE id = $5
       RETURNING id, username, email, full_name, counter_name, is_active, last_login_at, created_at`,
      [
        parsed.data.fullName ?? current.full_name,
        parsed.data.counterName ?? current.counter_name,
        parsed.data.isActive ?? current.is_active,
        nextPasswordHash,
        req.params.id,
      ]
    );

    await logAdminAction(
      { query },
      {
        adminUser: req.user,
        action: 'UPDATE_SCANNER_USER',
        targetType: 'scanner_user',
        targetId: current.username,
        details: { isActive: updated.rows[0].is_active, counterName: updated.rows[0].counter_name },
        ipAddress: getClientIp(req),
      }
    );

    res.json({ scanner: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const logsRes = await query(
      `SELECT id, admin_email, action, target_type, target_id, details, ip_address, created_at
       FROM admin_audit_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ items: logsRes.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/google-sheet', async (req, res, next) => {
  try {
    const [settings, syncRuns, suppressedCount] = await Promise.all([
      getGoogleSheetSettings(),
      listSyncRuns(20),
      countSuppressedSheetSubmissions(),
    ]);
    const backendOrigin = `${req.protocol}://${req.get('host')}`;
    res.json({
      settings,
      syncRuns,
      suppressedCount,
      webhookEndpoint: `${backendOrigin}/api/integrations/google-form/webhook`,
      webhookSecret: env.googleWebhookSecret,
      appsScriptCode: buildAppsScriptTemplate({
        backendPublicUrl: backendOrigin,
        webhookSecret: env.googleWebhookSecret,
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/google-sheet/reset-suppressed', async (req, res, next) => {
  try {
    const result = await resetSuppressedSheetSubmissions(req.user, getClientIp(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.put('/google-sheet', async (req, res, next) => {
  try {
    const updated = await updateGoogleSheetSettings(req.body || {}, req.user, getClientIp(req));
    res.json({ settings: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/google-sheet/sync', async (req, res, next) => {
  try {
    const sheetUrlOverride = req.body?.sheetUrl ? String(req.body.sheetUrl).trim() : null;
    if (sheetUrlOverride) {
      await updateGoogleSheetSettings({ sheetUrl: sheetUrlOverride }, req.user, getClientIp(req));
    }
    const result = await syncFromGoogleSheet({
      sheetUrlOverride,
      triggerType: 'MANUAL',
      adminUser: req.user,
      ipAddress: getClientIp(req),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/email-settings', async (_req, res, next) => {
  try {
    const data = await getEmailSettingsForAdmin();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.put('/email-settings', async (req, res, next) => {
  try {
    const data = await saveEmailSettings(req.body || {}, req.user, getClientIp(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/email-settings/test', async (req, res, next) => {
  try {
    const result = await sendTestEmail(req.body?.to);
    res.json({ sent: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.get('/fest-access', async (req, res, next) => {
  try {
    const data = await listFestAccessLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/fest-access/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const data = await listFestAccessLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: 1,
      limit: 500,
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx' || format === 'excel') {
      const buffer = generateFestAccessXlsxBuffer(data.items);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="festpass-fest-access-history-${timestamp}.xlsx"`
      );
      return res.send(buffer);
    }

    const buffer = generateFestAccessCsvBuffer(data.items);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="festpass-fest-access-history-${timestamp}.csv"`
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
