const express = require('express');
const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/users');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { getNextId } = require('../utils/idGenerator');
const {
  parsePositiveInt,
  parseDateParam,
  parseBoundedLimit
} = require('../middleware/validators');

const router = express.Router();
router.use(authenticate);

// GET /api/pesanan?limit=20&before_id=&after_id=&id_pelanggan=&start_date=&end_date=
router.get('/', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.GUDANG, ROLES.ANALIS), async (req, res, next) => {
  try {
    const limit = parseBoundedLimit(req.query.limit, 20, 100);
    const beforeId = req.query.before_id ? parsePositiveInt(req.query.before_id, 'before_id') : null;
    const afterId = req.query.after_id ? parsePositiveInt(req.query.after_id, 'after_id') : null;
    const idPelanggan = req.query.id_pelanggan ? parsePositiveInt(req.query.id_pelanggan, 'id_pelanggan') : null;
    const startDate = parseDateParam(req.query.start_date, 'start_date');
    const endDate = parseDateParam(req.query.end_date, 'end_date');

    if (beforeId && afterId) {
      throw new AppError(400, 'Gunakan salah satu dari before_id atau after_id.', 'VALIDATION_ERROR');
    }

    const conditions = [];
    const params = [];

    if (idPelanggan) {
      conditions.push('p.id_pelanggan = ?');
      params.push(idPelanggan);
    }
    if (startDate) {
      conditions.push('p.tanggal >= ?');
      params.push(`${startDate} 00:00:00`);
    }
    if (endDate) {
      conditions.push('p.tanggal < DATE_ADD(?, INTERVAL 1 DAY)');
      params.push(endDate);
    }

    let orderDir = 'DESC';
    let reverseRows = false;
    if (beforeId) {
      conditions.push('p.id_pesanan < ?');
      params.push(beforeId);
    } else if (afterId) {
      conditions.push('p.id_pesanan > ?');
      params.push(afterId);
      orderDir = 'ASC';
      reverseRows = true;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const fetchLimit = limit + 1;
    params.push(String(fetchLimit));

    const sql = `
      SELECT p.id_pesanan, p.id_pelanggan, pl.nama AS nama_pelanggan,
             pl.kota AS kota_pelanggan, p.tanggal, p.total
      FROM pesanan p
      LEFT JOIN pelanggan pl ON pl.id_pelanggan = p.id_pelanggan
      ${whereClause}
      ORDER BY p.id_pesanan ${orderDir}
      LIMIT ?
    `;

    const [rows] = await pool.execute(sql, params);
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    if (reverseRows) {
      items.reverse();
    }

    const nextBeforeId = items.length > 0 ? items[items.length - 1].id_pesanan : null;
    const nextAfterId = items.length > 0 ? items[0].id_pesanan : null;

    res.json({
      success: true,
      data: items,
      pagination: {
        limit,
        has_more: hasMore,
        next_before_id: nextBeforeId,
        next_after_id: nextAfterId
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/pesanan/:id
router.get('/:id', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.GUDANG, ROLES.ANALIS), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_pesanan');

    const [orders] = await pool.execute(
      `SELECT p.id_pesanan, p.id_pelanggan, pl.nama AS nama_pelanggan,
              pl.kota AS kota_pelanggan, p.tanggal, p.total
       FROM pesanan p
       LEFT JOIN pelanggan pl ON pl.id_pelanggan = p.id_pelanggan
       WHERE p.id_pesanan = ?`,
      [id]
    );

    if (orders.length === 0) {
      throw new AppError(404, 'Pesanan tidak ditemukan.', 'NOT_FOUND');
    }

    const [items] = await pool.execute(
      `SELECT dp.id_produk, pr.nama AS nama_produk, pr.harga AS harga_satuan,
              dp.jumlah, ROUND(dp.jumlah * pr.harga, 2) AS subtotal
       FROM detail_pesanan dp
       JOIN produk pr ON pr.id_produk = dp.id_produk
       WHERE dp.id_pesanan = ?
       ORDER BY dp.id_produk ASC`,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...orders[0],
        items
      }
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/pesanan
router.post('/', authorize(ROLES.ADMIN, ROLES.KASIR), async (req, res, next) => {
  try {
    const idPelanggan = parsePositiveInt(req.body.id_pelanggan, 'id_pelanggan');
    const rawItems = req.body.items;

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new AppError(400, 'Daftar item pesanan (items) tidak boleh kosong.', 'VALIDATION_ERROR');
    }
    if (rawItems.length > 50) {
      throw new AppError(400, 'Maksimal 50 item berbeda per transaksi.', 'VALIDATION_ERROR');
    }

    // Gabungkan item dengan id_produk sama agar tidak melanggar PK (id_pesanan, id_produk)
    const mergedMap = new Map();
    for (let i = 0; i < rawItems.length; i += 1) {
      const item = rawItems[i] || {};
      const idProduk = parsePositiveInt(item.id_produk, `items[${i}].id_produk`);
      const jumlah = parsePositiveInt(item.jumlah, `items[${i}].jumlah`);
      mergedMap.set(idProduk, (mergedMap.get(idProduk) || 0) + jumlah);
    }

    const sortedProductIds = Array.from(mergedMap.keys()).sort((a, b) => a - b);

    const created = await withTransaction(async (conn) => {
      const [custRows] = await conn.execute(
        'SELECT id_pelanggan, nama FROM pelanggan WHERE id_pelanggan = ?',
        [idPelanggan]
      );
      if (custRows.length === 0) {
        throw new AppError(400, 'Pelanggan tidak ditemukan.', 'FOREIGN_KEY_MISSING');
      }

      // Lock baris produk secara terurut untuk mencegah race condition stok & deadlock
      const placeholders = sortedProductIds.map(() => '?').join(', ');
      const [prodRows] = await conn.execute(
        `SELECT id_produk, nama, harga, stok
         FROM produk
         WHERE id_produk IN (${placeholders})
         ORDER BY id_produk ASC
         FOR UPDATE`,
        sortedProductIds
      );

      const prodById = new Map(prodRows.map((p) => [p.id_produk, p]));
      let total = 0;
      const lineItems = [];

      for (const idProduk of sortedProductIds) {
        const produk = prodById.get(idProduk);
        if (!produk) {
          throw new AppError(400, `Produk dengan ID ${idProduk} tidak ditemukan.`, 'FOREIGN_KEY_MISSING');
        }
        const jumlah = mergedMap.get(idProduk);
        if (produk.stok < jumlah) {
          throw new AppError(
            409,
            `Stok produk "${produk.nama}" tidak mencukupi (tersisa ${produk.stok}, diminta ${jumlah}).`,
            'INSUFFICIENT_STOCK'
          );
        }
        const subtotal = Math.round(Number(produk.harga) * jumlah * 100) / 100;
        total = Math.round((total + subtotal) * 100) / 100;
        lineItems.push({
          id_produk: idProduk,
          nama_produk: produk.nama,
          harga_satuan: Number(produk.harga),
          jumlah,
          subtotal
        });
      }

      const idPesanan = await getNextId(conn, 'pesanan');

      await conn.execute(
        'INSERT INTO pesanan (id_pesanan, id_pelanggan, total) VALUES (?, ?, ?)',
        [idPesanan, idPelanggan, total]
      );

      for (const item of lineItems) {
        await conn.execute(
          'INSERT INTO detail_pesanan (id_pesanan, id_produk, jumlah) VALUES (?, ?, ?)',
          [idPesanan, item.id_produk, item.jumlah]
        );
        await conn.execute(
          'UPDATE produk SET stok = stok - ? WHERE id_produk = ?',
          [item.jumlah, item.id_produk]
        );
      }

      return {
        id_pesanan: idPesanan,
        id_pelanggan: idPelanggan,
        nama_pelanggan: custRows[0].nama,
        total,
        items: lineItems
      };
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/pesanan/:id?restore_stock=true
router.delete('/:id', authorize(ROLES.ADMIN), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, 'id_pesanan');
    const restoreStock = req.query.restore_stock !== 'false';

    await withTransaction(async (conn) => {
      const [orders] = await conn.execute(
        'SELECT id_pesanan FROM pesanan WHERE id_pesanan = ? FOR UPDATE',
        [id]
      );
      if (orders.length === 0) {
        throw new AppError(404, 'Pesanan tidak ditemukan.', 'NOT_FOUND');
      }

      if (restoreStock) {
        const [details] = await conn.execute(
          'SELECT id_produk, jumlah FROM detail_pesanan WHERE id_pesanan = ? ORDER BY id_produk ASC',
          [id]
        );
        for (const row of details) {
          await conn.execute(
            'UPDATE produk SET stok = stok + ? WHERE id_produk = ?',
            [row.jumlah, row.id_produk]
          );
        }
      }

      await conn.execute('DELETE FROM detail_pesanan WHERE id_pesanan = ?', [id]);
      await conn.execute('DELETE FROM pesanan WHERE id_pesanan = ?', [id]);
    });

    res.json({
      success: true,
      message: `Pesanan #${id} berhasil dihapus${restoreStock ? ' dan stok dikembalikan' : ''}.`
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
