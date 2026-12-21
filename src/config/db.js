const mysql = require('mysql2/promise');
const env = require('./env');

/**
 * Pool koneksi MySQL menggunakan mysql2/promise.
 * multipleStatements=false mencegah eksekusi multi-query (stacked SQL injection).
 */
const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: env.db.poolLimit,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  multipleStatements: false,
  decimalNumbers: true
});

/**
 * Menjalankan callback di dalam satu transaksi database ACID.
 * @param {(conn: import('mysql2/promise').PoolConnection) => Promise<T>} callback
 * @returns {Promise<T>}
 */
async function withTransaction(callback) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_) {
      // Abaikan error rollback jika koneksi sudah terputus
    }
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Mengecek konektivitas MySQL secara read-only.
 */
async function checkHealth() {
  const [rows] = await pool.execute(
    'SELECT 1 AS ok, VERSION() AS mysql_version, DATABASE() AS active_database'
  );
  return rows[0];
}

module.exports = {
  pool,
  withTransaction,
  checkHealth
};
