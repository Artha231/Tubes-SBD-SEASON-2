-- ============================================================================
-- REFERENSI RBAC LEVEL DATABASE MYSQL (4 USER UNTUK `toko_pulih`)
-- Catatan: Skrip referensi ini tidak dieksekusi otomatis. Gunakan bila ingin
-- menguji pemisahan hak akses langsung di MySQL selain RBAC pada aplikasi.
-- ============================================================================

-- 1. Administrator (hak akses penuh pada toko_pulih)
CREATE USER IF NOT EXISTS 'tp_admin'@'127.0.0.1' IDENTIFIED BY 'Admin#2026';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON toko_pulih.* TO 'tp_admin'@'127.0.0.1';

-- 2. Kasir / Operator Penjualan (baca produk/pelanggan, tambah/ubah pelanggan, tambah pesanan/detail)
CREATE USER IF NOT EXISTS 'tp_kasir'@'127.0.0.1' IDENTIFIED BY 'Kasir#2026';
GRANT SELECT ON toko_pulih.produk TO 'tp_kasir'@'127.0.0.1';
GRANT UPDATE (stok) ON toko_pulih.produk TO 'tp_kasir'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON toko_pulih.pelanggan TO 'tp_kasir'@'127.0.0.1';
GRANT SELECT, INSERT ON toko_pulih.pesanan TO 'tp_kasir'@'127.0.0.1';
GRANT SELECT, INSERT ON toko_pulih.detail_pesanan TO 'tp_kasir'@'127.0.0.1';

-- 3. Staf Gudang (kelola produk, baca pesanan/detail tanpa akses tabel pelanggan)
CREATE USER IF NOT EXISTS 'tp_gudang'@'127.0.0.1' IDENTIFIED BY 'Gudang#2026';
GRANT SELECT, INSERT, UPDATE ON toko_pulih.produk TO 'tp_gudang'@'127.0.0.1';
GRANT SELECT ON toko_pulih.pesanan TO 'tp_gudang'@'127.0.0.1';
GRANT SELECT ON toko_pulih.detail_pesanan TO 'tp_gudang'@'127.0.0.1';

-- 4. Analis / Auditor (hanya SELECT pada seluruh tabel toko_pulih)
CREATE USER IF NOT EXISTS 'tp_analis'@'127.0.0.1' IDENTIFIED BY 'Analis#2026';
GRANT SELECT ON toko_pulih.* TO 'tp_analis'@'127.0.0.1';

FLUSH PRIVILEGES;
