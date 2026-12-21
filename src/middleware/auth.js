const crypto = require('crypto');
const env = require('../config/env');
const { ROLE_DESCRIPTIONS } = require('../config/users');
const { AppError } = require('./errorHandler');

const COOKIE_NAME = 'tp_token';

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signToken(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.username,
    nama: user.nama,
    role: user.role,
    iat: nowSec,
    exp: nowSec + env.auth.ttlSeconds
  };
  const headerB64 = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const data = `${headerB64}.${payloadB64}`;
  const sigB64 = toBase64Url(
    crypto.createHmac('sha256', env.auth.secret).update(data).digest()
  );
  return `${data}.${sigB64}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const data = `${headerB64}.${payloadB64}`;
  const expectedSig = toBase64Url(
    crypto.createHmac('sha256', env.auth.secret).update(data).digest()
  );

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(fromBase64Url(payloadB64));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.role || !ROLE_DESCRIPTIONS[payload.role]) return null;
    if (typeof payload.exp !== 'number' || payload.exp < nowSec) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function parseCookieToken(cookieHeader) {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return parseCookieToken(req.headers.cookie);
}

/**
 * Middleware Autentikasi: memastikan request membawa session token valid.
 */
function authenticate(req, _res, next) {
  const token = extractToken(req);
  const payload = verifyToken(token);
  if (!payload) {
    return next(
      new AppError(401, 'Autentikasi diperlukan. Silakan login terlebih dahulu.', 'UNAUTHORIZED')
    );
  }
  const meta = ROLE_DESCRIPTIONS[payload.role];
  req.user = {
    username: payload.sub,
    nama: payload.nama,
    role: payload.role,
    role_label: meta.label,
    permissions: meta.permissions
  };
  return next();
}

/**
 * Middleware Otorisasi (RBAC): membatasi endpoint hanya untuk peran tertentu.
 */
function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Autentikasi diperlukan.', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Akses ditolak: peran ${req.user.role} tidak memiliki izin untuk aksi ini.`,
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

module.exports = {
  COOKIE_NAME,
  signToken,
  verifyToken,
  authenticate,
  authorize
};
