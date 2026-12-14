const env = require('../config/env');
const { withTransaction, query } = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const {
  generateSecureToken,
  hashToken,
  maskTokenRef,
  generateRegistrationCode,
  encryptSecret,
  decryptSecret,
} = require('../utils/crypto');
const { logAdminAction } = require('../utils/audit');
const { sendApprovalEmail, sendRejectionEmail } = require('./email.service');
const { resetExpiredDailyQrCodes } = require('./qr.service');

function buildFullName(firstName, lastName) {
  const first = String(firstName || '').trim();
  const last = String(lastName || '').trim();
  if (!last) return first;
  if (!first) return last;
  const lowerFirst = first.toLowerCase();
  const lowerLast = last.toLowerCase();
  if (lowerFirst === lowerLast || lowerFirst.endsWith(` ${lowerLast}`)) {
    return first;
  }
  return `${first} ${last}`;
}

async function generateUniqueRegistrationCode(client) {
  for (let i = 0; i < 10; i += 1) {
    const code = generateRegistrationCode(10);
    const existing = await client.query(
      'SELECT 1 FROM registrations WHERE registration_code = $1',
      [code]
    );
    if (existing.rowCount === 0) return code;
  }
  throw new AppError('Could not generate a unique registration code. Please try again.', 500);
}

function parseNumericSheetDateCandidates(rawTimestamp) {
  const match = String(rawTimestamp || '')
    .trim()
    .match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i
    );
  if (!match) return null;

  const first = Number(match[1]);
  const second = Number(match[2]);
  const year = Number(match[3]);
  let hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const secondPart = match[6] !== undefined ? Number(match[6]) : 0;
  const ampm = match[7]?.toUpperCase();

  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;

  const pairs = [];
  if (first > 12 && second <= 12) pairs.push([second, first]);
  else if (second > 12 && first <= 12) pairs.push([first, second]);
  else {
    pairs.push([first, second]);
    if (first !== second) pairs.push([second, first]);
  }

  const timestamps = [];
  for (const [month, day] of pairs) {
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;
    const d = new Date(year, month - 1, day, hour, minute, secondPart);
    if (d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) {
      timestamps.push(d.getTime());
    }
  }
  return timestamps;
}

function isSubmissionUnambiguouslyAfter(rawTimestamp, suppressedAt) {
  const suppressedMs = new Date(suppressedAt).getTime();
  if (!Number.isFinite(suppressedMs)) return false;

  const trimmed = String(rawTimestamp || '').trim();
  if (!trimmed) return false;

  const slashCandidates = parseNumericSheetDateCandidates(trimmed);
  if (slashCandidates) {
    return (
      slashCandidates.length > 0 &&
      slashCandidates.every((ms) => ms > suppressedMs + 60 * 1000)
    );
  }

  const parsedMs = Date.parse(trimmed);
  return Number.isFinite(parsedMs) && parsedMs > suppressedMs + 60 * 1000;
}

async function recordSuppressedSubmissions(client, deletedRows) {
  for (const row of deletedRows) {
    const email = String(row.email || '').trim().toLowerCase();
    const isSheetRow =
      Boolean(row.external_submission_id) ||
      row.source === 'GOOGLE_SHEET_SYNC' ||
      row.source === 'GOOGLE_FORM_WEBHOOK';

    if (!isSheetRow || !email) continue;

    if (row.external_submission_id) {
      await client.query(
        `INSERT INTO suppressed_sheet_submissions (external_submission_id, email, source, suppressed_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (external_submission_id) DO UPDATE
           SET email = EXCLUDED.email,
               source = EXCLUDED.source,
               suppressed_at = NOW()`,
        [row.external_submission_id, email, row.source || null]
      );
    } else {
      await client.query(
        `INSERT INTO suppressed_sheet_submissions (external_submission_id, email, source, suppressed_at)
         VALUES (NULL, $1, $2, NOW())`,
        [email, row.source || null]
      );
    }
  }
}

async function cleanupOrphanUsers(client, userIds) {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
  if (uniqueIds.length === 0) return;
  await client.query(
    `DELETE FROM users u
     WHERE u.id = ANY($1::uuid[])
       AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.user_id = u.id)`,
    [uniqueIds]
  );
}

