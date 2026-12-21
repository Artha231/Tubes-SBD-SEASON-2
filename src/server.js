const app = require('./app');
const env = require('./config/env');
const { pool, checkHealth } = require('./config/db');

async function startServer() {
  try {
    const db = await checkHealth();
    console.log(
      `[DB] Terhubung ke MySQL ${db.mysql_version} (${db.active_database}) di ${env.db.host}:${env.db.port}`
    );
  } catch (err) {
    console.error('[DB] Peringatan awal koneksi MySQL gagal:', err.message);
  }

  const server = app.listen(env.port, () => {
    console.log(`[SERVER] Toko Pulih berjalan di http://localhost:${env.port}`);
  });

  const shutdown = async (signal) => {
    console.log(`\n[SERVER] Menerima ${signal}, menutup koneksi...`);
    server.close(async () => {
      try {
        await pool.end();
        console.log('[DB] Pool koneksi MySQL ditutup dengan aman.');
      } catch (err) {
        console.error('[DB] Gagal menutup pool:', err.message);
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
