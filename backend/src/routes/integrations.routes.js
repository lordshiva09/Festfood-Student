const express = require('express');
const crypto = require('crypto');
const env = require('../config/env');
const { ingestGoogleFormWebhook } = require('../services/googleSheetSync.service');

const router = express.Router();

function verifyWebhookSecret(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

router.post('/google-form/webhook', async (req, res, next) => {
  try {
    const providedSecret = req.headers['x-webhook-secret'] || req.query.secret || '';
    if (!verifyWebhookSecret(providedSecret, env.googleWebhookSecret)) {
      return res.status(401).json({ error: 'Unauthorized webhook secret.' });
    }

    const result = await ingestGoogleFormWebhook(req.body);
    return res.status(result.status === 'imported' ? 201 : 200).json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
