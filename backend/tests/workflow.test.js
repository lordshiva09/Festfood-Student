process.env.EMBEDDED_PG_DIR = '.postgres-test-data';
process.env.EMBEDDED_PG_PORT = '55433';
process.env.USE_EMBEDDED_POSTGRES = 'true';
process.env.DATABASE_URL = '';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { ensureDatabaseReady, closeDatabase, query } = require('../src/config/db');
const { runMigrations } = require('../src/db/migrate');
const { seedDefaultUsers } = require('../src/db/seed');
const { createApp } = require('../src/app');
const env = require('../src/config/env');

let server;
let baseUrl;

async function apiRequest(method, path, { body = null, token = null } = {}) {
  const headers = {};
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    return { status: res.status, headers: res.headers, data };
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buffer };
}

test.before(async () => {
  await ensureDatabaseReady();
  await runMigrations();
  await seedDefaultUsers();

  // Clean transactional tables while keeping seeded admin/scanner accounts
  await query('DELETE FROM suppressed_sheet_submissions');
  await query('DELETE FROM fest_access_logs');
  await query('DELETE FROM scan_logs');
  await query('DELETE FROM email_logs');
  await query('DELETE FROM email_verification_tokens');
  await query('DELETE FROM qr_codes');
  await query('DELETE FROM registrations');
  await query('DELETE FROM users');
  await query('DELETE FROM admin_audit_logs');

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDatabase();
});

