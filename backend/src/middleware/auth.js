const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { query } = require('../config/db');

function signAuthToken(user, role) {
  return jwt.sign(
    {
      sub: user.id,
      role,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.festpass_token) {
    return req.cookies.festpass_token;
  }
  return null;
}

function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const token = extractToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      let payload;
      try {
        payload = jwt.verify(token, env.jwtSecret);
      } catch (_) {
        return res.status(401).json({ error: 'Session expired or invalid token.' });
      }

      if (!allowedRoles.includes(payload.role)) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
      }

      const table = payload.role === 'admin' ? 'admin_users' : 'scanner_users';
      const userRes = await query(
        `SELECT id, username, email, full_name, is_active${
          payload.role === 'scanner' ? ', counter_name' : ''
        } FROM ${table} WHERE id = $1`,
        [payload.sub]
      );

      const user = userRes.rows[0];
      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Account is disabled or no longer exists.' });
      }

      req.user = {
        id: user.id,
        role: payload.role,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        counterName: user.counter_name || null,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  signAuthToken,
  requireRole,
  extractToken,
};
