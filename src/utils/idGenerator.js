const { AppError } = require('../middleware/errorHandler');

/**
 * Whitelist tabel & kolom primary key untuk generasi ID aman tanpa AUTO_INCREMENT.
 */
const ALLOWED_TABLES = Object.freeze({
  pelanggan: 'id_pelanggan',
  produk: 'id_produk',
  pesanan: 'id_pesanan'
});

/**
 * Mengambil ID berikutnya (MAX(id) + 1) di dalam transaksi aktif menggunakan FOR UPDATE.
 * Aman untuk skema toko_pulih yang tidak memakai AUTO_INCREMENT.
 * @param {import('mysql2/promise').PoolConnection} conn
 * @param {'pelanggan' | 'produk' | 'pesanan'} tableName
 * @returns {Promise<number>}
 */
async function getNextId(conn, tableName) {
  const idColumn = ALLOWED_TABLES[tableName];
  if (!idColumn) {
    throw new AppError(500, 'Tabel tidak diizinkan untuk generasi ID.', 'INVALID_TABLE');
  }
  const sql = `SELECT COALESCE(MAX(${idColumn}), 0) + 1 AS next_id FROM ${tableName} FOR UPDATE`;
  const [rows] = await conn.execute(sql);
  return Number(rows[0].next_id);
}

module.exports = { getNextId };