test('Complete FestPass lifecycle: registration -> admin review -> email verification -> atomic 3-scan enforcement -> exports', async () => {
  // 1. Public Registration (must stay PENDING with no QR)
  const regRes = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Ravi Kumar',
      lastName: 'Pandit',
      addressLocation: 'Hazaribagh, Jharkhand',
      email: 'ravikrp208@gmail.com',
      mobileNumber: '9142605833',
      whatsappNumber: '9142605833',
      collegeName: 'Vinoba Bhave University, Hazaribagh',
      department: 'Computer Applications',
      yearOfStudy: '1st Year',
      course: 'MCA',
      rollNumber: 'MCA-2026-042',
      registrationType: 'Individual',
      events: ['Coding', 'Technical Quiz'],
    },
  });

  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.status, 'PENDING');
  assert.equal(
    regRes.data.message,
    'Your registration has been submitted successfully. Your details are pending verification.'
  );
  assert.ok(regRes.data.registrationCode);
  const regId = regRes.data.id;

  const qrBeforeApproval = await query('SELECT * FROM qr_codes WHERE registration_id = $1', [regId]);
  assert.equal(qrBeforeApproval.rowCount, 0);

  // 2. Duplicate non-rejected email blocked
  const dupRes = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Ravi',
      lastName: 'Pandit',
      addressLocation: 'Hazaribagh',
      email: 'ravikrp208@gmail.com',
      mobileNumber: '9142605833',
      whatsappNumber: '9142605833',
      collegeName: 'Vinoba Bhave University, Hazaribagh',
      department: 'Computer Applications',
      yearOfStudy: '1st Year',
      course: 'MCA',
      rollNumber: 'MCA-2026-042',
      registrationType: 'Individual',
      events: ['Coding'],
    },
  });
  assert.equal(dupRes.status, 409);

  // 3. Reject workflow check on second registration (must NOT generate QR)
  const secondReg = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Ananya',
      lastName: 'Verma',
      addressLocation: 'Ranchi, Jharkhand',
      email: 'ananya.verma@example.com',
      mobileNumber: '9876543210',
      whatsappNumber: '9876543210',
      collegeName: 'Ranchi University, Ranchi',
      department: 'Computer Science & Engineering',
      yearOfStudy: '2nd Year',
      course: 'B.Tech',
      rollNumber: 'BT-2025-110',
      registrationType: 'Team',
      teamName: 'CodeCrafters',
      events: ['Coding', 'Dance'],
    },
  });
  assert.equal(secondReg.status, 201);

  // 4. Auth & RBAC verification
  const unauthAdmin = await apiRequest('GET', '/api/admin/registrations');
  assert.equal(unauthAdmin.status, 401);

  const unauthScan = await apiRequest('POST', '/api/scanner/scan', {
    body: { qrToken: 'FPQR1_invalid_token_123456789012345678901234' },
  });
  assert.equal(unauthScan.status, 401);

  const adminLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.adminUsername,
      password: env.seed.adminPassword,
      role: 'admin',
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const scannerLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.scannerUsername,
      password: env.seed.scannerPassword,
      role: 'scanner',
    },
  });
  assert.equal(scannerLogin.status, 200);
  const scannerToken = scannerLogin.data.token;

  // Scanner must be forbidden from admin routes
  const scannerOnAdmin = await apiRequest('GET', '/api/admin/registrations', {
    token: scannerToken,
  });
  assert.equal(scannerOnAdmin.status, 403);

  // Admin must be forbidden from scanner routes
  const adminOnScanner = await apiRequest('POST', '/api/scanner/scan', {
    token: adminToken,
    body: { qrToken: 'FPQR1_invalid_token_123456789012345678901234' },
  });
  assert.equal(adminOnScanner.status, 403);

  // 5. Admin edits & rejects second registration
  const rejectRes = await apiRequest('POST', `/api/admin/registrations/${secondReg.data.id}/reject`, {
    token: adminToken,
    body: { reason: 'Incomplete roll number verification', sendEmail: false },
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.status, 'REJECTED');

  const qrAfterReject = await query('SELECT * FROM qr_codes WHERE registration_id = $1', [
    secondReg.data.id,
  ]);
  assert.equal(qrAfterReject.rowCount, 0);

  // Admin edits first registration before approving
  const editRes = await apiRequest('PATCH', `/api/admin/registrations/${regId}`, {
    token: adminToken,
    body: { rollNumber: 'MCA-2026-099' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.data.registration.roll_number, 'MCA-2026-099');

  // 6. Admin approves first registration -> generates verification token, QR code, and sends email
  const approveRes = await apiRequest('POST', `/api/admin/registrations/${regId}/approve`, {
    token: adminToken,
  });
  assert.equal(approveRes.status, 200);
  assert.ok(approveRes.data.verificationUrl);

  const verificationToken = approveRes.data.verificationUrl.split('/verify/')[1];
  assert.ok(verificationToken && verificationToken.length > 30);

  // 7. Verification endpoint loads Digital ID Card & Food QR
  const invalidVerify = await apiRequest('GET', '/api/verify/invalid_token_value_12345678901234567890');
  assert.equal(invalidVerify.status, 404);

  const verifyRes = await apiRequest('GET', `/api/verify/${verificationToken}`);
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.student.fullName, 'Ravi Kumar Pandit');
  assert.equal(verifyRes.data.foodQr.remainingScans, 3);
  assert.equal(verifyRes.data.foodQr.scanCount, 0);
  const qrPayload = verifyRes.data.foodQr.qrPayload;
  assert.ok(qrPayload.startsWith('FPQR1_'));

  // 7.5 Admin registration details returns user details + decrypted qr_payload without leaking ciphertext
  const adminDetailsRes = await apiRequest('GET', `/api/admin/registrations/${regId}`, {
    token: adminToken,
  });
  assert.equal(adminDetailsRes.status, 200);
  assert.equal(adminDetailsRes.data.registration.qr_payload, qrPayload);
  assert.equal(adminDetailsRes.data.registration.token_ciphertext, undefined);

  // 8. Scanner rejects random/forged QR codes and logs INVALID
  const randomScan = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: 'https://random-qr.example.com/12345', deviceInfo: 'Test Phone' },
  });
  assert.equal(randomScan.status, 400);
  assert.equal(randomScan.data.outcome, 'INVALID');
  assert.equal(randomScan.data.message, 'INVALID QR CODE');

  const forgedScan = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: {
      qrToken: 'FPQR1_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      deviceInfo: 'Test Phone',
    },
  });
  assert.equal(forgedScan.status, 404);
  assert.equal(forgedScan.data.outcome, 'INVALID');

  // 9. Valid Scan 1/3 & Scan 2/3 (including idempotency retry protection)
  const scan1 = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A Pixel', idempotencyKey: 'scan-key-1' },
  });
  assert.equal(scan1.status, 200);
  assert.equal(scan1.data.outcome, 'SUCCESS');
  assert.equal(scan1.data.scanNumber, 1);
  assert.equal(scan1.data.remainingScans, 2);

  // Retry with same idempotencyKey must NOT consume scan #2
  const scan1Retry = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A Pixel', idempotencyKey: 'scan-key-1' },
  });
  assert.equal(scan1Retry.status, 200);
  assert.equal(scan1Retry.data.duplicatePrevented, true);
  assert.equal(scan1Retry.data.remainingScans, 2);

  const scan2 = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A Pixel', idempotencyKey: 'scan-key-2' },
  });
  assert.equal(scan2.status, 200);
  assert.equal(scan2.data.outcome, 'SUCCESS');
  assert.equal(scan2.data.scanNumber, 2);
  assert.equal(scan2.data.remainingScans, 1);

  // 10. Concurrency race-condition test on the final 3rd scan: fire 5 parallel scans
  const concurrentResults = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      apiRequest('POST', '/api/scanner/scan', {
        token: scannerToken,
        body: {
          qrToken: qrPayload,
          deviceInfo: `Concurrent Scanner #${idx}`,
          idempotencyKey: `concurrent-${idx}`,
        },
      })
    )
  );

  const successes = concurrentResults.filter((r) => r.data.outcome === 'SUCCESS');
  const limitReached = concurrentResults.filter((r) => r.data.outcome === 'LIMIT_REACHED');
  assert.equal(successes.length, 1);
  assert.equal(successes[0].data.scanNumber, 3);
  assert.equal(successes[0].data.remainingScans, 0);
  assert.equal(limitReached.length, 4);
  assert.equal(limitReached[0].data.message, 'SCAN LIMIT REACHED');

  // 11. Verify student pass after 3/3 shows 0 remaining and no active QR payload
  const verifyAfterExhausted = await apiRequest('GET', `/api/verify/${verificationToken}`);
  assert.equal(verifyAfterExhausted.status, 200);
  assert.equal(verifyAfterExhausted.data.foodQr.scanCount, 3);
  assert.equal(verifyAfterExhausted.data.foodQr.remainingScans, 0);
  assert.equal(verifyAfterExhausted.data.foodQr.isActive, false);
  assert.equal(verifyAfterExhausted.data.foodQr.qrPayload, null);

  // 11.5 Fest Access (1 Access) Inspect -> Grant -> Duplicate Check -> Fest Access QR History & Exports
  const inspectRes = await apiRequest('POST', '/api/scanner/fest-access/inspect', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Android APK Scanner #1' },
  });
  assert.equal(inspectRes.status, 200);
  assert.equal(inspectRes.data.outcome, 'READY_FOR_ACCESS');
  assert.equal(inspectRes.data.student.fullName, 'Ravi Kumar Pandit');

  const grantRes = await apiRequest('POST', '/api/scanner/fest-access/grant', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Android APK Scanner #1' },
  });
  assert.equal(grantRes.status, 200);
  assert.equal(grantRes.data.outcome, 'ACCESS_GRANTED');
  assert.equal(grantRes.data.message, '1 FEST ACCESS GRANTED');
  assert.ok(grantRes.data.accessedAt);

  // Second Fest Access attempt must return ALREADY_ACCESSED (409)
  const dupAccessRes = await apiRequest('POST', '/api/scanner/fest-access/grant', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Android APK Scanner #2' },
  });
  assert.equal(dupAccessRes.status, 409);
  assert.equal(dupAccessRes.data.outcome, 'ALREADY_ACCESSED');

  const festHistoryRes = await apiRequest('GET', '/api/admin/fest-access', {
    token: adminToken,
  });
  assert.equal(festHistoryRes.status, 200);
  assert.equal(festHistoryRes.data.summary.total_granted, 1);
  assert.equal(festHistoryRes.data.summary.total_already_accessed, 1);

  const festCsvRes = await apiRequest('GET', '/api/admin/fest-access/export?format=csv', {
    token: adminToken,
  });
  assert.equal(festCsvRes.status, 200);
  assert.ok(festCsvRes.buffer.toString('utf8').includes('ACCESS_GRANTED'));

  // 12. Scan history, stats, CSV & Excel exports
  const statsRes = await apiRequest('GET', '/api/admin/stats', { token: adminToken });
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.data.stats.total_registrations, 2);
  assert.equal(statsRes.data.stats.approved_registrations, 1);
  assert.equal(statsRes.data.stats.rejected_registrations, 1);
  assert.equal(statsRes.data.stats.total_successful_collections, 3);
  assert.equal(statsRes.data.stats.total_remaining_collections, 0);

  // Verify email log stored exact required subject
  const emailRows = await query(
    'SELECT subject, delivery_status FROM email_logs WHERE registration_id = $1',
    [regId]
  );
  assert.equal(emailRows.rowCount, 1);
  assert.equal(emailRows.rows[0].subject, 'Your FestPass Registration Has Been Approved!');

  // Verify expired token rejection
  await query(
    "UPDATE email_verification_tokens SET expires_at = NOW() - INTERVAL '1 hour' WHERE registration_id = $1",
    [regId]
  );
  const expiredVerify = await apiRequest('GET', `/api/verify/${verificationToken}`);
  assert.equal(expiredVerify.status, 410);

  // Verify admin scanner provisioning & deactivation
  const createScannerRes = await apiRequest('POST', '/api/admin/scanners', {
    token: adminToken,
    body: {
      username: 'gateb_staff',
      email: 'gateb@festpass.edu',
      fullName: 'Gate B Operator',
      counterName: 'Gate B Counter',
      password: 'GateBPassword123!',
    },
  });
  assert.equal(createScannerRes.status, 201);
  const newScannerId = createScannerRes.data.scanner.id;

  const disableRes = await apiRequest('PATCH', `/api/admin/scanners/${newScannerId}`, {
    token: adminToken,
    body: { isActive: false },
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.scanner.is_active, false);

  const disabledLogin = await apiRequest('POST', '/api/auth/login', {
    body: { identifier: 'gateb_staff', password: 'GateBPassword123!', role: 'scanner' },
  });
  assert.equal(disabledLogin.status, 403);

  const auditRes = await apiRequest('GET', '/api/admin/audit-logs', { token: adminToken });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.data.items.length >= 4);

  const csvRes = await apiRequest('GET', '/api/admin/scans/export?format=csv', {
    token: adminToken,
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.buffer.toString('utf8').includes('Ravi Kumar Pandit'));

  const xlsxRes = await apiRequest('GET', '/api/admin/scans/export?format=xlsx', {
    token: adminToken,
  });
  assert.equal(xlsxRes.status, 200);
  assert.ok(xlsxRes.buffer.length > 500);

  // 13. Delete rejected registration
  const delRes = await apiRequest('DELETE', `/api/admin/registrations/${secondReg.data.id}`, {
    token: adminToken,
  });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.deleted, true);

  // Clean up test scanner user so seeded state stays clean
  await query('DELETE FROM scanner_users WHERE id = $1', [newScannerId]);
});

