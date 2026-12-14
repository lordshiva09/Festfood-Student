const express = require('express');
const { query } = require('../config/db');
const { hashToken, decryptSecret } = require('../utils/crypto');
const { resetExpiredDailyQrCodes } = require('../services/qr.service');

const router = express.Router();

router.get('/:token', async (req, res, next) => {
  try {
    const rawToken = String(req.params.token || '').trim();
    if (rawToken.length < 24 || rawToken.length > 256) {
      return res.status(404).json({ error: 'Invalid verification link.' });
    }

    await resetExpiredDailyQrCodes();

    const tokenHash = hashToken(rawToken);
    const result = await query(
      `SELECT
         evt.id AS token_id,
         evt.expires_at,
         evt.is_revoked,
         r.id AS registration_id,
         r.registration_code,
         r.college_name,
         r.department,
         r.year_of_study,
         r.course,
         r.roll_number,
         r.registration_type,
         r.team_name,
         r.events,
         r.photo_path,
         r.status AS registration_status,
         r.approved_at,
         u.full_name,
         u.email,
         u.mobile_number,
         q.id AS qr_code_id,
         q.token_ciphertext,
         q.scan_count,
         q.max_scans,
         q.is_active AS qr_is_active,
         q.status AS qr_status,
         q.last_scanned_at,
         q.exhausted_at
       FROM email_verification_tokens evt
       JOIN registrations r ON r.id = evt.registration_id
       JOIN users u ON u.id = r.user_id
       LEFT JOIN qr_codes q ON q.registration_id = r.id
       WHERE evt.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Invalid or unknown verification link.' });
    }

    const row = result.rows[0];

    if (row.is_revoked) {
      return res.status(403).json({ error: 'This verification link has been superseded or revoked.' });
    }

    if (new Date(row.expires_at) <= new Date()) {
      return res.status(410).json({
        error: 'This verification link has expired. Please ask the FestPass admin to resend your link.',
      });
    }

    if (row.registration_status !== 'APPROVED') {
      return res.status(403).json({ error: 'This registration is not approved.' });
    }

    await query(
      `UPDATE email_verification_tokens
       SET access_count = access_count + 1, last_accessed_at = NOW()
       WHERE id = $1`,
      [row.token_id]
    );

    const scanHistoryRes = await query(
      `SELECT id, scan_number, scanned_at, scanner_username
       FROM scan_logs
       WHERE registration_id = $1 AND scan_result = 'SUCCESS'
       ORDER BY scanned_at DESC, scan_number DESC`,
      [row.registration_id]
    );

    const scanCount = Number(row.scan_count ?? 0);
    const maxScans = Number(row.max_scans ?? 3);
    const remainingScans = Math.max(maxScans - scanCount, 0);
    const isQrActive = Boolean(row.qr_is_active) && row.qr_status === 'ACTIVE' && remainingScans > 0;

    let qrPayload = null;
    if (isQrActive && row.token_ciphertext) {
      qrPayload = decryptSecret(row.token_ciphertext);
    }

    return res.json({
      verified: true,
      expiresAt: row.expires_at,
      student: {
        fullName: row.full_name,
        registrationCode: row.registration_code,
        course: row.course,
        department: row.department,
        yearOfStudy: row.year_of_study,
        rollNumber: row.roll_number,
        email: row.email,
        phone: row.mobile_number,
        collegeName: row.college_name,
        registrationType: row.registration_type,
        teamName: row.team_name,
        events: row.events,
        photoPath: row.photo_path,
        approvedAt: row.approved_at,
        foodCollectionEligible: true,
      },
      foodQr: {
        qrPayload,
        status: row.qr_status || 'ACTIVE',
        isActive: isQrActive,
        scanCount,
        maxScans,
        remainingScans,
        lastScannedAt: row.last_scanned_at,
        exhaustedAt: row.exhausted_at,
        redemptions: scanHistoryRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
