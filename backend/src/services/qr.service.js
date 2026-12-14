const { withTransaction, query } = require('../config/db');
const { hashToken, maskTokenRef } = require('../utils/crypto');

const QR_FORMAT_REGEX = /^FPQR1_[A-Za-z0-9_-]{32,128}$/;
const QR_DAILY_RESET_TIMEZONE = process.env.QR_RESET_TIMEZONE || 'Asia/Kolkata';

async function resetExpiredDailyQrCodes(dbClient = null, registrationId = null) {
  const exec = dbClient ? (text, params) => dbClient.query(text, params) : query;
  const params = [QR_DAILY_RESET_TIMEZONE];
  const regFilter = registrationId ? 'AND registration_id = $2' : '';
  if (registrationId) {
    params.push(registrationId);
  }

  await exec(
    `UPDATE qr_codes
     SET scan_count = 0,
         is_active = TRUE,
         status = 'ACTIVE',
         exhausted_at = NULL,
         updated_at = NOW()
     WHERE status != 'REVOKED'
       AND (scan_count > 0 OR is_active = FALSE OR status = 'EXHAUSTED')
       AND last_scanned_at IS NOT NULL
       AND (last_scanned_at AT TIME ZONE $1)::date < (NOW() AT TIME ZONE $1)::date
       ${regFilter}`,
    params
  );
}

