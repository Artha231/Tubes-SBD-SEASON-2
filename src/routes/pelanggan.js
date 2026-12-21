const express = require('express');
const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/users');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { getNextId } = require('../utils/idGenerator');
const {
  parsePositiveInt,
  parseCleanString,
  parseBoundedLimit
} = require('../middleware/validators');

const router = express.Router();
router.use(authenticate);

// GET /api/pelanggan?search=&limit=50
router.get('/', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.ANALIS), async (req, res, next) => {
  try {
    const limit = parseBoundedLimit(req.query.limit, 50, 100);
    const search = parseCleanString(req.query.search, 'search', {
      required: false,
      maxLength: 80
    });

    const params = [];
    let whereClause = '';
    if (search) {
      whereClause = 'WHERE nama LIKE ? OR kota LIKE ?';
      const pattern = `%${search}%`;
      params.push(pattern, pattern);
    }

    params.push(limit);
    const [rows] = await pool.execute(
      `SELECT id_pelanggan, nama, kota
       FROM pelanggan
       ${whereClause}
       ORDER BY id_pelanggan ASC
       LIMIT ?`,
      params
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/pelanggan/:id
router.get('/:id', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.ANALIS), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_pelanggan');
    const [rows] = await pool.execute(
      'SELECT id_pelanggan, nama, kota FROM pelanggan WHERE id_pelanggan = ?',
      [id]
    );
    if (rows.length === 0) {
      throw new AppError(404, 'Pelanggan tidak ditemukan.', 'NOT_FOUND');
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /api/pelanggan
router.post('/', authorize(ROLES.ADMIN, ROLES.KASIR), async (req, res, next) => {
  try {
    const nama = parseCleanString(req.body.nama, 'nama', { required: true, maxLength: 80 });
    const kota = parseCleanString(req.body.kota, 'kota', { required: false, maxLength: 40 });

    const created = await withTransaction(async (conn) => {
      const id = req.body.id_pelanggan !== undefined && req.body.id_pelanggan !== ''
        ? parsePositiveInt(req.body.id_pelanggan, 'id_pelanggan')
        : await getNextId(conn, 'pelanggan');

      await conn.execute(
        'INSERT INTO pelanggan (id_pelanggan, nama, kota) VALUES (?, ?, ?)',
        [id, nama, kota]
      );
      return { id_pelanggan: id, nama, kota };
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// PUT /api/pelanggan/:id
router.put('/:id', authorize(ROLES.ADMIN, ROLES.KASIR), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_pelanggan');
    const nama = parseCleanString(req.body.nama, 'nama', { required: true, maxLength: 80 });
    const kota = parseCleanString(req.body.kota, 'kota', { required: false, maxLength: 40 });

    const [result] = await pool.execute(
      'UPDATE pelanggan SET nama = ?, kota = ? WHERE id_pelanggan = ?',
      [nama, kota, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError(404, 'Pelanggan tidak ditemukan.', 'NOT_FOUND');
    }

    res.json({
      success: true,
      data: { id_pelanggan: id, nama, kota }
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/pelanggan/:id
router.delete('/:id', authorize(ROLES.ADMIN), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_pelanggan');

    // Cek relasi pesanan terlebih dahulu untuk respons yang jelas
    const [refs] = await pool.execute(
      'SELECT 1 AS exists_flag FROM pesanan WHERE id_pelanggan = ? LIMIT 1',
      [id]
    );
    if (refs.length > 0) {
      throw new AppError(
        409,
        'Pelanggan tidak dapat dihapus karena masih memiliki riwayat pesanan.',
        'FOREIGN_KEY_REFERENCED'
      );
    }

    const [result] = await pool.execute(
      'DELETE FROM pelanggan WHERE id_pelanggan = ?',
      [id]
    );
    if (result.affectedRows === 0) {
      throw new AppError(404, 'Pelanggan tidak ditemukan.', 'NOT_FOUND');
    }

    res.json({ success: true, message: 'Pelanggan berhasil dihapus.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