async function createRegistration(
  data,
  photoPath = null,
  { source = 'WEBSITE', externalSubmissionId = null, rawTimestamp = null } = {}
) {
  const normalizedEmail = data.email.trim().toLowerCase();
  const fullName = buildFullName(data.firstName, data.lastName);
  const isSheetImport = source === 'GOOGLE_SHEET_SYNC' || source === 'GOOGLE_FORM_WEBHOOK';

  return withTransaction(async (client) => {
    if (isSheetImport && externalSubmissionId) {
      const suppressedExt = await client.query(
        `SELECT id FROM suppressed_sheet_submissions WHERE external_submission_id = $1 LIMIT 1`,
        [externalSubmissionId]
      );
      if (suppressedExt.rowCount > 0) {
        throw new AppError(
          `Google Sheet submission (${normalizedEmail}) was deleted in FestPass and stays hidden.`,
          409
        );
      }
    }

    if (isSheetImport) {
      const suppressedEmail = await client.query(
        `SELECT suppressed_at
         FROM suppressed_sheet_submissions
         WHERE email = $1
         ORDER BY suppressed_at DESC
         LIMIT 1`,
        [normalizedEmail]
      );
      if (
        suppressedEmail.rowCount > 0 &&
        !isSubmissionUnambiguouslyAfter(rawTimestamp, suppressedEmail.rows[0].suppressed_at)
      ) {
        throw new AppError(
          `Submission for ${normalizedEmail} was deleted in FestPass and will not re-import automatically.`,
          409
        );
      }
    }

    if (externalSubmissionId) {
      const existingExt = await client.query(
        `SELECT id, registration_code, status FROM registrations WHERE external_submission_id = $1 LIMIT 1`,
        [externalSubmissionId]
      );
      if (existingExt.rowCount > 0) {
        const existing = existingExt.rows[0];
        throw new AppError(
          `Google Form submission already synced (${existing.registration_code} · ${existing.status}).`,
          409
        );
      }
    }

    const existingReg = await client.query(
      `SELECT r.id, r.status, r.registration_code
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       WHERE u.email = $1 AND r.status IN ('PENDING', 'APPROVED')
       LIMIT 1`,
      [normalizedEmail]
    );

    if (existingReg.rowCount > 0) {
      const existing = existingReg.rows[0];
      throw new AppError(
        `A registration for ${normalizedEmail} already exists (${existing.registration_code} · ${existing.status}).`,
        409
      );
    }

    const userRes = await client.query(
      `INSERT INTO users (first_name, last_name, full_name, email, mobile_number, whatsapp_number, address_location)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (email) DO UPDATE
         SET first_name = EXCLUDED.first_name,
             last_name = EXCLUDED.last_name,
             full_name = EXCLUDED.full_name,
             mobile_number = EXCLUDED.mobile_number,
             whatsapp_number = EXCLUDED.whatsapp_number,
             address_location = EXCLUDED.address_location,
             updated_at = NOW()
       RETURNING id`,
      [
        data.firstName,
        data.lastName,
        fullName,
        normalizedEmail,
        data.mobileNumber,
        data.whatsappNumber,
        data.addressLocation,
      ]
    );

    const userId = userRes.rows[0].id;
    const registrationCode = await generateUniqueRegistrationCode(client);

    const regRes = await client.query(
      `INSERT INTO registrations (
         registration_code, user_id, college_name, department, year_of_study, course,
         roll_number, registration_type, team_name, events, other_event_note, photo_path,
         source, external_submission_id, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'PENDING')
       RETURNING id, registration_code, source, status, created_at`,
      [
        registrationCode,
        userId,
        data.collegeName,
        data.department,
        data.yearOfStudy,
        data.course,
        data.rollNumber,
        data.registrationType,
        data.registrationType === 'Team' ? data.teamName || null : null,
        data.events,
        data.events.includes('Others') ? data.otherEventNote || null : null,
        photoPath,
        source,
        externalSubmissionId,
      ]
    );

    const reg = regRes.rows[0];
    return {
      id: reg.id,
      registrationCode: reg.registration_code,
      fullName,
      email: normalizedEmail,
      source: reg.source,
      status: reg.status,
      createdAt: reg.created_at,
      message: 'Your registration has been submitted successfully. Your details are pending verification.',
    };
  });
}