async function insertScanLog(client, payload) {
  await client.query(
    `INSERT INTO scan_logs (
       qr_code_id, registration_id, registration_code, student_name, qr_token_ref,
       scanner_user_id, scanner_username, device_info, ip_address, idempotency_key,
       scan_result, reason, scan_number
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      payload.qrCodeId || null,
      payload.registrationId || null,
      payload.registrationCode || null,
      payload.studentName || null,
      payload.qrTokenRef,
      payload.scannerUserId || null,
      payload.scannerUsername || null,
      payload.deviceInfo || null,
      payload.ipAddress || null,
      payload.idempotencyKey || null,
      payload.scanResult,
      payload.reason || null,
      payload.scanNumber ?? null,
    ]
  );
}

async function verifyAndConsumeFoodQr({
  rawQrToken,
  scannerUser,
  deviceInfo = '',
  ipAddress = null,
  idempotencyKey = null,
}) {
  const token = String(rawQrToken || '').trim();
  const tokenHash = hashToken(token);
  const qrTokenRef = maskTokenRef(token);

  return withTransaction(async (client) => {
    if (!QR_FORMAT_REGEX.test(token)) {
      await insertScanLog(client, {
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        scanResult: 'INVALID',
        reason: 'Non-FestPass or malformed QR payload',
      });

      return {
        httpStatus: 400,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'This QR code was not issued by FestPass.',
        scanNumber: null,
        maxScans: 3,
        remainingScans: null,
        student: null,
      };
    }

    const rowRes = await client.query(
      `SELECT
         q.id AS qr_code_id,
         q.registration_id,
         q.scan_count,
         q.max_scans,
         q.is_active,
         q.status AS qr_status,
         (q.last_scanned_at IS NOT NULL
          AND (q.last_scanned_at AT TIME ZONE $2)::date < (NOW() AT TIME ZONE $2)::date) AS needs_daily_reset,
         r.registration_code,
         r.status AS registration_status,
         r.college_name,
         r.course,
         r.department,
         u.full_name AS student_name
       FROM qr_codes q
       JOIN registrations r ON r.id = q.registration_id
       JOIN users u ON u.id = r.user_id
       WHERE q.token_hash = $1
       FOR UPDATE OF q`,
      [tokenHash, QR_DAILY_RESET_TIMEZONE]
    );

    if (rowRes.rowCount === 0) {
      await insertScanLog(client, {
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        scanResult: 'INVALID',
        reason: 'QR token not found in database',
      });

      return {
        httpStatus: 404,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Unrecognized or counterfeit QR code.',
        scanNumber: null,
        maxScans: 3,
        remainingScans: null,
        student: null,
      };
    }

    const row = rowRes.rows[0];
    const studentInfo = {
      fullName: row.student_name,
      registrationCode: row.registration_code,
      collegeName: row.college_name,
      course: row.course,
      department: row.department,
    };

    if (row.registration_status !== 'APPROVED') {
      await insertScanLog(client, {
        qrCodeId: row.qr_code_id,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        studentName: row.student_name,
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        scanResult: 'INVALID',
        reason: `Registration status is ${row.registration_status}`,
      });

      return {
        httpStatus: 403,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Student registration is not approved.',
        scanNumber: null,
        maxScans: row.max_scans,
        remainingScans: null,
        student: null,
      };
    }

    if (
      row.qr_status !== 'REVOKED' &&
      row.needs_daily_reset &&
      (row.scan_count > 0 || !row.is_active || row.qr_status === 'EXHAUSTED')
    ) {
      await resetExpiredDailyQrCodes(client, row.registration_id);
      row.scan_count = 0;
      row.is_active = true;
      row.qr_status = 'ACTIVE';
    }

    if (row.qr_status === 'REVOKED') {
      await insertScanLog(client, {
        qrCodeId: row.qr_code_id,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        studentName: row.student_name,
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        scanResult: 'INVALID',
        reason: 'QR code was revoked by admin',
      });

      return {
        httpStatus: 403,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'This QR code has been revoked.',
        scanNumber: null,
        maxScans: row.max_scans,
        remainingScans: null,
        student: null,
      };
    }

    // Prevent duplicate consumption on network retries with identical idempotencyKey
    if (idempotencyKey) {
      const priorSuccess = await client.query(
        `SELECT scan_number
         FROM scan_logs
         WHERE qr_code_id = $1 AND idempotency_key = $2 AND scan_result = 'SUCCESS'
         LIMIT 1`,
        [row.qr_code_id, idempotencyKey]
      );
      if (priorSuccess.rowCount > 0) {
        const recordedScan = priorSuccess.rows[0].scan_number;
        return {
          httpStatus: 200,
          outcome: 'SUCCESS',
          duplicatePrevented: true,
          message: 'FOOD COLLECTION VERIFIED',
          scanNumber: recordedScan,
          maxScans: row.max_scans,
          remainingScans: Math.max(row.max_scans - row.scan_count, 0),
          isExhausted: !row.is_active || row.scan_count >= row.max_scans,
          student: studentInfo,
        };
      }
    }

    if (!row.is_active || row.qr_status === 'EXHAUSTED' || row.scan_count >= row.max_scans) {
      await insertScanLog(client, {
        qrCodeId: row.qr_code_id,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        studentName: row.student_name,
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        scanResult: 'LIMIT_REACHED',
        reason: 'QR code has reached today\'s 3-scan maximum limit',
        scanNumber: row.scan_count,
      });

      return {
        httpStatus: 409,
        outcome: 'LIMIT_REACHED',
        message: 'SCAN LIMIT REACHED',
        reason: 'This QR code has already been scanned 3 times today. It will reset automatically tomorrow.',
        scanNumber: row.scan_count,
        maxScans: row.max_scans,
        remainingScans: 0,
        isExhausted: true,
        student: studentInfo,
      };
    }

    const nextScanCount = row.scan_count + 1;
    const remainingScans = Math.max(row.max_scans - nextScanCount, 0);
    const isNowExhausted = nextScanCount >= row.max_scans;

    await client.query(
      `UPDATE qr_codes
       SET scan_count = $1,
           is_active = $2,
           status = $3,
           last_scanned_at = NOW(),
           exhausted_at = CASE WHEN $2 = FALSE THEN NOW() ELSE exhausted_at END,
           updated_at = NOW()
       WHERE id = $4`,
      [
        nextScanCount,
        !isNowExhausted,
        isNowExhausted ? 'EXHAUSTED' : 'ACTIVE',
        row.qr_code_id,
      ]
    );

    await insertScanLog(client, {
      qrCodeId: row.qr_code_id,
      registrationId: row.registration_id,
      registrationCode: row.registration_code,
      studentName: row.student_name,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      deviceInfo,
      ipAddress,
      idempotencyKey,
      scanResult: 'SUCCESS',
      reason: isNowExhausted
        ? 'Scan 3/3 completed for today; QR resets automatically on next date'
        : `Scan ${nextScanCount}/${row.max_scans} completed`,
      scanNumber: nextScanCount,
    });

    return {
      httpStatus: 200,
      outcome: 'SUCCESS',
      message: isNowExhausted
        ? 'FOOD COLLECTION VERIFIED (FINAL SCAN 3/3)'
        : 'FOOD COLLECTION VERIFIED',
      scanNumber: nextScanCount,
      maxScans: row.max_scans,
      remainingScans,
      isExhausted: isNowExhausted,
      student: studentInfo,
    };
  });
}

async function listScanLogs({
  result = 'ALL',
  search = '',
  dateFrom = '',
  dateTo = '',
  scannerId = '',
  page = 1,
  limit = 50,
}) {
  const conditions = [];
  const params = [];

  if (result && result !== 'ALL') {
    params.push(result.toUpperCase());
    conditions.push(`s.scan_result = $${params.length}`);
  }

  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(`(s.registration_code ILIKE ${p} OR s.student_name ILIKE ${p} OR s.qr_token_ref ILIKE ${p})`);
  }

  if (dateFrom) {
    params.push(dateFrom);
    conditions.push(`s.scanned_at >= $${params.length}::date`);
  }

  if (dateTo) {
    params.push(dateTo);
    conditions.push(`s.scanned_at < ($${params.length}::date + INTERVAL '1 day')`);
  }

  if (scannerId) {
    params.push(scannerId);
    conditions.push(`s.scanner_user_id = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const countRes = await query(
    `SELECT COUNT(*)::int AS total FROM scan_logs s ${whereClause}`,
    params
  );

  const listParams = [...params, safeLimit, offset];
  const rowsRes = await query(
    `SELECT
       s.id,
       s.registration_id,
       s.registration_code,
       s.student_name,
       s.qr_token_ref,
       s.scanner_user_id,
       s.scanner_username,
       su.full_name AS scanner_full_name,
       su.counter_name,
       s.device_info,
       s.scan_result,
       s.reason,
       s.scan_number,
       s.scanned_at
     FROM scan_logs s
     LEFT JOIN scanner_users su ON su.id = s.scanner_user_id
     ${whereClause}
     ORDER BY s.scanned_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rowsRes.rows,
    total: countRes.rows[0].total,
    page: safePage,
    limit: safeLimit,
  };
}

async function insertFestAccessLog(client, payload) {
  const res = await client.query(
    `INSERT INTO fest_access_logs (
       qr_code_id, registration_id, registration_code, student_name, college_name, course,
       qr_token_ref, scanner_user_id, scanner_username, device_info, ip_address,
       access_result, reason
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id, accessed_at`,
    [
      payload.qrCodeId || null,
      payload.registrationId || null,
      payload.registrationCode || null,
      payload.studentName || null,
      payload.collegeName || null,
      payload.course || null,
      payload.qrTokenRef,
      payload.scannerUserId || null,
      payload.scannerUsername || null,
      payload.deviceInfo || null,
      payload.ipAddress || null,
      payload.accessResult,
      payload.reason || null,
    ]
  );
  return res.rows[0];
}

async function inspectFestAccessQr({
  rawQrToken,
  scannerUser,
  deviceInfo = '',
  ipAddress = null,
}) {
  const token = String(rawQrToken || '').trim();
  const tokenHash = hashToken(token);
  const qrTokenRef = maskTokenRef(token);

  if (!QR_FORMAT_REGEX.test(token)) {
    await insertFestAccessLog(
      { query },
      {
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'INVALID',
        reason: 'Non-FestPass or malformed QR payload',
      }
    );
    return {
      httpStatus: 400,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'This QR code was not issued by FestPass.',
      student: null,
    };
  }

  const rowRes = await query(
    `SELECT
       q.id AS qr_code_id,
       q.registration_id,
       q.scan_count,
       q.max_scans,
       q.status AS qr_status,
       q.fest_access_granted,
       q.fest_access_at,
       r.registration_code,
       r.status AS registration_status,
       r.college_name,
       r.course,
       r.department,
       r.events,
       u.full_name AS student_name
     FROM qr_codes q
     JOIN registrations r ON r.id = q.registration_id
     JOIN users u ON u.id = r.user_id
     WHERE q.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );

  if (rowRes.rowCount === 0) {
    await insertFestAccessLog(
      { query },
      {
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'INVALID',
        reason: 'QR token not found in database',
      }
    );
    return {
      httpStatus: 404,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Unrecognized or counterfeit QR code.',
      student: null,
    };
  }

  const row = rowRes.rows[0];
  if (row.registration_status !== 'APPROVED' || row.qr_status === 'REVOKED') {
    await insertFestAccessLog(
      { query },
      {
        qrCodeId: row.qr_code_id,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        studentName: row.student_name,
        collegeName: row.college_name,
        course: row.course,
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'INVALID',
        reason:
          row.qr_status === 'REVOKED'
            ? 'QR code was revoked by admin'
            : `Registration status is ${row.registration_status}`,
      }
    );
    return {
      httpStatus: 403,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Student pass is not approved or has been revoked.',
      student: null,
    };
  }

  const student = {
    fullName: row.student_name,
    registrationCode: row.registration_code,
    collegeName: row.college_name,
    course: row.course,
    department: row.department,
    events: row.events,
  };

  if (row.fest_access_granted) {
    return {
      httpStatus: 200,
      outcome: 'ALREADY_ACCESSED',
      message: 'ALREADY ACCESSED',
      reason: 'This student has already used their 1 Fest Access.',
      festAccessGranted: true,
      previouslyAccessedAt: row.fest_access_at,
      student,
    };
  }

  return {
    httpStatus: 200,
    outcome: 'READY_FOR_ACCESS',
    message: 'VERIFIED FESTPASS STUDENT',
    reason: 'Ready to grant 1 Fest Access.',
    festAccessGranted: false,
    qrToken: token,
    student,
  };
}

async function grantFestAccessQr({
  rawQrToken,
  scannerUser,
  deviceInfo = '',
  ipAddress = null,
}) {
  const token = String(rawQrToken || '').trim();
  const tokenHash = hashToken(token);
  const qrTokenRef = maskTokenRef(token);

  return withTransaction(async (client) => {
    if (!QR_FORMAT_REGEX.test(token)) {
      await insertFestAccessLog(client, {
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'INVALID',
        reason: 'Non-FestPass or malformed QR payload',
      });
      return {
        httpStatus: 400,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'This QR code was not issued by FestPass.',
        student: null,
      };
    }

    const rowRes = await client.query(
      `SELECT
         q.id AS qr_code_id,
         q.registration_id,
         q.status AS qr_status,
         q.fest_access_granted,
         q.fest_access_at,
         r.registration_code,
         r.status AS registration_status,
         r.college_name,
         r.course,
         r.department,
         u.full_name AS student_name
       FROM qr_codes q
       JOIN registrations r ON r.id = q.registration_id
       JOIN users u ON u.id = r.user_id
       WHERE q.token_hash = $1
       FOR UPDATE OF q`,
      [tokenHash]
    );

    if (rowRes.rowCount === 0) {
      await insertFestAccessLog(client, {
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'INVALID',
        reason: 'QR token not found in database',
      });
      return {
        httpStatus: 404,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Unrecognized or counterfeit QR code.',
        student: null,
      };
    }

    const row = rowRes.rows[0];
    const student = {
      fullName: row.student_name,
      registrationCode: row.registration_code,
      collegeName: row.college_name,
      course: row.course,
      department: row.department,
    };

    if (row.registration_status !== 'APPROVED' || row.qr_status === 'REVOKED') {
      await insertFestAccessLog(client, {
        qrCodeId: row.qr_code_id,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        studentName: row.student_name,
        collegeName: row.college_name,
        course: row.course,
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'INVALID',
        reason:
          row.qr_status === 'REVOKED'
            ? 'QR code was revoked by admin'
            : `Registration status is ${row.registration_status}`,
      });
      return {
        httpStatus: 403,
        outcome: 'INVALID',
        message: 'INVALID QR CODE',
        reason: 'Student pass is not approved or has been revoked.',
        student: null,
      };
    }

    if (row.fest_access_granted) {
      await insertFestAccessLog(client, {
        qrCodeId: row.qr_code_id,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        studentName: row.student_name,
        collegeName: row.college_name,
        course: row.course,
        qrTokenRef,
        scannerUserId: scannerUser.id,
        scannerUsername: scannerUser.username,
        deviceInfo,
        ipAddress,
        accessResult: 'ALREADY_ACCESSED',
        reason: '1 Fest Access already granted previously',
      });

      return {
        httpStatus: 409,
        outcome: 'ALREADY_ACCESSED',
        message: 'ALREADY ACCESSED',
        reason: '1 Fest Access has already been granted to this student.',
        festAccessGranted: true,
        previouslyAccessedAt: row.fest_access_at,
        student,
      };
    }

    const updateRes = await client.query(
      `UPDATE qr_codes
       SET fest_access_granted = TRUE,
           fest_access_at = NOW(),
           fest_access_by = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING fest_access_at`,
      [scannerUser.id, row.qr_code_id]
    );

    const logRow = await insertFestAccessLog(client, {
      qrCodeId: row.qr_code_id,
      registrationId: row.registration_id,
      registrationCode: row.registration_code,
      studentName: row.student_name,
      collegeName: row.college_name,
      course: row.course,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      deviceInfo,
      ipAddress,
      accessResult: 'ACCESS_GRANTED',
      reason: '1 Fest Access granted at entry',
    });

    return {
      httpStatus: 200,
      outcome: 'ACCESS_GRANTED',
      message: '1 FEST ACCESS GRANTED',
      reason: 'Student entry access recorded in Fest Access QR History.',
      festAccessGranted: true,
      accessedAt: logRow.accessed_at || updateRes.rows[0].fest_access_at,
      student,
    };
  });
}

async function listFestAccessLogs({
  result = 'ALL',
  search = '',
  dateFrom = '',
  dateTo = '',
  scannerId = '',
  page = 1,
  limit = 50,
}) {
  const conditions = [];
  const params = [];

  if (result && result !== 'ALL') {
    params.push(result.toUpperCase());
    conditions.push(`f.access_result = $${params.length}`);
  }

  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(f.registration_code ILIKE ${p} OR f.student_name ILIKE ${p} OR f.college_name ILIKE ${p})`
    );
  }

  if (dateFrom) {
    params.push(dateFrom);
    conditions.push(`f.accessed_at >= $${params.length}::date`);
  }

  if (dateTo) {
    params.push(dateTo);
    conditions.push(`f.accessed_at < ($${params.length}::date + INTERVAL '1 day')`);
  }

  if (scannerId) {
    params.push(scannerId);
    conditions.push(`f.scanner_user_id = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const [countRes, summaryRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM fest_access_logs f ${whereClause}`, params),
    query(`
      SELECT
        (SELECT COUNT(*)::int FROM fest_access_logs WHERE access_result = 'ACCESS_GRANTED') AS total_granted,
        (SELECT COUNT(*)::int FROM fest_access_logs WHERE access_result = 'ALREADY_ACCESSED') AS total_already_accessed,
        (SELECT COUNT(*)::int FROM fest_access_logs WHERE access_result = 'INVALID') AS total_invalid,
        (SELECT COUNT(*)::int FROM qr_codes WHERE fest_access_granted = FALSE AND status != 'REVOKED') AS total_pending_access
    `),
  ]);

  const listParams = [...params, safeLimit, offset];
  const rowsRes = await query(
    `SELECT
       f.id,
       f.registration_id,
       f.registration_code,
       f.student_name,
       f.college_name,
       f.course,
       f.qr_token_ref,
       f.scanner_user_id,
       f.scanner_username,
       su.full_name AS scanner_full_name,
       su.counter_name,
       f.device_info,
       f.access_result,
       f.reason,
       f.accessed_at
     FROM fest_access_logs f
     LEFT JOIN scanner_users su ON su.id = f.scanner_user_id
     ${whereClause}
     ORDER BY f.accessed_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rowsRes.rows,
    total: countRes.rows[0].total,
    page: safePage,
    limit: safeLimit,
    summary: summaryRes.rows[0],
  };
}

module.exports = {
  resetExpiredDailyQrCodes,
  verifyAndConsumeFoodQr,
  listScanLogs,
  inspectFestAccessQr,
  grantFestAccessQr,
  listFestAccessLogs,
};
