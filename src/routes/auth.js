const express = require('express');
const env = require('../config/env');
const { verifyCredentials, ROLE_DESCRIPTIONS } = require('../config/users');
const { COOKIE_NAME, signToken, authenticate } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { parseCleanString } = require('../middleware/validators');

const router = express.Router();

// POST /api/auth/login
router.post('/login', (req, res, next) => {
  try {
    const username = parseCleanString(req.body.username, 'username', { required: true, maxLength: 40 });
    const password = parseCleanString(req.body.password, 'password', { required: true, maxLength: 100 });

    const user = verifyCredentials(username, password);
    if (!user) {
      throw new AppError(401, 'Username atau password salah.', 'INVALID_CREDENTIALS');
    }

    const token = signToken(user);

    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: env.nodeEnv === 'production',
      maxAge: env.auth.ttlSeconds * 1000,
      path: '/'
    });

    res.json({
      success: true,
      data: {
        user,
        token
      }
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/'
  });
  res.json({ success: true, message: 'Berhasil keluar dari sesi.' });
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  res.json({
    success: true,
    data: {
      user: req.user
    }
  });
});

// GET /api/auth/roles — Matriks RBAC untuk transparansi & uji akses
router.get('/roles', authenticate, (_req, res) => {
  res.json({
    success: true,
    data: ROLE_DESCRIPTIONS
  });
});

module.exports = router;
