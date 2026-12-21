const { AppError } = require('./errorHandler');

/**
 * Memastikan nilai adalah bilangan bulat positif (> 0).
 */
function parsePositiveInt(raw, fieldName) {
  if (raw === undefined || raw === null || raw === '') {
    throw new AppError(400, `${fieldName} wajib diisi.`, 'VALIDATION_ERROR');
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new AppError(400, `${fieldName} harus berupa bilangan bulat positif.`, 'VALIDATION_ERROR');
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new AppError(400, `${fieldName} harus lebih besar dari 0.`, 'VALIDATION_ERROR');
  }
  return num;
}

/**
 * Memastikan nilai adalah bilangan bulat non-negatif (>= 0).
 */
function parseNonNegativeInt(raw, fieldName) {
  if (raw === undefined || raw === null || raw === '') {
    throw new AppError(400, `${fieldName} wajib diisi.`, 'VALIDATION_ERROR');
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new AppError(400, `${fieldName} harus berupa bilangan bulat >= 0.`, 'VALIDATION_ERROR');
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(num) || num < 0) {
    throw new AppError(400, `${fieldName} tidak boleh bernilai negatif.`, 'VALIDATION_ERROR');
  }
  return num;
}

/**
 * Memastikan nilai adalah angka desimal non-negatif untuk harga/total.
 */
function parsePrice(raw, fieldName) {
  if (raw === undefined || raw === null || raw === '') {
    throw new AppError(400, `${fieldName} wajib diisi.`, 'VALIDATION_ERROR');
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 9999999999.99) {
    throw new AppError(400, `${fieldName} harus berupa angka valid antara 0 dan 9.999.999.999,99.`, 'VALIDATION_ERROR');
  }
  return Math.round(num * 100) / 100;
}

/**
 * Memvalidasi string wajib dengan batas panjang sesuai kolom MySQL.
 */
function parseCleanString(raw, fieldName, { required = true, maxLength = 80 } = {}) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw new AppError(400, `${fieldName} wajib diisi.`, 'VALIDATION_ERROR');
    }
    return null;
  }
  const trimmed = String(raw).trim();
  if (required && trimmed.length === 0) {
    throw new AppError(400, `${fieldName} tidak boleh kosong.`, 'VALIDATION_ERROR');
  }
  if (!required && trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new AppError(400, `${fieldName} maksimal ${maxLength} karakter.`, 'VALIDATION_ERROR');
  }
  return trimmed;
}

/**
 * Memvalidasi format tanggal YYYY-MM-DD (opsional).
 */
function parseDateParam(raw, fieldName) {
  if (raw === undefined || raw === null || raw === '') return null;
  const str = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    throw new AppError(400, `${fieldName} harus berformat YYYY-MM-DD.`, 'VALIDATION_ERROR');
  }
  const d = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, `${fieldName} bukan tanggal yang valid.`, 'VALIDATION_ERROR');
  }
  return str;
}

/**
 * Membatasi limit pagination agar query tidak mengembalikan ratusan ribu baris sekaligus.
 */
function parseBoundedLimit(raw, defaultLimit = 20, maxLimit = 100) {
  if (raw === undefined || raw === null || raw === '') return defaultLimit;
  const num = parsePositiveInt(raw, 'limit');
  return Math.min(num, maxLimit);
}

module.exports = {
  parsePositiveInt,
  parseNonNegativeInt,
  parsePrice,
  parseCleanString,
  parseDateParam,
  parseBoundedLimit
};