async function getDashboardStats({ resetStale = true } = {}) {
  if (resetStale) {
    await resetExpiredDailyQrCodes();
  }
  const statsRes = await query(`
    SELECT
      (SELECT COUNT(*)::int FROM registrations) AS total_registrations,
      (SELECT COUNT(*)::int FROM registrations WHERE status = 'PENDING') AS pending_registrations,
      (SELECT COUNT(*)::int FROM registrations WHERE status = 'APPROVED') AS approved_registrations,
      (SELECT COUNT(*)::int FROM registrations WHERE status = 'REJECTED') AS rejected_registrations,
      (SELECT COALESCE(SUM(scan_count), 0)::int FROM qr_codes) AS total_successful_collections,
      (SELECT COALESCE(SUM(GREATEST(max_scans - scan_count, 0)), 0)::int FROM qr_codes WHERE status != 'REVOKED') AS total_remaining_collections,
      (SELECT COUNT(*)::int FROM scan_logs WHERE scan_result = 'INVALID') AS total_invalid_scans,
      (SELECT COUNT(*)::int FROM scan_logs WHERE scan_result = 'LIMIT_REACHED') AS total_limit_reached_scans,
      (SELECT COUNT(*)::int FROM qr_codes WHERE fest_access_granted = TRUE) AS total_fest_access_granted
  `);
  return statsRes.rows[0];
}

