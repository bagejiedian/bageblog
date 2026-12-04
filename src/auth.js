const crypto = require('crypto');
const { getSetting } = require('./db');
const models = require('./models');

const COOKIE_NAME = 'bage_auth';
const SESSION_DAYS = 7;

function getSecret() {
  const s = getSetting('session_secret');
  if (!s) throw new Error('session_secret is missing from settings; re-create/seed the database.');
  return s;
}

function safeEqual(a, b) {
  const ba = Buffer.from(a); const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// token format: <userId>.<expiresAt>.<hmacSignature>
function sign(userId) {
  const expires = Date.now() + SESSION_DAYS * 24 * 3600 * 1000;
  const payload = `${userId}.${expires}`;
  const sig = crypto.createHmac('sha256', getSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [userId, expires, sig] = parts;
  const expected = crypto.createHmac('sha256', getSecret()).update(`${userId}.${expires}`).digest('hex');
  if (!safeEqual(sig, expected)) return null;
  const exp = parseInt(expires, 10);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  const id = parseInt(userId, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function authMiddleware(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  const userId = verify(token);
  req.user = userId ? models.getUserById(userId) : null;
  next();
}

function setAuthCookie(res, userId) {
  res.cookie(COOKIE_NAME, sign(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DAYS * 24 * 3600 * 1000
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME);
}

// only allow same-origin relative redirects (blocks //host, /\host, protocol-relative and absolute)
function safeNext(next, fallback = '/') {
  if (!next || typeof next !== 'string') return fallback;
  try {
    const u = new URL(next, 'http://localhost');
    if (u.host !== 'localhost') return fallback;
    return u.pathname + u.search;
  } catch {
    return fallback;
  }
}

// require login for front-end actions (redirects to /login with next)
function requireLogin(req, res, next) {
  if (req.user) return next();
  const nextUrl = encodeURIComponent(req.originalUrl || '/');
  return res.redirect('/login?next=' + nextUrl);
}

// require an admin session (redirects to /admin/login)
function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') return next();
  return res.redirect('/admin/login');
}

module.exports = {
  COOKIE_NAME,
  authMiddleware,
  setAuthCookie,
  clearAuthCookie,
  sign,
  verify,
  safeNext,
  requireLogin,
  requireAdmin
};
