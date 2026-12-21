const express = require('express');
const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/users');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { getNextId } = require('../utils/idGenerator');
const {
  parsePositiveInt,
  parseNonNegativeInt,
  parsePrice,
  parseCleanString,
  parseBoundedLimit
} = require('../middleware/validators');

const router = express.Router();
router.use(authenticate);

// GET /api/produk?search=&limit=50
router.get('/', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.GUDANG, ROLES.ANALIS), async (req, res, next) => {
  try {
    const limit = parseBoundedLimit(req.query.limit, 50, 100);
    const search = parseCleanString(req.query.search, 'search', {
      required: false,
      maxLength: 80
    });

    const params = [];
    let whereClause = '';
    if (search) {
      whereClause = 'WHERE nama LIKE ?';
      params.push(`%${search}%`);
    }

    params.push(limit);
    const [rows] = await pool.execute(
      `SELECT id_produk, nama, harga, stok
       FROM produk
       ${whereClause}
       ORDER BY id_produk ASC
       LIMIT ?`,
      params
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/produk/:id
router.get('/:id', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.GUDANG, ROLES.ANALIS), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_produk');
    const [rows] = await pool.execute(
      'SELECT id_produk, nama, harga, stok FROM produk WHERE id_produk = ?',
      [id]
    );
    if (rows.length === 0) {
      throw new AppError(404, 'Produk tidak ditemukan.', 'NOT_FOUND');
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /api/produk
router.post('/', authorize(ROLES.ADMIN, ROLES.GUDANG), async (req, res, next) => {
  try {
    const nama = parseCleanString(req.body.nama, 'nama', { required: true, maxLength: 80 });
    const harga = parsePrice(req.body.harga, 'harga');
    const stok = parseNonNegativeInt(req.body.stok, 'stok');

    const created = await withTransaction(async (conn) => {
      const id = req.body.id_produk !== undefined && req.body.id_produk !== ''
        ? parsePositiveInt(req.body.id_produk, 'id_produk')
        : await getNextId(conn, 'produk');

      await conn.execute(
        'INSERT INTO produk (id_produk, nama, harga, stok) VALUES (?, ?, ?, ?)',
        [id, nama, harga, stok]
      );
      return { id_produk: id, nama, harga, stok };
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// PUT /api/produk/:id
router.put('/:id', authorize(ROLES.ADMIN, ROLES.GUDANG), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_produk');
    const nama = parseCleanString(req.body.nama, 'nama', { required: true, maxLength: 80 });
    const harga = parsePrice(req.body.harga, 'harga');
    const stok = parseNonNegativeInt(req.body.stok, 'stok');

    const [result] = await pool.execute(
      'UPDATE produk SET nama = ?, harga = ?, stok = ? WHERE id_produk = ?',
      [nama, harga, stok, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError(404, 'Produk tidak ditemukan.', 'NOT_FOUND');
    }

    res.json({
      success: true,
      data: { id_produk: id, nama, harga, stok }
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/produk/:id
router.delete('/:id', authorize(ROLES.ADMIN), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_produk');

    const [refs] = await pool.execute(
      'SELECT 1 AS exists_flag FROM detail_pesanan WHERE id_produk = ? LIMIT 1',
      [id]
    );
    if (refs.length > 0) {
      throw new AppError(
        409,
        'Produk tidak dapat dihapus karena sudah tercatat pada detail pesanan.',
        'FOREIGN_KEY_REFERENCED'
      );
    }

    const [result] = await pool.execute(
      'DELETE FROM produk WHERE id_produk = ?',
      [id]
    );
    if (result.affectedRows === 0) {
      throw new AppError(404, 'Produk tidak ditemukan.', 'NOT_FOUND');
    }

    res.json({ success: true, message: 'Produk berhasil dihapus.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
