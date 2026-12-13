const nodemailer = require('nodemailer');
const { Resend } = require('resend');
const env = require('../config/env');
const { query } = require('../config/db');
const { encryptSecret, decryptSecret } = require('../utils/crypto');
const { logAdminAction } = require('../utils/audit');
const { AppError } = require('../middleware/errorHandler');

const EMAIL_SETTING_KEY = 'email_provider';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildApprovalEmailContent({ studentName, registrationCode, verificationUrl }) {
  const subject = 'Your FestPass Registration Has Been Approved!';

  const text = [
    `Hello ${studentName},`,
    '',
    'Congratulations!',
    '',
    'Your college fest registration has been successfully verified.',
    '',
    'Your FestPass Digital ID Card is ready.',
    '',
    'Click the link below to view your ID Card and Food Collection QR Code:',
    '',
    `VIEW MY FESTPASS: ${verificationUrl}`,
    '',
    `Registration ID: ${registrationCode}`,
    'Note: Your Food Collection QR allows up to 3 total food collections.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 14px 34px rgba(15,23,42,0.14);border:1px solid #e2e8f0;">
    <tr>
      <td style="background:linear-gradient(135deg,#0F172A 0%,#1E1B4B 55%,#4338CA 100%);padding:32px 28px;text-align:center;color:#ffffff;border-bottom:4px solid #F59E0B;">
        <div style="font-size:28px;font-weight:800;letter-spacing:-0.5px;color:#FDE68A;">&#9889; FestPass</div>
        <div style="font-size:13px;color:#e0e7ff;margin-top:4px;">College Fest Official Digital Pass</div>
      </td>
    </tr>
    <tr>
      <td style="padding:32px 28px;">
        <div style="display:inline-block;background:#EEF2FF;border:1px solid #c7d2fe;color:#3730A3;font-size:12px;font-weight:700;padding:6px 12px;border-radius:999px;margin-bottom:16px;">
          REGISTRATION VERIFIED &bull; ${escapeHtml(registrationCode)}
        </div>
        <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#0F172A;">Congratulations!</h1>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">
          Hi <strong>${escapeHtml(studentName)}</strong>,
        </p>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">
          Your college fest registration has been successfully verified.
        </p>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">
          Your FestPass Digital ID Card is ready.
        </p>
        <p style="margin:0 0 26px;font-size:15px;line-height:1.6;color:#334155;">
          Click the button below to view your ID Card and Food Collection QR Code.
        </p>
        <div style="text-align:center;margin:28px 0;">
          <a href="${escapeHtml(verificationUrl)}"
             style="display:inline-block;background:linear-gradient(135deg,#0F172A 0%,#4338CA 100%);color:#FDE68A;text-decoration:none;font-weight:800;font-size:15px;padding:14px 34px;border-radius:12px;letter-spacing:0.5px;box-shadow:0 8px 20px rgba(67,56,202,0.3);">
            VIEW MY FESTPASS
          </a>
        </div>
        <div style="background:#EEF2FF;border:1px solid #c7d2fe;border-radius:12px;padding:14px 16px;font-size:13px;color:#1E1B4B;line-height:1.5;">
          <strong>Food Collection Policy:</strong> Your Food QR allows a maximum of <strong>3 scans total</strong>. Show your QR at the food counter during the fest.
        </div>
      </td>
    </tr>
    <tr>
      <td style="background:#0F172A;color:#FDE68A;padding:16px 28px;text-align:center;font-size:12px;">
        FestPass &bull; Dream &middot; Participate &middot; Celebrate
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function buildRejectionEmailContent({ studentName, registrationCode, reason }) {
  const subject = 'Update on Your FestPass Registration';
  const safeReason = reason ? reason.trim() : 'Your submitted details could not be verified at this time.';

  const text = [
    `Hello ${studentName},`,
    '',
    `Your FestPass registration (${registrationCode}) was not approved.`,
    `Reason: ${safeReason}`,
    '',
    'If you believe this is a mistake, please contact the college fest organizing committee.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#0F172A;padding:24px;text-align:center;color:#FDE68A;font-size:22px;font-weight:800;border-bottom:3px solid #F59E0B;">
        &#9889; FestPass
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h2 style="margin:0 0 12px;color:#172033;">Registration Update</h2>
        <p style="font-size:15px;line-height:1.6;color:#334155;">Hello <strong>${escapeHtml(studentName)}</strong>,</p>
        <p style="font-size:15px;line-height:1.6;color:#334155;">
          Your FestPass registration (<strong>${escapeHtml(registrationCode)}</strong>) was not approved.
        </p>
        <p style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px 14px;color:#991b1b;font-size:14px;">
          <strong>Details:</strong> ${escapeHtml(safeReason)}
        </p>
        <p style="font-size:14px;color:#64748b;">Please contact the fest helpdesk if you need assistance.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

async function getActiveEmailConfig() {
  const res = await query('SELECT config, updated_at FROM integration_settings WHERE key = $1', [
    EMAIL_SETTING_KEY,
  ]);
  const saved = res.rows[0]?.config || null;

  if (!saved) {
    return {
      provider: env.emailProvider,
      emailFrom: env.emailFrom,
      smtpHost: env.smtp.host || 'smtp.gmail.com',
      smtpPort: env.smtp.port || 587,
      smtpSecure: Boolean(env.smtp.secure),
      smtpUser: env.smtp.user || '',
      smtpPass: env.smtp.pass || '',
      resendApiKey: env.resendApiKey || '',
      updatedAt: null,
    };
  }

  let decryptedSmtpPass = env.smtp.pass || '';
  if (saved.smtpPassEncrypted) {
    try {
      decryptedSmtpPass = decryptSecret(saved.smtpPassEncrypted);
    } catch {
      decryptedSmtpPass = '';
    }
  }

  let decryptedResendKey = env.resendApiKey || '';
  if (saved.resendApiKeyEncrypted) {
    try {
      decryptedResendKey = decryptSecret(saved.resendApiKeyEncrypted);
    } catch {
      decryptedResendKey = '';
    }
  }

  let decryptedBrevoKey = process.env.BREVO_API_KEY || '';
  if (saved.brevoApiKeyEncrypted) {
    try {
      decryptedBrevoKey = decryptSecret(saved.brevoApiKeyEncrypted);
    } catch {
      decryptedBrevoKey = '';
    }
  }

  let decryptedGasSecret = process.env.GAS_EMAIL_SECRET || '';
  if (saved.gasSecretEncrypted) {
    try {
      decryptedGasSecret = decryptSecret(saved.gasSecretEncrypted);
    } catch {
      decryptedGasSecret = '';
    }
  }

  return {
    provider: (saved.provider || env.emailProvider || 'preview').toLowerCase(),
    emailFrom: saved.emailFrom || env.emailFrom,
    smtpHost: saved.smtpHost || 'smtp.gmail.com',
    smtpPort: Number(saved.smtpPort) || 587,
    smtpSecure: Boolean(saved.smtpSecure),
    smtpUser: saved.smtpUser || '',
    smtpPass: decryptedSmtpPass,
    resendApiKey: decryptedResendKey,
    brevoApiKey: decryptedBrevoKey,
    gasWebhookUrl: saved.gasWebhookUrl || process.env.GAS_EMAIL_URL || '',
    gasSecret: decryptedGasSecret,
    updatedAt: res.rows[0]?.updated_at || null,
  };
}

async function getEmailSettingsForAdmin() {
  const cfg = await getActiveEmailConfig();
  const logsRes = await query(
    `SELECT id, recipient_email, subject, provider, delivery_status, error_message, sent_at
     FROM email_logs
     ORDER BY sent_at DESC
     LIMIT 25`
  );
  return {
    settings: {
      provider: cfg.provider,
      emailFrom: cfg.emailFrom,
      smtpHost: cfg.smtpHost,
      smtpPort: cfg.smtpPort,
      smtpSecure: cfg.smtpSecure,
      smtpUser: cfg.smtpUser,
      gasWebhookUrl: cfg.gasWebhookUrl,
      hasSmtpPass: Boolean(cfg.smtpPass),
      hasResendApiKey: Boolean(cfg.resendApiKey),
      hasBrevoApiKey: Boolean(cfg.brevoApiKey),
      hasGasSecret: Boolean(cfg.gasSecret),
      updatedAt: cfg.updatedAt,
    },
    recentLogs: logsRes.rows,
  };
}

async function saveEmailSettings(payload, adminUser, ipAddress) {
  const current = await getActiveEmailConfig();
  const provider = String(payload.provider || current.provider || 'preview').toLowerCase();
  if (!['preview', 'smtp', 'resend', 'brevo', 'gas'].includes(provider)) {
    throw new AppError('Email provider must be preview, smtp, resend, brevo, or gas.', 400);
  }

  const nextSmtpUser = payload.smtpUser !== undefined ? String(payload.smtpUser).trim() : current.smtpUser;
  const nextSmtpHost =
    payload.smtpHost !== undefined ? String(payload.smtpHost).trim() : current.smtpHost || 'smtp.gmail.com';
  const nextSmtpPort = Number(payload.smtpPort) || current.smtpPort || 587;
  const nextSmtpSecure =
    payload.smtpSecure !== undefined ? Boolean(payload.smtpSecure) : Boolean(current.smtpSecure);

  // Strip spaces in Gmail App Passwords (e.g. "abcd efgh ijkl mnop" -> "abcdefghijklmnop")
  const rawSmtpPassInput =
    payload.smtpPass && String(payload.smtpPass).trim() !== ''
      ? String(payload.smtpPass).replace(/\s+/g, '')
      : current.smtpPass;

  const rawResendInput =
    payload.resendApiKey && String(payload.resendApiKey).trim() !== ''
      ? String(payload.resendApiKey).trim()
      : current.resendApiKey;

  const rawBrevoInput =
    payload.brevoApiKey && String(payload.brevoApiKey).trim() !== ''
      ? String(payload.brevoApiKey).trim()
      : current.brevoApiKey;

  const nextGasUrl =
    payload.gasWebhookUrl !== undefined
      ? String(payload.gasWebhookUrl).trim()
      : current.gasWebhookUrl;

  const rawGasSecretInput =
    payload.gasSecret && String(payload.gasSecret).trim() !== ''
      ? String(payload.gasSecret).trim()
      : current.gasSecret;

  let nextFrom =
    payload.emailFrom !== undefined ? String(payload.emailFrom).trim() : current.emailFrom;
  if (
    (provider === 'smtp' || provider === 'brevo' || provider === 'gas') &&
    nextSmtpUser &&
    (!nextFrom || nextFrom.includes('festpass.local'))
  ) {
    nextFrom = `FestPass <${nextSmtpUser}>`;
  }

  if (provider === 'smtp' && (!nextSmtpHost || !nextSmtpUser || !rawSmtpPassInput)) {
    throw new AppError('SMTP Host, Email/Username, and App Password are required for SMTP.', 400);
  }
  if (provider === 'resend' && !rawResendInput) {
    throw new AppError('Resend API Key is required when using Resend.', 400);
  }
  if (provider === 'brevo' && !rawBrevoInput) {
    throw new AppError('Brevo API Key is required when using Brevo.', 400);
  }
  if (provider === 'gas' && !nextGasUrl) {
    throw new AppError('Google Apps Script Web App URL is required.', 400);
  }

  const stored = {
    provider,
    emailFrom: nextFrom || env.emailFrom,
    smtpHost: nextSmtpHost,
    smtpPort: nextSmtpPort,
    smtpSecure: nextSmtpSecure,
    smtpUser: nextSmtpUser,
    gasWebhookUrl: nextGasUrl,
    smtpPassEncrypted: rawSmtpPassInput ? encryptSecret(rawSmtpPassInput) : null,
    resendApiKeyEncrypted: rawResendInput ? encryptSecret(rawResendInput) : null,
    brevoApiKeyEncrypted: rawBrevoInput ? encryptSecret(rawBrevoInput) : null,
    gasSecretEncrypted: rawGasSecretInput ? encryptSecret(rawGasSecretInput) : null,
  };

  await query(
    `INSERT INTO integration_settings (key, config, updated_by, updated_at)
     VALUES ($1, $2::jsonb, $3, NOW())
     ON CONFLICT (key) DO UPDATE
       SET config = EXCLUDED.config,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
    [EMAIL_SETTING_KEY, JSON.stringify(stored), adminUser?.id || null]
  );

  if (adminUser) {
    await logAdminAction(
      { query },
      {
        adminUser,
        action: 'UPDATE_EMAIL_SETTINGS',
        targetType: 'integration_settings',
        targetId: EMAIL_SETTING_KEY,
        details: { provider, smtpHost: nextSmtpHost, smtpUser: nextSmtpUser },
        ipAddress,
      }
    );
  }

  return getEmailSettingsForAdmin();
}

function parseSenderHeader(emailFrom) {
  const raw = String(emailFrom || '').trim();
  const match = raw.match(/^(.*)<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, '') || 'FestPass',
      email: match[2].trim(),
    };
  }
  return { name: 'FestPass', email: raw || 'noreply@festpass.local' };
}

async function dispatchEmail({ to, subject, text, html }) {
  const cfg = await getActiveEmailConfig();
  const provider = cfg.provider;

  if (provider === 'gas' && cfg.gasWebhookUrl) {
    const sender = parseSenderHeader(cfg.emailFrom);
    const res = await fetch(cfg.gasWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: cfg.gasSecret || '',
        to,
        subject,
        text,
        html,
        fromName: sender.name || 'FestPass',
      }),
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });
    const rawText = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
    if (!res.ok || !parsed || parsed.ok === false) {
      throw new Error(
        parsed?.error ||
          (rawText.includes('<html')
            ? 'Google Apps Script returned HTML instead of JSON. Ensure Web App access is set to "Anyone".'
            : `Apps Script HTTP ${res.status}`)
      );
    }
    return { provider: 'gas', deliveryStatus: 'SENT', messageId: parsed.messageId || null };
  }

  if (provider === 'brevo' && cfg.brevoApiKey) {
    const sender = parseSenderHeader(cfg.emailFrom);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': cfg.brevoApiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const brevoMsg = String(data.message || `Brevo API error (${res.status})`);
      if (res.status === 401 || /key not found|unauthorized/i.test(brevoMsg)) {
        throw new Error(
          'Brevo rejected the API key. Create an xkeysib-... key in Brevo (SMTP & API → API Keys) and paste it here.'
        );
      }
      if (/sender|not valid|unverified/i.test(brevoMsg)) {
        throw new Error(
          `Brevo sender "${sender.email}" is not verified. In Brevo, verify that email under Senders, Domains & IPs → Senders.`
        );
      }
      throw new Error(brevoMsg);
    }
    return { provider: 'brevo', deliveryStatus: 'SENT', messageId: data.messageId || null };
  }

  if (provider === 'resend' && cfg.resendApiKey) {
    const resend = new Resend(cfg.resendApiKey);
    const response = await resend.emails.send({
      from: cfg.emailFrom,
      to: [to],
      subject,
      text,
      html,
    });
    if (response.error) {
      throw new Error(response.error.message || 'Resend email delivery failed');
    }
    return { provider: 'resend', deliveryStatus: 'SENT', messageId: response.data?.id || null };
  }

  if (provider === 'smtp' && cfg.smtpHost && cfg.smtpUser && cfg.smtpPass) {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: cfg.smtpUser,
        pass: cfg.smtpPass,
      },
    });
    const info = await transporter.sendMail({
      from: cfg.emailFrom,
      to,
      subject,
      text,
      html,
    });
    return { provider: 'smtp', deliveryStatus: 'SENT', messageId: info.messageId || null };
  }

  // Preview mode when no external email credentials are configured
  return {
    provider: 'preview',
    deliveryStatus: 'PREVIEW_LOGGED',
    messageId: null,
  };
}

function formatEmailDeliveryError(err) {
  const msg = String(err?.message || 'Unknown email delivery error');
  if (
    msg.includes('Connection timeout') ||
    msg.includes('ETIMEDOUT') ||
    err?.code === 'ETIMEDOUT'
  ) {
    return 'SMTP connection timed out (Render Free web services block outbound SMTP ports 25, 465, and 587). Switch to Gmail HTTPS (Apps Script), Brevo API, or Resend API in Email Settings.';
  }
  if (msg.includes('534-5.7.9') || msg.includes('InvalidSecondFactor') || msg.includes('Application-specific password')) {
    return 'Gmail rejected your normal password: an App Password is required. Turn on 2-Step Verification in your Google Account, create a 16-digit App Password at myaccount.google.com/apppasswords, and paste it here.';
  }
  if (msg.includes('535-5.7.8') || msg.includes('BadCredentials') || msg.includes('Username and Password not accepted')) {
    return 'Gmail SMTP rejected the email or App Password. Double-check your Gmail address and 16-digit App Password (no extra characters).';
  }
  return `Email delivery failed: ${msg}`;
}

async function sendTestEmail(to) {
  const recipient = String(to || '').trim();
  if (!recipient || !recipient.includes('@')) {
    throw new AppError('Please enter a valid recipient email address for the test email.', 400);
  }

  const cfg = await getActiveEmailConfig();
  if (cfg.provider === 'preview') {
    throw new AppError(
      'Email provider is currently set to Preview Mode. Select Gmail / SMTP or Resend and save your credentials first.',
      400
    );
  }

  let result;
  try {
    result = await dispatchEmail({
      to: recipient,
      subject: 'FestPass Test Email — Delivery Confirmed',
      text: 'Your FestPass email integration is configured and sending live emails properly!',
      html: '<div style="font-family:sans-serif;padding:20px;border:1px solid #d1fae5;border-radius:12px;"><h2 style="color:#004D32;margin:0 0 8px;">FestPass Live Email Working!</h2><p style="color:#334155;">Your SMTP / Resend configuration delivered this message successfully.</p></div>',
    });
  } catch (err) {
    const friendlyMsg = formatEmailDeliveryError(err);
    await query(
      `INSERT INTO email_logs (registration_id, recipient_email, subject, provider, delivery_status, verification_url_preview, error_message)
       VALUES (NULL, $1, $2, $3, 'FAILED', NULL, $4)`,
      [recipient, 'FestPass Test Email — Delivery Confirmed', cfg.provider, friendlyMsg]
    );
    throw new AppError(friendlyMsg, 400);
  }

  await query(
    `INSERT INTO email_logs (registration_id, recipient_email, subject, provider, delivery_status, verification_url_preview, error_message)
     VALUES (NULL, $1, $2, $3, $4, NULL, NULL)`,
    [recipient, 'FestPass Test Email — Delivery Confirmed', result.provider, result.deliveryStatus]
  );

  return result;
}

async function sendApprovalEmail({ registrationId, to, studentName, registrationCode, verificationUrl }) {
  const { subject, text, html } = buildApprovalEmailContent({
    studentName,
    registrationCode,
    verificationUrl,
  });

  const cfg = await getActiveEmailConfig();
  let result;
  let errorMessage = null;
  try {
    result = await dispatchEmail({ to, subject, text, html });
  } catch (err) {
    errorMessage = formatEmailDeliveryError(err);
    result = { provider: cfg.provider, deliveryStatus: 'FAILED', messageId: null };
  }

  const shouldStorePreview =
    result.provider === 'preview' ||
    result.deliveryStatus === 'FAILED' ||
    env.nodeEnv !== 'production';

  await query(
    `INSERT INTO email_logs (registration_id, recipient_email, subject, provider, delivery_status, verification_url_preview, error_message)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      registrationId,
      to,
      subject,
      result.provider,
      result.deliveryStatus,
      shouldStorePreview ? verificationUrl : null,
      errorMessage,
    ]
  );

  return {
    ...result,
    errorMessage,
    ...(shouldStorePreview ? { verificationUrlPreview: verificationUrl } : {}),
  };
}

async function sendRejectionEmail({ registrationId, to, studentName, registrationCode, reason }) {
  const { subject, text, html } = buildRejectionEmailContent({
    studentName,
    registrationCode,
    reason,
  });

  const cfg = await getActiveEmailConfig();
  let result;
  let errorMessage = null;
  try {
    result = await dispatchEmail({ to, subject, text, html });
  } catch (err) {
    errorMessage = formatEmailDeliveryError(err);
    result = { provider: cfg.provider, deliveryStatus: 'FAILED', messageId: null };
  }

  await query(
    `INSERT INTO email_logs (registration_id, recipient_email, subject, provider, delivery_status, verification_url_preview, error_message)
     VALUES ($1, $2, $3, $4, $5, NULL, $6)`,
    [registrationId, to, subject, result.provider, result.deliveryStatus, errorMessage]
  );

  return { ...result, errorMessage };
}

module.exports = {
  getEmailSettingsForAdmin,
  saveEmailSettings,
  sendTestEmail,
  sendApprovalEmail,
  sendRejectionEmail,
};
