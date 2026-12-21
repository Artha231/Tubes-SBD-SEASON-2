class AppError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message
   * @param {string} [code]
   */
  constructor(statusCode, message, code = 'APP_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Memetakan error MySQL (terutama constraint FK & duplicate key) ke respons HTTP yang aman.
 * Tidak membocorkan detail SQL mentah ke client.
 */
function mapMySQLError(err) {
  if (!err || !err.code) return null;

  switch (err.code) {
    case 'ER_DUP_ENTRY':
      return new AppError(409, 'Data dengan ID atau kunci tersebut sudah terdaftar.', 'DUPLICATE_ENTRY');
    case 'ER_ROW_IS_REFERENCED_2':
    case 'ER_ROW_IS_REFERENCED':
      return new AppError(
        409,
        'Data tidak dapat dihapus karena masih direferensikan oleh transaksi/tabel terkait.',
        'FOREIGN_KEY_REFERENCED'
      );
    case 'ER_NO_REFERENCED_ROW_2':
    case 'ER_NO_REFERENCED_ROW':
      return new AppError(
        400,
        'Referensi data induk (pelanggan atau produk) tidak ditemukan.',
        'FOREIGN_KEY_MISSING'
      );
    case 'ER_DATA_TOO_LONG':
      return new AppError(400, 'Panjang teks melebihi batas kolom database.', 'DATA_TOO_LONG');
    case 'ER_LOCK_WAIT_TIMEOUT':
    case 'ER_LOCK_DEADLOCK':
      return new AppError(503, 'Database sedang sibuk (lock contention), silakan coba kembali.', 'DB_CONTENTION');
    case 'ECONNREFUSED':
    case 'PROTOCOL_CONNECTION_LOST':
      return new AppError(503, 'Koneksi ke server MySQL tidak tersedia.', 'DB_UNAVAILABLE');
    default:
      return null;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`
    }
  });
}

function errorHandler(err, req, res, _next) {
  const mapped = err instanceof AppError ? err : mapMySQLError(err);
  const statusCode = mapped ? mapped.statusCode : 500;
  const code = mapped ? mapped.code : 'INTERNAL_ERROR';
  const message = mapped
    ? mapped.message
    : 'Terjadi kesalahan internal pada server.';

  if (statusCode >= 500) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err.code || err.message);
  }

  res.status(statusCode).json({
    success: false,
    error: { code, message }
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler
};
