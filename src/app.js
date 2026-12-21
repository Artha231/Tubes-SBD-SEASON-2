const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const env = require('./config/env');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const pelangganRoutes = require('./routes/pelanggan');
const produkRoutes = require('./routes/produk');
const pesananRoutes = require('./routes/pesanan');
const laporanRoutes = require('./routes/laporan');

const app = express();

// Security headers (CSP disesuaikan agar asset lokal frontend berjalan lancar)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"]
      }
    }
  })
);

// Pembatasan CORS hanya ke origin yang diizinkan pada .env
app.use((req, res, next) => {
  const allowedOrigin = env.corsOrigin;
  const reqOrigin = req.headers.origin;
  if (reqOrigin && reqOrigin === allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: '100kb' }));

// Rate limiter API (dapat dilonggarkan via BENCHMARK_MODE=true saat uji beban lokal)
if (process.env.BENCHMARK_MODE !== 'true') {
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak permintaan, silakan tunggu beberapa saat.'
      }
    }
  });
  app.use('/api', apiLimiter);

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'LOGIN_RATE_LIMITED',
        message: 'Terlalu banyak percobaan login. Silakan coba lagi nanti.'
      }
    }
  });
  app.use('/api/auth/login', loginLimiter);
}

// Static frontend
app.use(express.static(path.join(__dirname, '../public')));

// API Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/pelanggan', pelangganRoutes);
app.use('/api/produk', produkRoutes);
app.use('/api/pesanan', pesananRoutes);
app.use('/api/laporan', laporanRoutes);

app.use('/api', notFoundHandler);
app.use(errorHandler);

module.exports = app;