async function listRegistrations({ status = 'ALL', search = '', page = 1, limit = 25 }) {
  await resetExpiredDailyQrCodes();
  const conditions = [];
  const params = [];

  if (status && status !== 'ALL') {
    params.push(status.toUpperCase());
    conditions.push(`r.status = $${params.length}`);
  }

  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(`(
      u.full_name ILIKE ${p}
      OR r.registration_code ILIKE ${p}
      OR u.email ILIKE ${p}
      OR u.mobile_number ILIKE ${p}
      OR u.whatsapp_number ILIKE ${p}
      OR r.roll_number ILIKE ${p}
    )`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const countRes = await query(
    `SELECT COUNT(*)::int AS total
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     ${whereClause}`,
    params
  );

  const listParams = [...params, safeLimit, offset];
  const rowsRes = await query(
    `SELECT
       r.id,
       r.registration_code,
       r.college_name,
       r.department,
       r.year_of_study,
       r.course,
       r.roll_number,
       r.registration_type,
       r.team_name,
       r.events,
       r.other_event_note,
       r.photo_path,
       r.source,
       r.status,
       r.rejection_reason,
       r.approved_at,
       r.rejected_at,
       r.created_at,
       r.updated_at,
       u.id AS user_id,
       u.first_name,
       u.last_name,
       u.full_name,
       u.email,
       u.mobile_number,
       u.whatsapp_number,
       u.address_location,
       q.id AS qr_code_id,
       q.scan_count,
       q.max_scans,
       q.is_active AS qr_is_active,
       q.status AS qr_status,
       q.token_preview,
       q.fest_access_granted,
       q.fest_access_at
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN qr_codes q ON q.registration_id = r.id
     ${whereClause}
     ORDER BY r.created_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  const stats = await getDashboardStats({ resetStale: false });

  return {
    items: rowsRes.rows,
    total: countRes.rows[0].total,
    page: safePage,
    limit: safeLimit,
    stats,
  };
}

async function getRegistrationDetails(id) {
  await resetExpiredDailyQrCodes(null, id);
  const res = await query(
    `SELECT
       r.*,
       u.first_name,
       u.last_name,
       u.full_name,
       u.email,
       u.mobile_number,
       u.whatsapp_number,
       u.address_location,
       q.id AS qr_code_id,
       q.token_preview,
       q.token_ciphertext,
       q.scan_count,
       q.max_scans,
       q.is_active AS qr_is_active,
       q.status AS qr_status,
       q.last_scanned_at,
       q.exhausted_at,
       q.fest_access_granted,
       q.fest_access_at,
       q.created_at AS qr_created_at
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN qr_codes q ON q.registration_id = r.id
     WHERE r.id = $1`,
    [id]
  );

  if (res.rowCount === 0) {
    throw new AppError('Registration not found.', 404);
  }

  const { token_ciphertext: tokenCiphertext, ...regWithoutCiphertext } = res.rows[0];
  let qrPayload = null;
  if (tokenCiphertext) {
    try {
      qrPayload = decryptSecret(tokenCiphertext);
    } catch (_) {
      qrPayload = null;
    }
  }
  const registration = {
    ...regWithoutCiphertext,
    qr_payload: qrPayload,
  };

  const [scanLogsRes, festAccessLogsRes, emailLogsRes] = await Promise.all([
    query(
      `SELECT id, qr_token_ref, scanner_user_id, scanner_username, device_info, scan_result, reason, scan_number, scanned_at
       FROM scan_logs
       WHERE registration_id = $1
       ORDER BY scanned_at DESC`,
      [id]
    ),
    query(
      `SELECT id, qr_token_ref, scanner_user_id, scanner_username, device_info, access_result, reason, accessed_at
       FROM fest_access_logs
       WHERE registration_id = $1
       ORDER BY accessed_at DESC`,
      [id]
    ),
    query(
      `SELECT id, recipient_email, subject, provider, delivery_status, verification_url_preview, error_message, sent_at
       FROM email_logs
       WHERE registration_id = $1
       ORDER BY sent_at DESC`,
      [id]
    ),
  ]);

  return {
    registration,
    scanLogs: scanLogsRes.rows,
    festAccessLogs: festAccessLogsRes.rows,
    emailLogs: emailLogsRes.rows,
  };
}

async function updateRegistration(id, updates, adminUser, ipAddress) {
  return withTransaction(async (client) => {
    const currentRes = await client.query(
      `SELECT r.*, u.first_name, u.last_name, u.email, u.mobile_number, u.whatsapp_number, u.address_location
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [id]
    );

    if (currentRes.rowCount === 0) {
      throw new AppError('Registration not found.', 404);
    }

    const current = currentRes.rows[0];
    const nextFirstName = updates.firstName ?? current.first_name;
    const nextLastName = updates.lastName ?? current.last_name;
    const nextFullName = buildFullName(nextFirstName, nextLastName);
    const nextEmail = (updates.email ?? current.email).trim().toLowerCase();

    if (nextEmail !== current.email) {
      const emailConflict = await client.query(
        'SELECT 1 FROM users WHERE email = $1 AND id != $2',
        [nextEmail, current.user_id]
      );
      if (emailConflict.rowCount > 0) {
        throw new AppError('Another user already uses that email address.', 409);
      }
    }

    await client.query(
      `UPDATE users
       SET first_name = $1,
           last_name = $2,
           full_name = $3,
           email = $4,
           mobile_number = $5,
           whatsapp_number = $6,
           address_location = $7,
           updated_at = NOW()
       WHERE id = $8`,
      [
        nextFirstName,
        nextLastName,
        nextFullName,
        nextEmail,
        updates.mobileNumber ?? current.mobile_number,
        updates.whatsappNumber ?? current.whatsapp_number,
        updates.addressLocation ?? current.address_location,
        current.user_id,
      ]
    );

    const nextRegType = updates.registrationType ?? current.registration_type;
    const nextEvents = updates.events ?? current.events;

    await client.query(
      `UPDATE registrations
       SET college_name = $1,
           department = $2,
           year_of_study = $3,
           course = $4,
           roll_number = $5,
           registration_type = $6,
           team_name = $7,
           events = $8,
           other_event_note = $9,
           updated_at = NOW()
       WHERE id = $10`,
      [
        updates.collegeName ?? current.college_name,
        updates.department ?? current.department,
        updates.yearOfStudy ?? current.year_of_study,
        updates.course ?? current.course,
        updates.rollNumber ?? current.roll_number,
        nextRegType,
        nextRegType === 'Team' ? updates.teamName ?? current.team_name : null,
        nextEvents,
        nextEvents.includes('Others') ? updates.otherEventNote ?? current.other_event_note : null,
        id,
      ]
    );

    await logAdminAction(client, {
      adminUser,
      action: 'EDIT_REGISTRATION',
      targetType: 'registration',
      targetId: current.registration_code,
      details: { registrationId: id, updatedFields: Object.keys(updates) },
      ipAddress,
    });

    return { updated: true };
  });
}

