const express = require('express');
const { pool } = require('../config/db');
const env = require('../config/env');
const { ROLES } = require('../config/users');
const { authenticate, authorize } = require('../middleware/auth');
const { parseBoundedLimit } = require('../middleware/validators');

const router = express.Router();
router.use(authenticate);

// GET /api/laporan/dashboard — Metadata cepat tanpa full-table scan
router.get('/dashboard', authorize(ROLES.ADMIN, ROLES.KASIR, ROLES.GUDANG, ROLES.ANALIS), async (_req, res, next) => {
  try {
    const [tables] = await pool.execute(
      `SELECT TABLE_NAME AS table_name,
              TABLE_ROWS AS estimated_rows,
              ROUND(DATA_LENGTH / 1024 / 1024, 2) AS data_mb,
              ROUND(INDEX_LENGTH / 1024 / 1024, 2) AS index_mb
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME ASC`,
      [env.db.database]
    );

    const [recentOrders] = await pool.execute(
      `SELECT p.id_pesanan, p.id_pelanggan, pl.nama AS nama_pelanggan, p.tanggal, p.total
       FROM pesanan p
       LEFT JOIN pelanggan pl ON pl.id_pelanggan = p.id_pelanggan
       ORDER BY p.id_pesanan DESC
       LIMIT 5`
    );

    const [lowStockProducts] = await pool.execute(
      `SELECT id_produk, nama, harga, stok
       FROM produk
       ORDER BY stok ASC, id_produk ASC
       LIMIT 5`
    );

    res.json({
      success: true,
      data: {
        tables,
        recent_orders: recentOrders,
        low_stock_products: lowStockProducts
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/laporan/produk-terlaris?limit=15 — Agregasi berat pada detail_pesanan (1jt+ baris)
router.get('/produk-terlaris', authorize(ROLES.ADMIN, ROLES.ANALIS), async (req, res, next) => {
  try {
    const limit = parseBoundedLimit(req.query.limit, 15, 50);
    const startTime = process.hrtime.bigint();

    const [rows] = await pool.execute(
      `SELECT pr.id_produk,
              pr.nama,
              pr.harga,
              pr.stok,
              COUNT(dp.id_pesanan) AS jumlah_transaksi,
              COALESCE(SUM(dp.jumlah), 0) AS total_unit_terjual,
              ROUND(COALESCE(SUM(dp.jumlah), 0) * pr.harga, 2) AS estimasi_omzet
       FROM produk pr
       LEFT JOIN detail_pesanan dp ON dp.id_produk = pr.id_produk
       GROUP BY pr.id_produk, pr.nama, pr.harga, pr.stok
       ORDER BY total_unit_terjual DESC
       LIMIT ?`,
      [String(limit)]
    );

    const elapsedMs = Number(process.hrtime.bigint() - startTime) / 1e6;
    res.json({
      success: true,
      meta: { query_time_ms: Math.round(elapsedMs * 100) / 100 },
      data: rows
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/laporan/ringkasan — Agregasi bulanan & per pelanggan pada tabel pesanan (~1jt baris)
router.get('/ringkasan', authorize(ROLES.ADMIN, ROLES.ANALIS), async (_req, res, next) => {
  try {
    const startTime = process.hrtime.bigint();

    const [perCustomer] = await pool.execute(
      `SELECT pl.id_pelanggan,
              pl.nama,
              pl.kota,
              COUNT(p.id_pesanan) AS total_pesanan,
              ROUND(COALESCE(SUM(p.total), 0), 2) AS total_belanja
       FROM pelanggan pl
       LEFT JOIN pesanan p ON p.id_pelanggan = pl.id_pelanggan
       GROUP BY pl.id_pelanggan, pl.nama, pl.kota
       ORDER BY total_belanja DESC`
    );

    const [perMonth] = await pool.execute(
      `SELECT DATE_FORMAT(tanggal, '%Y-%m') AS bulan,
              COUNT(*) AS total_pesanan,
              ROUND(COALESCE(SUM(total), 0), 2) AS total_omzet
       FROM pesanan
       GROUP BY DATE_FORMAT(tanggal, '%Y-%m')
       ORDER BY bulan DESC
       LIMIT 12`
    );

    const elapsedMs = Number(process.hrtime.bigint() - startTime) / 1e6;
    res.json({
      success: true,
      meta: { query_time_ms: Math.round(elapsedMs * 100) / 100 },
      data: {
        per_pelanggan: perCustomer,
        per_bulan: perMonth
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