test('Multipart photo upload registration succeeds and enforces PENDING status', async () => {
  const form = new FormData();
  form.append('firstName', 'Priya');
  form.append('lastName', 'Sharma');
  form.append('addressLocation', 'Dhanbad, Jharkhand');
  form.append('email', 'priya.sharma@example.com');
  form.append('mobileNumber', '9800112233');
  form.append('whatsappNumber', '9800112233');
  form.append('collegeName', 'NIT Jamshedpur');
  form.append('department', 'Computer Science & Engineering');
  form.append('yearOfStudy', '3rd Year');
  form.append('course', 'B.Tech');
  form.append('rollNumber', 'CS-2024-018');
  form.append('registrationType', 'Individual');
  form.append('events', JSON.stringify(['Coding', 'Photo & Video Editing']));

  // 1x1 PNG pixel
  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  form.append('photo', new Blob([pngBytes], { type: 'image/png' }), 'student.png');

  const res = await fetch(`${baseUrl}/api/registrations`, {
    method: 'POST',
    body: form,
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.status, 'PENDING');

  const regRow = await query('SELECT photo_path FROM registrations WHERE id = $1', [body.id]);
  assert.ok(regRow.rows[0].photo_path.startsWith('/uploads/photos/'));
});

test('Google Sheet CSV sync & Google Form webhook import rows as PENDING and remain idempotent', async () => {
  const { syncFromGoogleSheet, parseGoogleSheetUrl } = require('../src/services/googleSheetSync.service');

  const pubParsed = parseGoogleSheetUrl(
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedSheetId/pubhtml?gid=12345&single=true'
  );
  assert.equal(
    pubParsed.exportUrl,
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedSheetId/pub?gid=12345&single=true&output=csv'
  );

  const sampleCsv = [
    'Timestamp,Full Name,Last Name,Addess /Location,Email Address,Mobile Number,Whatsapp Number,University & Collage Name,Department,Current year of Study,Course,Student Roll Number,Registration Type,Select Event You Want to Participate,Upload Photo',
    '12/11/2026 10:30:00,Rohan,Mahto,"Hazaribagh, Jharkhand",rohan.gsheet@example.com,9876500112,9876500112,"Vinoba Bhave University, Hazaribagh",Computer Applications,2nd Year,MCA,MCA-25-07,Individual,"Coding, Gamming, Drama /Acting",https://drive.google.com/open?id=1DemoDriveFileId99',
  ].join('\n');

  const firstSync = await syncFromGoogleSheet({
    csvContentOverride: sampleCsv,
    triggerType: 'TEST',
  });
  assert.equal(firstSync.rowsTotal, 1);
  assert.equal(firstSync.rowsImported, 1);
  assert.equal(firstSync.rowsSkipped, 0);
  assert.equal(firstSync.rowsFailed, 0);
  assert.equal(firstSync.importedItems[0].status, 'PENDING');
  assert.equal(firstSync.importedItems[0].source, 'GOOGLE_SHEET_SYNC');

  const syncedRow = await query(
    `SELECT r.status, r.source, r.events, r.photo_path
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     WHERE u.email = 'rohan.gsheet@example.com'`
  );
  assert.equal(syncedRow.rowCount, 1);
  assert.equal(syncedRow.rows[0].status, 'PENDING');
  assert.deepEqual(syncedRow.rows[0].events, ['Coding', 'Gaming', 'Drama / Acting']);
  assert.equal(
    syncedRow.rows[0].photo_path,
    'https://drive.google.com/thumbnail?id=1DemoDriveFileId99&sz=w800'
  );

  // Re-running sync on identical sheet skips already imported rows cleanly
  const secondSync = await syncFromGoogleSheet({
    csvContentOverride: sampleCsv,
    triggerType: 'TEST',
  });
  assert.equal(secondSync.rowsImported, 0);
  assert.equal(secondSync.rowsSkipped, 1);

  // Webhook rejects bad secret
  const badWebhook = await fetch(`${baseUrl}/api/integrations/google-form/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-webhook-secret': 'wrong-secret',
    },
    body: JSON.stringify({}),
  });
  assert.equal(badWebhook.status, 401);

  // Webhook accepts valid Google Form payload as PENDING
  const goodWebhook = await fetch(`${baseUrl}/api/integrations/google-form/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-webhook-secret': env.googleWebhookSecret,
    },
    body: JSON.stringify({
      responseId: 'sheet1:row:99',
      'Full Name': 'Sneha',
      'Last Name': 'Kumari',
      'Addess /Location': 'Ranchi',
      'Email Address': 'sneha.webhook@example.com',
      'Mobile Number': '9123456780',
      'Whatsapp Number': '9123456780',
      'University & Collage Name': 'Ranchi University, Ranchi',
      Department: 'Information Technology',
      'Current year of Study': '3rd Year',
      Course: 'BCA',
      'Student Roll Number': 'BCA-2024-88',
      'Registration Type': 'Individual',
      'Select Event You Want to Participate': 'Technical Quiz, Dance',
    }),
  });
  assert.equal(goodWebhook.status, 201);
  const webhookBody = await goodWebhook.json();
  assert.equal(webhookBody.status, 'imported');
  assert.equal(webhookBody.registration.status, 'PENDING');
  assert.equal(webhookBody.registration.source, 'GOOGLE_FORM_WEBHOOK');

  // Verify admin email settings save & masked secret read
  const adminLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.adminUsername,
      password: env.seed.adminPassword,
      role: 'admin',
    },
  });
  const adminToken = adminLogin.data.token;

  const saveEmailRes = await apiRequest('PUT', '/api/admin/email-settings', {
    token: adminToken,
    body: {
      provider: 'smtp',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUser: 'festpass.demo@gmail.com',
      smtpPass: 'abcd efgh ijkl mnop',
    },
  });
  assert.equal(saveEmailRes.status, 200);
  assert.equal(saveEmailRes.data.settings.provider, 'smtp');
  assert.equal(saveEmailRes.data.settings.hasSmtpPass, true);
  assert.equal(saveEmailRes.data.settings.smtpPass, undefined);

  // Reset back to preview so test env remains preview
  await apiRequest('PUT', '/api/admin/email-settings', {
    token: adminToken,
    body: { provider: 'preview' },
  });
});

