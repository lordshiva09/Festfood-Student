const crypto = require('crypto');
const env = require('../config/env');
const { query, withTransaction } = require('../config/db');
const { createRegistration } = require('./registration.service');
const { registrationInputSchema, ALLOWED_YEARS } = require('../middleware/validate');
const { logAdminAction } = require('../utils/audit');
const { AppError } = require('../middleware/errorHandler');

const SETTING_KEY = 'google_sheet_sync';

let autoSyncTimer = null;
let syncInProgress = false;

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  const text = String(csvText || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((v) => v !== ''));
}

function parseGoogleSheetUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) {
    throw new AppError('Please provide a Google Sheet URL or Spreadsheet ID.', 400);
  }

  // Handle "File -> Share -> Publish to web" URLs (/spreadsheets/d/e/2PACX-...)
  const publishedMatch = raw.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
  if (publishedMatch) {
    const pubId = publishedMatch[1];
    const gidMatch = raw.match(/[?&#]gid=([0-9]+)/);
    const gid = gidMatch ? gidMatch[1] : null;
    const exportUrl = gid
      ? `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?gid=${gid}&single=true&output=csv`
      : `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=csv`;
    return {
      spreadsheetId: pubId,
      gid: gid || '0',
      exportUrl,
    };
  }

  // Allow direct spreadsheet ID
  if (/^[a-zA-Z0-9_-]{25,80}$/.test(raw)) {
    return {
      spreadsheetId: raw,
      gid: null,
      exportUrl: `https://docs.google.com/spreadsheets/d/${raw}/gviz/tq?tqx=out:csv`,
      fallbackUrl: `https://docs.google.com/spreadsheets/d/${raw}/export?format=csv&gid=0`,
    };
  }

  const idMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!idMatch) {
    if (raw.includes('docs.google.com/forms') || raw.includes('forms.gle')) {
      throw new AppError(
        'You pasted a Google Form link (/forms/...). Google Forms does not expose responses directly. Open your Google Form → Responses → View in Sheets, set Share to "Anyone with the link (Viewer)", and paste the Google Sheet URL (/spreadsheets/d/...).',
        400
      );
    }
    throw new AppError(
      'Invalid Google Sheet URL. Expected a URL like https://docs.google.com/spreadsheets/d/...',
      400
    );
  }

  const spreadsheetId = idMatch[1];
  const gidMatch = raw.match(/[?&#]gid=([0-9]+)/);
  const gid = gidMatch ? gidMatch[1] : null;

  return {
    spreadsheetId,
    gid: gid || '0',
    exportUrl: gid
      ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`
      : `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv`,
    fallbackUrl: gid
      ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&gid=${gid}`
      : `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=0`,
  };
}

function normalizeHeaderKey(header) {
  return String(header || '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const HEADER_ALIASES = {
  timestamp: 'timestamp',
  'submitted at': 'timestamp',
  'full name': 'firstName',
  'first name': 'firstName',
  name: 'firstName',
  'last name': 'lastName',
  surname: 'lastName',
  'address location': 'addressLocation',
  'addess location': 'addressLocation',
  address: 'addressLocation',
  location: 'addressLocation',
  'email address': 'email',
  email: 'email',
  'mobile number': 'mobileNumber',
  mobile: 'mobileNumber',
  'phone number': 'mobileNumber',
  phone: 'mobileNumber',
  'whatsapp number': 'whatsappNumber',
  whatsapp: 'whatsappNumber',
  'university collage name': 'collegeName',
  'university college name': 'collegeName',
  'college name': 'collegeName',
  college: 'collegeName',
  department: 'department',
  dept: 'department',
  'current year of study': 'yearOfStudy',
  'year of study': 'yearOfStudy',
  year: 'yearOfStudy',
  course: 'course',
  'student roll number': 'rollNumber',
  'roll number': 'rollNumber',
  'roll no': 'rollNumber',
  'registration type': 'registrationType',
  'team name': 'teamName',
  'select event you want to participate': 'events',
  events: 'events',
  event: 'events',
  'upload photo': 'photoUrl',
  photo: 'photoUrl',
  'photo url': 'photoUrl',
};

function normalizeGoogleDriveImageUrl(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  if (!/^https?:\/\//i.test(val)) return null;

  const idFromParam = val.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  const idFromPath = val.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  const fileId = idFromParam?.[1] || idFromPath?.[1];
  if (fileId) {
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`;
  }
  return val;
}

function normalizeEventsList(rawEvents) {
  const items = Array.isArray(rawEvents)
    ? rawEvents.map((s) => String(s).trim()).filter(Boolean)
    : String(rawEvents || '')
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const normalized = [];
  const otherNotes = [];

  for (const item of items) {
    const low = item.toLowerCase().replace(/\s+/g, ' ');
    if (low === 'coding') normalized.push('Coding');
    else if (low === 'gaming' || low === 'gamming') normalized.push('Gaming');
    else if (low === 'painting') normalized.push('Painting');
    else if (low.includes('photo') && low.includes('video')) normalized.push('Photo & Video Editing');
    else if (low.includes('drama') || low.includes('acting')) normalized.push('Drama / Acting');
    else if (low.includes('quiz')) normalized.push('Technical Quiz');
    else if (low === 'sport' || low === 'sports') normalized.push('Sport');
    else if (low === 'dance') normalized.push('Dance');
    else if (low === 'others' || low === 'other') normalized.push('Others');
    else {
      normalized.push('Others');
      otherNotes.push(item);
    }
  }

  return {
    events: [...new Set(normalized)],
    otherEventNote: otherNotes.length > 0 ? otherNotes.join(', ').slice(0, 255) : null,
  };
}

function normalizeYearOfStudy(rawYear) {
  const val = String(rawYear || '').trim();
  if (ALLOWED_YEARS.includes(val)) return val;
  const digit = val.match(/^[1-6]/)?.[0];
  if (digit) {
    return ALLOWED_YEARS[Number(digit) - 1] || val;
  }
  return val;
}

function normalizeRegistrationType(rawType) {
  const low = String(rawType || '').trim().toLowerCase();
  return low === 'team' ? 'Team' : 'Individual';
}

function mapObjectRowToRegistration(rawObj, fallbackRowId) {
  const mapped = {};
  Object.entries(rawObj).forEach(([key, value]) => {
    const canonical = HEADER_ALIASES[normalizeHeaderKey(key)] || key;
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      mapped[canonical] = Array.isArray(value) ? value.join(', ') : String(value).trim();
    }
  });

  // Handle Google Forms that put full name in firstName without lastName
  let firstName = mapped.firstName || '';
  let lastName = mapped.lastName || '';
  if (firstName && !lastName) {
    const parts = firstName.split(/\s+/);
    if (parts.length > 1) {
      lastName = parts.pop();
      firstName = parts.join(' ');
    } else {
      lastName = '-';
    }
  }

  const { events, otherEventNote } = normalizeEventsList(mapped.events);
  const mobile = mapped.mobileNumber || mapped.whatsappNumber || '0000000000';
  const whatsapp = mapped.whatsappNumber || mapped.mobileNumber || '0000000000';
  const normalizedYear = normalizeYearOfStudy(mapped.yearOfStudy);

  const payload = {
    firstName,
    lastName,
    addressLocation: mapped.addressLocation || 'Not Provided',
    email: mapped.email || '',
    mobileNumber: mobile,
    whatsappNumber: whatsapp,
    collegeName: mapped.collegeName || 'Not Specified',
    department: mapped.department || mapped.course || 'General',
    yearOfStudy: ALLOWED_YEARS.includes(normalizedYear) ? normalizedYear : '1st Year',
    course: mapped.course || mapped.department || 'General',
    rollNumber: mapped.rollNumber || 'N/A',
    registrationType: normalizeRegistrationType(mapped.registrationType),
    teamName: mapped.teamName || null,
    events: events.length > 0 ? events : ['Others'],
    otherEventNote: mapped.otherEventNote || otherEventNote,
  };

  const photoUrl = normalizeGoogleDriveImageUrl(mapped.photoUrl);
  const externalHash = crypto
    .createHash('sha256')
    .update(`${payload.email.toLowerCase()}|${mapped.timestamp || ''}|${fallbackRowId}`)
    .digest('hex')
    .slice(0, 24);

  return {
    payload,
    photoUrl,
    rawTimestamp: mapped.timestamp || null,
    externalSubmissionId: `gsheet:${externalHash}`,
  };
}

async function getGoogleSheetSettings() {
  const res = await query('SELECT config, updated_at FROM integration_settings WHERE key = $1', [
    SETTING_KEY,
  ]);

  const saved = res.rows[0]?.config || {};
  return {
    sheetUrl: saved.sheetUrl ?? env.googleSheetUrl ?? '',
    formUrl: saved.formUrl ?? env.googleFormUrl ?? '',
    autoSyncEnabled:
      saved.autoSyncEnabled !== undefined ? Boolean(saved.autoSyncEnabled) : env.googleSheetAutoSync,
    syncIntervalSeconds:
      Number(saved.syncIntervalSeconds) || env.googleSheetSyncIntervalSeconds || 60,
    lastSyncedAt: saved.lastSyncedAt || null,
    updatedAt: res.rows[0]?.updated_at || null,
  };
}

async function updateGoogleSheetSettings(updates, adminUser, ipAddress) {
  const current = await getGoogleSheetSettings();
  const nextSheetUrl = updates.sheetUrl !== undefined ? String(updates.sheetUrl).trim() : current.sheetUrl;

  if (nextSheetUrl) {
    parseGoogleSheetUrl(nextSheetUrl);
  }

  const nextConfig = {
    sheetUrl: nextSheetUrl,
    formUrl: updates.formUrl !== undefined ? String(updates.formUrl).trim() : current.formUrl,
    autoSyncEnabled:
      updates.autoSyncEnabled !== undefined
        ? Boolean(updates.autoSyncEnabled)
        : current.autoSyncEnabled,
    syncIntervalSeconds: Math.min(
      Math.max(Number(updates.syncIntervalSeconds) || current.syncIntervalSeconds || 60, 15),
      3600
    ),
    lastSyncedAt: current.lastSyncedAt,
  };

  await query(
    `INSERT INTO integration_settings (key, config, updated_by, updated_at)
     VALUES ($1, $2::jsonb, $3, NOW())
     ON CONFLICT (key) DO UPDATE
       SET config = EXCLUDED.config,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
    [SETTING_KEY, JSON.stringify(nextConfig), adminUser?.id || null]
  );

  if (adminUser) {
    await logAdminAction(
      { query },
      {
        adminUser,
        action: 'UPDATE_GOOGLE_SHEET_SYNC_SETTINGS',
        targetType: 'integration_settings',
        targetId: SETTING_KEY,
        details: {
          hasSheetUrl: Boolean(nextConfig.sheetUrl),
          autoSyncEnabled: nextConfig.autoSyncEnabled,
          syncIntervalSeconds: nextConfig.syncIntervalSeconds,
        },
        ipAddress,
      }
    );
  }

  await refreshAutoSyncScheduler();
  return nextConfig;
}

async function fetchCsvUrlOnce(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const cacheBustedUrl = `${url}${url.includes('?') ? '&' : '?'}_ts=${Date.now()}`;
    const response = await fetch(cacheBustedUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/csv,text/plain,*/*',
        'Cache-Control': 'no-cache',
        'User-Agent': 'FestPass-GoogleSheet-Sync/1.0',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    const bodyText = await response.text();
    const contentType = response.headers.get('content-type') || '';

    if (
      response.status === 401 ||
      response.status === 403 ||
      response.url.includes('accounts.google.com')
    ) {
      return { ok: false, kind: 'PRIVATE', status: response.status };
    }

    if (
      response.status === 400 ||
      contentType.includes('text/html') ||
      bodyText.trim().startsWith('<!DOCTYPE html')
    ) {
      return { ok: false, kind: 'HTML_OR_BAD_REQUEST', status: response.status };
    }

    if (!response.ok) {
      return { ok: false, kind: 'HTTP_ERROR', status: response.status };
    }

    return { ok: true, text: bodyText };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AppError('Timed out connecting to Google Sheets.', 504);
    }
    throw new AppError(`Failed to fetch Google Sheet: ${err.message}`, 502);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSheetCsv(exportUrl, fallbackUrl = null) {
  const primary = await fetchCsvUrlOnce(exportUrl);
  if (primary.ok) return primary.text;

  if (fallbackUrl) {
    const fallback = await fetchCsvUrlOnce(fallbackUrl);
    if (fallback.ok) return fallback.text;
    if (fallback.kind === 'PRIVATE' || primary.kind === 'PRIVATE') {
      throw new AppError(
        "Google Sheet is currently private or requires Google login. In Google Sheets, click Share → General access → 'Anyone with the link (Viewer)', then try Sync again.",
        403
      );
    }
  }

  if (primary.kind === 'PRIVATE' || primary.kind === 'HTML_OR_BAD_REQUEST') {
    throw new AppError(
      "Google Sheet is currently private or could not be exported as CSV. Make sure General access is set to 'Anyone with the link (Viewer)'.",
      403
    );
  }

  throw new AppError(`Google Sheet fetch returned HTTP ${primary.status}.`, 502);
}

async function importSingleRowObject(rawRowObj, { source, rowKey }) {
  const { payload, photoUrl, rawTimestamp, externalSubmissionId } = mapObjectRowToRegistration(
    rawRowObj,
    rowKey
  );
  const parsed = registrationInputSchema.safeParse(payload);

  if (!parsed.success) {
    const firstMsg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    return { status: 'failed', email: payload.email || '(missing)', reason: firstMsg };
  }

  try {
    const created = await createRegistration(parsed.data, photoUrl, {
      source,
      externalSubmissionId,
      rawTimestamp,
    });
    return { status: 'imported', registration: created };
  } catch (err) {
    if (err.statusCode === 409) {
      return { status: 'skipped', email: parsed.data.email, reason: err.message };
    }
    return { status: 'failed', email: parsed.data.email, reason: err.message };
  }
}

async function syncFromGoogleSheet({
  sheetUrlOverride = null,
  triggerType = 'MANUAL',
  adminUser = null,
  ipAddress = null,
  csvContentOverride = null,
} = {}) {
  if (syncInProgress) {
    throw new AppError('A Google Sheet sync is already running. Please wait a moment.', 409);
  }

  syncInProgress = true;
  try {
    const settings = await getGoogleSheetSettings();
    const targetUrl = sheetUrlOverride || settings.sheetUrl;

    if (!targetUrl && !csvContentOverride) {
      throw new AppError(
        'No Google Sheet URL is configured yet. Paste your linked Google Sheet URL first.',
        400
      );
    }

    const parsedSheet = targetUrl
      ? parseGoogleSheetUrl(targetUrl)
      : { spreadsheetId: 'direct-csv', gid: '0', exportUrl: '' };

    const csvText =
      csvContentOverride ?? (await fetchSheetCsv(parsedSheet.exportUrl, parsedSheet.fallbackUrl));
    const grid = parseCsvRows(csvText);

    if (grid.length < 2) {
      await query(
        `INSERT INTO sync_runs (trigger_type, sheet_id, rows_total, rows_imported, rows_skipped, rows_failed, triggered_by)
         VALUES ($1, $2, 0, 0, 0, 0, $3)`,
        [triggerType, parsedSheet.spreadsheetId, adminUser?.id || null]
      );
      return {
        spreadsheetId: parsedSheet.spreadsheetId,
        rowsTotal: 0,
        rowsImported: 0,
        rowsSkipped: 0,
        rowsFailed: 0,
        importedItems: [],
        errors: [],
      };
    }

    const headers = grid[0];
    const dataRows = grid.slice(1);

    let rowsImported = 0;
    let rowsSkipped = 0;
    let rowsFailed = 0;
    const importedItems = [];
    const errors = [];

    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const values = dataRows[idx];
      const rowObj = {};
      headers.forEach((h, colIdx) => {
        rowObj[h] = values[colIdx] ?? '';
      });

      const outcome = await importSingleRowObject(rowObj, {
        source: 'GOOGLE_SHEET_SYNC',
        rowKey: `${parsedSheet.spreadsheetId}:row:${idx + 2}`,
      });

      if (outcome.status === 'imported') {
        rowsImported += 1;
        importedItems.push(outcome.registration);
      } else if (outcome.status === 'skipped') {
        rowsSkipped += 1;
      } else {
        rowsFailed += 1;
        errors.push({
          rowNumber: idx + 2,
          email: outcome.email,
          reason: outcome.reason,
        });
      }
    }

    if (triggerType !== 'AUTO_POLL' || rowsImported > 0 || rowsFailed > 0) {
      await query(
        `INSERT INTO sync_runs (trigger_type, sheet_id, rows_total, rows_imported, rows_skipped, rows_failed, details, triggered_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          triggerType,
          parsedSheet.spreadsheetId,
          dataRows.length,
          rowsImported,
          rowsSkipped,
          rowsFailed,
          JSON.stringify({ errors: errors.slice(0, 25) }),
          adminUser?.id || null,
        ]
      );
    }

    // Update lastSyncedAt timestamp in settings
    const current = await getGoogleSheetSettings();
    await query(
      `INSERT INTO integration_settings (key, config, updated_by, updated_at)
       VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (key) DO UPDATE
         SET config = EXCLUDED.config,
             updated_at = NOW()`,
      [
        SETTING_KEY,
        JSON.stringify({
          ...current,
          lastSyncedAt: new Date().toISOString(),
        }),
        adminUser?.id || null,
      ]
    );

    if (adminUser) {
      await logAdminAction(
        { query },
        {
          adminUser,
          action: 'SYNC_GOOGLE_SHEET',
          targetType: 'google_sheet',
          targetId: parsedSheet.spreadsheetId,
          details: { rowsTotal: dataRows.length, rowsImported, rowsSkipped, rowsFailed },
          ipAddress,
        }
      );
    }

    return {
      spreadsheetId: parsedSheet.spreadsheetId,
      rowsTotal: dataRows.length,
      rowsImported,
      rowsSkipped,
      rowsFailed,
      importedItems,
      errors,
    };
  } catch (err) {
    await query(
      `INSERT INTO sync_runs (trigger_type, sheet_id, rows_total, rows_imported, rows_skipped, rows_failed, error_message, triggered_by)
       VALUES ($1, $2, 0, 0, 0, 0, $3, $4)`,
      [triggerType, 'error', err.message, adminUser?.id || null]
    ).catch(() => {});
    throw err;
  } finally {
    syncInProgress = false;
  }
}

async function ingestGoogleFormWebhook(rawPayload) {
  const normalizedObj =
    rawPayload?.namedValues && typeof rawPayload.namedValues === 'object'
      ? rawPayload.namedValues
      : rawPayload;

  const uniqueHint =
    rawPayload?.responseId ||
    `${normalizedObj?.['Email Address'] || normalizedObj?.email || ''}|${
      normalizedObj?.Timestamp || normalizedObj?.timestamp || Date.now()
    }`;

  const outcome = await importSingleRowObject(normalizedObj, {
    source: 'GOOGLE_FORM_WEBHOOK',
    rowKey: `webhook:${uniqueHint}`,
  });

  if (outcome.status === 'failed') {
    throw new AppError(`Invalid Google Form payload: ${outcome.reason}`, 400);
  }

  return outcome;
}

async function listSyncRuns(limit = 20) {
  const res = await query(
    `SELECT id, trigger_type, sheet_id, rows_total, rows_imported, rows_skipped, rows_failed, error_message, details, created_at
     FROM sync_runs
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows;
}

function buildAppsScriptTemplate({ backendPublicUrl, webhookSecret }) {
  const targetEndpoint = `${backendPublicUrl.replace(/\/+$/, '')}/api/integrations/google-form/webhook`;
  return `// Paste inside your Google Sheet: Extensions -> Apps Script
// Add an "On form submit" trigger pointing to onFestPassFormSubmit

function onFestPassFormSubmit(e) {
  var sheet = e.range.getSheet();
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var rowValues = e.values || sheet.getRange(e.range.getRow(), 1, 1, sheet.getLastColumn()).getValues()[0];

  var payload = {
    responseId: sheet.getParent().getId() + ':row:' + e.range.getRow()
  };

  for (var i = 0; i < headers.length; i++) {
    payload[headers[i]] = rowValues[i];
  }

  UrlFetchApp.fetch('${targetEndpoint}', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-webhook-secret': '${webhookSecret}'
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}`;
}

async function refreshAutoSyncScheduler() {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }

  const settings = await getGoogleSheetSettings();
  if (!settings.autoSyncEnabled || !settings.sheetUrl) {
    return;
  }

  const intervalMs = Math.max(settings.syncIntervalSeconds || 60, 15) * 1000;
  autoSyncTimer = setInterval(() => {
    syncFromGoogleSheet({ triggerType: 'AUTO_POLL' }).catch((err) => {
      console.warn('[GoogleSheet Auto-Sync]', err.message);
    });
  }, intervalMs);

  // Don't keep event loop alive in tests if shutdown requested
  if (autoSyncTimer.unref) autoSyncTimer.unref();
}

function stopAutoSyncScheduler() {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
}

async function countSuppressedSheetSubmissions() {
  const res = await query('SELECT COUNT(*)::int AS total FROM suppressed_sheet_submissions');
  return res.rows[0]?.total || 0;
}

async function resetSuppressedSheetSubmissions(adminUser, ipAddress) {
  const res = await query('DELETE FROM suppressed_sheet_submissions');
  if (adminUser) {
    await logAdminAction(
      { query },
      {
        adminUser,
        action: 'RESET_SUPPRESSED_SHEET_ROWS',
        targetType: 'google_sheet',
        targetId: 'suppressed_sheet_submissions',
        details: { clearedCount: res.rowCount },
        ipAddress,
      }
    );
  }
  return { clearedCount: res.rowCount };
}

module.exports = {
  parseCsvRows,
  parseGoogleSheetUrl,
  getGoogleSheetSettings,
  updateGoogleSheetSettings,
  syncFromGoogleSheet,
  ingestGoogleFormWebhook,
  listSyncRuns,
  buildAppsScriptTemplate,
  refreshAutoSyncScheduler,
  stopAutoSyncScheduler,
  countSuppressedSheetSubmissions,
  resetSuppressedSheetSubmissions,
};
