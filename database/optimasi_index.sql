-- ============================================================================
-- REFERENSI OPTIMASI INDEX DATABASE `toko_pulih`
-- Catatan: File ini adalah skrip referensi (TIDAK dijalankan otomatis agar
-- struktur & isi database `toko_pulih` yang sudah ada tidak berubah).
-- ============================================================================

-- 1. Mengatasi Full Table Scan saat filter rentang tanggal pesanan
--    (Sebelumnya EXPLAIN menunjukkan Table scan ~997.920 baris pada kolom `tanggal`)
CREATE INDEX idx_pesanan_tanggal ON pesanan (tanggal);

-- 2. Composite index untuk filter gabungan pelanggan + rentang tanggal / pengurutan tanggal
CREATE INDEX idx_pesanan_pelanggan_tanggal ON pesanan (id_pelanggan, tanggal);

-- 3. Covering index untuk agregasi cepat omzet per tanggal tanpa membaca clustered table
CREATE INDEX idx_pesanan_tanggal_total ON pesanan (tanggal, total);

-- 4. Covering index untuk agregasi detail_pesanan per produk (SUM(jumlah))
CREATE INDEX idx_detail_produk_jumlah ON detail_pesanan (id_produk, jumlah);
