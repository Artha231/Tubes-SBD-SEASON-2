const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const env = {
  port: parsePositiveInt(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parsePositiveInt(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '',
    database: process.env.DB_NAME || 'toko_pulih',
    poolLimit: Math.min(parsePositiveInt(process.env.DB_POOL_LIMIT, 10), 50)
  },
  auth: {
    secret: process.env.AUTH_SECRET || 'dev-only-toko-pulih-secret-key-change-me',
    ttlSeconds: parsePositiveInt(process.env.AUTH_TTL_SECONDS, 7200)
  }
};

if (!env.db.host || !env.db.user || !env.db.database) {
  throw new Error('Konfigurasi DB_HOST, DB_USER, dan DB_NAME wajib diisi pada .env');
}

module.exports = env;
