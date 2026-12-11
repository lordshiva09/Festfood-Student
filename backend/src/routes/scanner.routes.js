const express = require('express');
const { requireRole } = require('../middleware/auth');
const { scanSchema, formatZodError } = require('../middleware/validate');
const {
  verifyAndConsumeFoodQr,
  listScanLogs,
  inspectFestAccessQr,
  grantFestAccessQr,
  listFestAccessLogs,
} = require('../services/qr.service');

const router = express.Router();

router.use(requireRole('scanner'));

function getScannerDevice(req, parsedData) {
  return (
    parsedData.deviceInfo || req.headers['user-agent'] || 'FestPass Scanner App'
  ).slice(0, 300);
}

function getClientIp(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || null;
}

router.post('/scan', async (req, res, next) => {
  try {
    const parsed = scanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Malformed QR payload.',
        details: formatZodError(parsed.error),
      });
    }

    const result = await verifyAndConsumeFoodQr({
      rawQrToken: parsed.data.qrToken,
      scannerUser: req.user,
      deviceInfo: getScannerDevice(req, parsed.data),
      ipAddress: getClientIp(req),
      idempotencyKey: parsed.data.idempotencyKey || null,
    });

    const { httpStatus, ...payload } = result;
    return res.status(httpStatus).json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/fest-access/inspect', async (req, res, next) => {
  try {
    const parsed = scanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Malformed QR payload.',
        details: formatZodError(parsed.error),
      });
    }

    const result = await inspectFestAccessQr({
      rawQrToken: parsed.data.qrToken,
      scannerUser: req.user,
      deviceInfo: getScannerDevice(req, parsed.data),
      ipAddress: getClientIp(req),
    });

    const { httpStatus, ...payload } = result;
    return res.status(httpStatus).json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/fest-access/grant', async (req, res, next) => {
  try {
    const parsed = scanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Malformed QR payload.',
        details: formatZodError(parsed.error),
      });
    }

    const result = await grantFestAccessQr({
      rawQrToken: parsed.data.qrToken,
      scannerUser: req.user,
      deviceInfo: getScannerDevice(req, parsed.data),
      ipAddress: getClientIp(req),
    });

    const { httpStatus, ...payload } = result;
    return res.status(httpStatus).json(payload);
  } catch (err) {
    next(err);
  }
});

router.get('/history', async (req, res, next) => {
  try {
    const data = await listScanLogs({
      scannerId: req.user.id,
      page: req.query.page || 1,
      limit: req.query.limit || 25,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/fest-access/history', async (req, res, next) => {
  try {
    const data = await listFestAccessLogs({
      scannerId: req.user.id,
      page: req.query.page || 1,
      limit: req.query.limit || 25,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