async function issueVerificationToken(client, registrationId) {
  await client.query(
    `UPDATE email_verification_tokens
     SET is_revoked = TRUE
     WHERE registration_id = $1 AND is_revoked = FALSE`,
    [registrationId]
  );

  const rawVerifyToken = generateSecureToken('FPV1');
  const verifyTokenHash = hashToken(rawVerifyToken);
  const expiresAt = new Date(Date.now() + env.verificationTokenTtlHours * 60 * 60 * 1000);

  await client.query(
    `INSERT INTO email_verification_tokens (registration_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [registrationId, verifyTokenHash, expiresAt]
  );

  return { rawVerifyToken, expiresAt };
}

async function approveRegistration(id, adminUser, ipAddress, frontendBaseUrl = env.frontendUrl) {
  const txResult = await withTransaction(async (client) => {
    const regRes = await client.query(
      `SELECT r.*, u.full_name, u.email
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [id]
    );

    if (regRes.rowCount === 0) {
      throw new AppError('Registration not found.', 404);
    }

    const reg = regRes.rows[0];
    if (reg.status === 'APPROVED') {
      throw new AppError('This registration is already approved.', 409);
    }

    const existingQr = await client.query('SELECT id FROM qr_codes WHERE registration_id = $1', [id]);
    if (existingQr.rowCount > 0) {
      throw new AppError('A QR code already exists for this registration.', 409);
    }

    const rawQrToken = generateSecureToken('FPQR1');
    const qrTokenHash = hashToken(rawQrToken);
    const qrCiphertext = encryptSecret(rawQrToken);
    const tokenPreview = `${rawQrToken.slice(0, 12)}...${maskTokenRef(rawQrToken).slice(-6)}`;

    await client.query(
      `INSERT INTO qr_codes (registration_id, token_hash, token_ciphertext, token_preview, scan_count, max_scans, is_active, status)
       VALUES ($1, $2, $3, $4, 0, $5, TRUE, 'ACTIVE')`,
      [id, qrTokenHash, qrCiphertext, tokenPreview, env.maxFoodScans]
    );

    const { rawVerifyToken, expiresAt } = await issueVerificationToken(client, id);

    await client.query(
      `UPDATE registrations
       SET status = 'APPROVED',
           rejection_reason = NULL,
           rejected_by = NULL,
           rejected_at = NULL,
           approved_by = $1,
           approved_at = NOW(),
           updated_at = NOW()
       WHERE id = $2`,
      [adminUser.id, id]
    );

    await logAdminAction(client, {
      adminUser,
      action: 'APPROVE_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, email: reg.email, verificationExpiresAt: expiresAt },
      ipAddress,
    });

    return {
      registrationId: id,
      registrationCode: reg.registration_code,
      studentName: reg.full_name,
      email: reg.email,
      verificationUrl: `${(frontendBaseUrl || env.frontendUrl).replace(/\/+$/, '')}/verify/${rawVerifyToken}`,
      verificationExpiresAt: expiresAt,
    };
  });

  const emailDelivery = await sendApprovalEmail({
    registrationId: txResult.registrationId,
    to: txResult.email,
    studentName: txResult.studentName,
    registrationCode: txResult.registrationCode,
    verificationUrl: txResult.verificationUrl,
  });

  return {
    ...txResult,
    emailDelivery,
  };
}

async function resendVerificationEmail(id, adminUser, ipAddress, frontendBaseUrl = env.frontendUrl) {
  const txResult = await withTransaction(async (client) => {
    const regRes = await client.query(
      `SELECT r.*, u.full_name, u.email
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [id]
    );

    if (regRes.rowCount === 0) {
      throw new AppError('Registration not found.', 404);
    }

    const reg = regRes.rows[0];
    if (reg.status !== 'APPROVED') {
      throw new AppError('Only approved registrations can receive a FestPass verification link.', 400);
    }

    const { rawVerifyToken, expiresAt } = await issueVerificationToken(client, id);

    await logAdminAction(client, {
      adminUser,
      action: 'RESEND_VERIFICATION_EMAIL',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, email: reg.email },
      ipAddress,
    });

    return {
      registrationId: id,
      registrationCode: reg.registration_code,
      studentName: reg.full_name,
      email: reg.email,
      verificationUrl: `${(frontendBaseUrl || env.frontendUrl).replace(/\/+$/, '')}/verify/${rawVerifyToken}`,
      verificationExpiresAt: expiresAt,
    };
  });

  const emailDelivery = await sendApprovalEmail({
    registrationId: txResult.registrationId,
    to: txResult.email,
    studentName: txResult.studentName,
    registrationCode: txResult.registrationCode,
    verificationUrl: txResult.verificationUrl,
  });

  return {
    ...txResult,
    emailDelivery,
  };
}

async function rejectRegistration(id, { reason, sendEmail }, adminUser, ipAddress) {
  const txResult = await withTransaction(async (client) => {
    const regRes = await client.query(
      `SELECT r.*, u.full_name, u.email
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [id]
    );

    if (regRes.rowCount === 0) {
      throw new AppError('Registration not found.', 404);
    }

    const reg = regRes.rows[0];
    if (reg.status === 'APPROVED') {
      throw new AppError(
        'Approved registrations cannot be rejected directly. Delete the registration if needed.',
        409
      );
    }

    await client.query(
      `UPDATE registrations
       SET status = 'REJECTED',
           rejection_reason = $1,
           rejected_by = $2,
           rejected_at = NOW(),
           updated_at = NOW()
       WHERE id = $3`,
      [reason || null, adminUser.id, id]
    );

    await logAdminAction(client, {
      adminUser,
      action: 'REJECT_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, reason: reason || null, sendEmail },
      ipAddress,
    });

    return {
      registrationId: id,
      registrationCode: reg.registration_code,
      studentName: reg.full_name,
      email: reg.email,
      status: 'REJECTED',
      reason: reason || null,
    };
  });

  let emailDelivery = null;
  if (sendEmail) {
    emailDelivery = await sendRejectionEmail({
      registrationId: txResult.registrationId,
      to: txResult.email,
      studentName: txResult.studentName,
      registrationCode: txResult.registrationCode,
      reason: txResult.reason,
    });
  }

  return {
    ...txResult,
    emailDelivery,
  };
}