test('Deleted registrations stay deleted on Google Sheet sync and Delete All Users cleans students safely', async () => {
  const { syncFromGoogleSheet } = require('../src/services/googleSheetSync.service');

  const adminLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.adminUsername,
      password: env.seed.adminPassword,
      role: 'admin',
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const sheetCsv = [
    'Timestamp,Full Name,Last Name,Addess /Location,Email Address,Mobile Number,Whatsapp Number,University & Collage Name,Department,Current year of Study,Course,Student Roll Number,Registration Type,Select Event You Want to Participate',
    '12/12/2026 10:00:00,Ankit,Verma,"Ranchi",ankit.del@example.com,9876543210,9876543210,"Ranchi University",CSE,2nd Year,B.Tech,CS-01,Individual,"Coding"',
    '12/12/2026 10:05:00,Neha,Gupta,"Ranchi",neha.del@example.com,9876543211,9876543211,"Ranchi University",CSE,2nd Year,B.Tech,CS-02,Individual,"Dance"',
    '12/12/2026 10:10:00,Karan,Singh,"Ranchi",karan.keep@example.com,9876543212,9876543212,"Ranchi University",CSE,3rd Year,B.Tech,CS-03,Individual,"Gaming"',
  ].join('\n');

  const sync1 = await syncFromGoogleSheet({ csvContentOverride: sheetCsv, triggerType: 'TEST' });
  assert.equal(sync1.rowsImported, 3);

  // Approve Ankit, leave Neha & Karan as PENDING
  const ankitId = sync1.importedItems[0].id;
  const nehaId = sync1.importedItems[1].id;

  const approveAnkit = await apiRequest('POST', `/api/admin/registrations/${ankitId}/approve`, {
    token: adminToken,
  });
  assert.equal(approveAnkit.status, 200);

  // Delete BOTH an APPROVED user (Ankit) and a PENDING user (Neha)
  const delAnkit = await apiRequest('DELETE', `/api/admin/registrations/${ankitId}`, {
    token: adminToken,
  });
  assert.equal(delAnkit.status, 200);

  const delNeha = await apiRequest('DELETE', `/api/admin/registrations/${nehaId}`, {
    token: adminToken,
  });
  assert.equal(delNeha.status, 200);

  // Re-syncing the exact same Google Sheet must NOT bring Ankit or Neha back into PENDING
  const sync2 = await syncFromGoogleSheet({ csvContentOverride: sheetCsv, triggerType: 'TEST' });
  assert.equal(sync2.rowsImported, 0);
  assert.equal(sync2.rowsSkipped, 3);

  const afterDelList = await apiRequest('GET', '/api/admin/registrations?status=ALL', {
    token: adminToken,
  });
  const emailsAfterDel = afterDelList.data.items.map((r) => r.email);
  assert.ok(!emailsAfterDel.includes('ankit.del@example.com'));
  assert.ok(!emailsAfterDel.includes('neha.del@example.com'));
  assert.ok(emailsAfterDel.includes('karan.keep@example.com'));

  // Test Delete All with status=PENDING: leaves approved registrations intact, removes PENDING Karan
  const karanRow = afterDelList.data.items.find((r) => r.email === 'karan.keep@example.com');
  assert.equal(karanRow.status, 'PENDING');

  const deleteAllPending = await apiRequest('DELETE', '/api/admin/registrations?status=PENDING', {
    token: adminToken,
  });
  assert.equal(deleteAllPending.status, 200);
  assert.ok(deleteAllPending.data.deletedCount >= 1);

  const listAfterPendingClear = await apiRequest('GET', '/api/admin/registrations?status=PENDING', {
    token: adminToken,
  });
  assert.equal(listAfterPendingClear.data.total, 0);

  const listApprovedAfterPendingClear = await apiRequest(
    'GET',
    '/api/admin/registrations?status=APPROVED',
    { token: adminToken }
  );
  assert.ok(listApprovedAfterPendingClear.data.total >= 1);

  // Test Delete ALL Users: wipes remaining student registrations, preserves admin & scanner accounts
  const deleteAllRes = await apiRequest('DELETE', '/api/admin/registrations?status=ALL', {
    token: adminToken,
  });
  assert.equal(deleteAllRes.status, 200);
  assert.ok(deleteAllRes.data.deletedCount >= 1);

  const emptyList = await apiRequest('GET', '/api/admin/registrations?status=ALL', {
    token: adminToken,
  });
  assert.equal(emptyList.data.total, 0);

  const staffCount = await query(
    `SELECT (SELECT COUNT(*)::int FROM admin_users) AS admins,
            (SELECT COUNT(*)::int FROM scanner_users) AS scanners`
  );
  assert.ok(staffCount.rows[0].admins >= 1);
  assert.ok(staffCount.rows[0].scanners >= 1);

  // Sync after Delete All stays skipped until explicit reset
  const sync3 = await syncFromGoogleSheet({ csvContentOverride: sheetCsv, triggerType: 'TEST' });
  assert.equal(sync3.rowsImported, 0);

  const sheetCfg = await apiRequest('GET', '/api/admin/google-sheet', { token: adminToken });
  assert.ok(sheetCfg.data.suppressedCount >= 3);

  const resetRes = await apiRequest('POST', '/api/admin/google-sheet/reset-suppressed', {
    token: adminToken,
  });
  assert.equal(resetRes.status, 200);
  assert.ok(resetRes.data.clearedCount >= 3);

  const syncAfterReset = await syncFromGoogleSheet({
    csvContentOverride: sheetCsv,
    triggerType: 'TEST',
  });
  assert.equal(syncAfterReset.rowsImported, 3);
});

