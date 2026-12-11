const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { signAuthToken, requireRole } = require('../middleware/auth');
const { loginSchema, formatZodError } = require('../middleware/validate');
const env = require('../config/env');

const router = express.Router();

async function findAccountByIdentifier(table, identifier) {
  const normalized = identifier.trim().toLowerCase();
  const res = await query(
    `SELECT * FROM ${table} WHERE LOWER(username) = $1 OR LOWER(email) = $1 LIMIT 1`,
    [normalized]
  );
  return res.rows[0] || null;
}

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const { identifier, password, role: requestedRole } = parsed.data;

    let account = null;
    let role = null;

    if (requestedRole === 'admin') {
      account = await findAccountByIdentifier('admin_users', identifier);
      role = 'admin';
    } else if (requestedRole === 'scanner') {
      account = await findAccountByIdentifier('scanner_users', identifier);
      role = 'scanner';
    } else {
      const adminAcc = await findAccountByIdentifier('admin_users', identifier);
      if (adminAcc) {
        account = adminAcc;
        role = 'admin';
      } else {
        const scannerAcc = await findAccountByIdentifier('scanner_users', identifier);
        if (scannerAcc) {
          account = scannerAcc;
          role = 'scanner';
        }
      }
    }

    if (!account) {
      if (requestedRole === 'admin') {
        const scannerMatch = await findAccountByIdentifier('scanner_users', identifier);
        if (scannerMatch && (await bcrypt.compare(password, scannerMatch.password_hash))) {
          return res.status(403).json({
            error: 'This account belongs to Food Scanner. Please switch to the Food Scanner tab to sign in.',
          });
        }
      } else if (requestedRole === 'scanner') {
        const adminMatch = await findAccountByIdentifier('admin_users', identifier);
        if (adminMatch && (await bcrypt.compare(password, adminMatch.password_hash))) {
          return res.status(403).json({
            error: 'This account belongs to Admin. Please switch to the "Admin" tab above to sign in.',
          });
        }
      }
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (!account.is_active) {
      return res.status(403).json({ error: 'This account has been deactivated.' });
    }

    const validPassword = await bcrypt.compare(password, account.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const table = role === 'admin' ? 'admin_users' : 'scanner_users';
    await query(`UPDATE ${table} SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, [
      account.id,
    ]);

    const token = signAuthToken(account, role);

    res.cookie('festpass_token', token, {
      httpOnly: true,
      sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 12 * 60 * 60 * 1000,
    });

    return res.json({
      token,
      user: {
        id: account.id,
        role,
        username: account.username,
        email: account.email,
        fullName: account.full_name,
        counterName: account.counter_name || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireRole('admin', 'scanner'), (req, res) => {
  res.json({ user: req.user });
});

router.post('/logout', (req, res) => {
  res.clearCookie('festpass_token', {
    httpOnly: true,
    sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
    secure: env.nodeEnv === 'production',
  });
  res.json({ message: 'Signed out successfully.' });
});

module.exports = router;