async function deleteRegistration(id, adminUser, ipAddress) {
  return withTransaction(async (client) => {
    const regRes = await client.query(
      `SELECT r.id, r.user_id, r.registration_code, r.status, r.source, r.external_submission_id,
              u.full_name, u.email
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [id]
    );

    if (regRes.rowCount === 0) {
      throw new AppError('Registration not found.', 404);
    }

    const reg = regRes.rows[0];

    await recordSuppressedSubmissions(client, [reg]);

    await logAdminAction(client, {
      adminUser,
      action: 'DELETE_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: {
        registrationId: id,
        studentName: reg.full_name,
        email: reg.email,
        previousStatus: reg.status,
      },
      ipAddress,
    });

    await client.query('DELETE FROM registrations WHERE id = $1', [id]);
    await cleanupOrphanUsers(client, [reg.user_id]);

    return { deleted: true, registrationCode: reg.registration_code };
  });
}

async function deleteAllRegistrations({ status = 'ALL' } = {}, adminUser, ipAddress) {
  const normalizedStatus = String(status || 'ALL').trim().toUpperCase();
  if (!['ALL', 'PENDING', 'APPROVED', 'REJECTED'].includes(normalizedStatus)) {
    throw new AppError('Invalid status filter for bulk delete.', 400);
  }

  return withTransaction(async (client) => {
    const whereClause = normalizedStatus === 'ALL' ? '' : 'WHERE r.status = $1';
    const params = normalizedStatus === 'ALL' ? [] : [normalizedStatus];

    const rowsRes = await client.query(
      `SELECT r.id, r.user_id, r.registration_code, r.status, r.source, r.external_submission_id,
              u.full_name, u.email
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       ${whereClause}
       FOR UPDATE OF r`,
      params
    );

    if (rowsRes.rowCount === 0) {
      return {
        deleted: true,
        deletedCount: 0,
        status: normalizedStatus,
      };
    }

    const rows = rowsRes.rows;
    const regIds = rows.map((r) => r.id);
    const userIds = rows.map((r) => r.user_id);

    await recordSuppressedSubmissions(client, rows);

    await client.query('DELETE FROM registrations WHERE id = ANY($1::uuid[])', [regIds]);
    await cleanupOrphanUsers(client, userIds);

    await logAdminAction(client, {
      adminUser,
      action: 'DELETE_ALL_REGISTRATIONS',
      targetType: 'registration',
      targetId: normalizedStatus,
      details: {
        statusFilter: normalizedStatus,
        deletedCount: rows.length,
        sampleCodes: rows.slice(0, 10).map((r) => r.registration_code),
      },
      ipAddress,
    });

    return {
      deleted: true,
      deletedCount: rows.length,
      status: normalizedStatus,
    };
  });
}

module.exports = {
  createRegistration,
  getDashboardStats,
  listRegistrations,
  getRegistrationDetails,
  updateRegistration,
  approveRegistration,
  resendVerificationEmail,
  rejectRegistration,
  deleteRegistration,
  deleteAllRegistrations,
};