test('Food QR resets automatically on the next calendar date while keeping REVOKED locked and logs preserved', async () => {
  const adminLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.adminUsername,
      password: env.seed.adminPassword,
      role: 'admin',
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const scannerLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.scannerUsername,
      password: env.seed.scannerPassword,
      role: 'scanner',
    },
  });
  assert.equal(scannerLogin.status, 200);
  const scannerToken = scannerLogin.data.token;

  const regRes = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Daily',
      lastName: 'Reset',
      addressLocation: 'Hazaribagh',
      email: 'daily.reset@example.com',
      mobileNumber: '9876543299',
      whatsappNumber: '9876543299',
      collegeName: 'VBU Hazaribagh',
      department: 'MCA',
      yearOfStudy: '1st Year',
      course: 'MCA',
      rollNumber: 'MCA-RESET-01',
      registrationType: 'Individual',
      events: ['Coding'],
    },
  });
  assert.equal(regRes.status, 201);
  const regId = regRes.data.id;

  const approveRes = await apiRequest('POST', `/api/admin/registrations/${regId}/approve`, {
    token: adminToken,
  });
  assert.equal(approveRes.status, 200);
  const verifyToken = approveRes.data.verificationUrl.split('/verify/')[1];

  const verify1 = await apiRequest('GET', `/api/verify/${verifyToken}`);
  assert.equal(verify1.status, 200);
  const qrPayload = verify1.data.foodQr.qrPayload;

  // Exhaust all 3 scans on Day 1
  for (let i = 1; i <= 3; i += 1) {
    const scanRes = await apiRequest('POST', '/api/scanner/scan', {
      token: scannerToken,
      body: { qrToken: qrPayload, idempotencyKey: `day1-scan-${i}` },
    });
    assert.equal(scanRes.status, 200);
    assert.equal(scanRes.data.scanNumber, i);
  }

  const blockedSameDay = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, idempotencyKey: 'day1-scan-4' },
  });
  assert.equal(blockedSameDay.status, 409);
  assert.equal(blockedSameDay.data.outcome, 'LIMIT_REACHED');

  // Simulate Day 2 by moving last_scanned_at to yesterday
  await query(
    `UPDATE qr_codes
     SET last_scanned_at = NOW() - INTERVAL '1 day',
         exhausted_at = NOW() - INTERVAL '1 day'
     WHERE registration_id = $1`,
    [regId]
  );

  // Verify endpoint immediately sees reset 0/3 ACTIVE pass on new date
  const verifyDay2 = await apiRequest('GET', `/api/verify/${verifyToken}`);
  assert.equal(verifyDay2.status, 200);
  assert.equal(verifyDay2.data.foodQr.scanCount, 0);
  assert.equal(verifyDay2.data.foodQr.remainingScans, 3);
  assert.equal(verifyDay2.data.foodQr.isActive, true);
  assert.equal(verifyDay2.data.foodQr.status, 'ACTIVE');
  assert.equal(verifyDay2.data.foodQr.qrPayload, qrPayload);

  // Admin details also shows 0/3 active scans
  const adminDetailsDay2 = await apiRequest('GET', `/api/admin/registrations/${regId}`, {
    token: adminToken,
  });
  assert.equal(adminDetailsDay2.status, 200);
  assert.equal(adminDetailsDay2.data.registration.scan_count, 0);
  assert.equal(adminDetailsDay2.data.registration.qr_status, 'ACTIVE');

  // Direct scanner scan on Day 3 without calling /verify first also resets atomically
  await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, idempotencyKey: 'day2-scan-1' },
  });
  await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, idempotencyKey: 'day2-scan-2' },
  });
  await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, idempotencyKey: 'day2-scan-3' },
  });
  await query(
    `UPDATE qr_codes
     SET last_scanned_at = NOW() - INTERVAL '1 day',
         exhausted_at = NOW() - INTERVAL '1 day'
     WHERE registration_id = $1`,
    [regId]
  );

  const directScanDay3 = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, idempotencyKey: 'day3-scan-1' },
  });
  assert.equal(directScanDay3.status, 200);
  assert.equal(directScanDay3.data.outcome, 'SUCCESS');
  assert.equal(directScanDay3.data.scanNumber, 1);
  assert.equal(directScanDay3.data.remainingScans, 2);

  // All 7 historical SUCCESS scan logs (3 + 3 + 1) remain preserved
  const verifyAfterHistory = await apiRequest('GET', `/api/verify/${verifyToken}`);
  assert.equal(verifyAfterHistory.data.foodQr.redemptions.length, 7);

  // REVOKED QR must stay REVOKED even when a new date arrives
  await query(
    `UPDATE qr_codes
     SET status = 'REVOKED', is_active = FALSE, last_scanned_at = NOW() - INTERVAL '1 day'
     WHERE registration_id = $1`,
    [regId]
  );
  const revokedScan = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, idempotencyKey: 'revoked-day4' },
  });
  assert.equal(revokedScan.status, 403);
  assert.equal(revokedScan.data.outcome, 'INVALID');
});
