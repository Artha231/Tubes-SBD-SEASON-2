# 05. Panduan Laporan, Presentasi Offline & Kesiapan Tanya Jawab

## 1. Struktur Laporan Tugas Besar (Siap Susun)
1. **Bab I — Pendahuluan & Studi Kasus**: Latar belakang sistem penjualan **Toko Pulih**, permasalahan pengelolaan data transaksi berskala jutaan baris (`pesanan` ~997.920 baris, `detail_pesanan` ~1.037.535 baris), dan arsitektur aplikasi (Frontend HTML/CSS/JS + Backend Node.js/Express + MySQL 26.10.0 InnoDB).
2. **Bab II — Perancangan Basis Data & ERD**: Diagram ERD 4 tabel (`pelanggan`, `produk`, `pesanan`, `detail_pesanan`), kamus data, alasan penggunaan tabel junction `detail_pesanan` dengan Composite PK `(id_pesanan, id_produk)`, serta penanganan skema non-`AUTO_INCREMENT` dan constraint FK di aplikasi.
3. **Bab III — Implementasi Aplikasi & Keamanan**: Konfigurasi `.env`, connection pool `mysql2`, transaksi ACID (`withTransaction`, `SELECT ... FOR UPDATE`), parameterized queries, `multipleStatements: false`, validasi input, `helmet`, dan rate limiting.
4. **Bab IV — Pengujian Performa (JMeter & Benchmark)**: Rancangan 3 Thread Group pada `toko_pulih_stress_test.jmx`, hasil benchmark aktual (PK Lookup **6.248 RPS / 3,90 ms** vs Full Table Scan `tanggal` **2,93 RPS / 4.825 ms**), bukti `EXPLAIN`, dan rancangan optimasi index (`database/optimasi_index.sql`).
5. **Bab V — Backup & Recovery**: Prosedur `mysqldump --single-transaction`, status server `log_bin=ON` (`ROW`, `GTID`), dan alur Point-in-Time Recovery (PITR) menggunakan `mysqlbinlog`.
6. **Bab VI — Penutup**: Kesimpulan & saran pengembangan lanjutan.

---

## 2. Kerangka Slide Presentasi Offline (8 Slide)
- **Slide 1 — Judul & Anggota Kelompok**: Sistem Manajemen Transaksi & Optimasi Performa Basis Data **Toko Pulih**.
- **Slide 2 — Gambaran Umum Studi Kasus & Skala Data**: 4 tabel utama pada `toko_pulih` (~1 juta baris `pesanan`, ~1,04 juta baris `detail_pesanan`).
- **Slide 3 — ERD & Integritas Relasional**: Tampilkan diagram ERD Mermaid, relasi `1:N` dan `M:N` via `detail_pesanan`, serta penegakan `FOREIGN KEY`.
- **Slide 4 — Arsitektur Aplikasi & Alur Transaksi**: Frontend $\rightarrow$ Express API $\rightarrow$ MySQL Pool, alur pembuatan pesanan atomik (lock `produk` `FOR UPDATE`, hitung total server-side, kurangi stok).
- **Slide 5 — Keamanan (Security Hardening)**: Demo kode *prepared statement* (`pool.execute`), `.env`, `multipleStatements: false`, validasi input, dan hasil `npm run test:security` (7/7 lulus).
- **Slide 6 — Stress Testing & Analisis `EXPLAIN`**: Perbandingan grafik Response Time & Throughput antara Keyset Pagination/PK Lookup vs Filter `tanggal` tanpa index vs Agregasi 1 juta baris.
- **Slide 7 — Backup, Binary Log & PITR**: Diagram alur `mysqldump --single-transaction` + `mysqlbinlog` berbasis konfigurasi `log_bin=ON` & `gtid_mode=ON`.
- **Slide 8 — Demo Singkat & Kesimpulan**.

---

## 3. Skenario Demo Live Saat Presentasi (Aman Tanpa Merusak Data)
1. Jalankan server: `npm start`, lalu buka `http://localhost:3000`.
2. Pada halaman login, tunjukkan 4 akun uji (`admin`, `kasir`, `gudang`, `analis`):
   - Login sebagai `kasir`, buka tab **Uji Access Control**, klik **Jalankan Uji Akses Role Aktif** $\rightarrow$ tunjukkan `POST /api/pesanan` lolos, sementara `POST /api/produk` dan `GET /api/laporan/produk-terlaris` ditolak `403 Forbidden`.
   - Logout dan login sebagai `gudang` atau `analis` $\rightarrow$ tunjukkan `gudang` ditolak membaca PII `pelanggan` (`403`) dan `analis` ditolak di seluruh operasi ubah/hapus (`403`), namun dapat menjalankan tab **Laporan & Analitik**.
   - Login sebagai `admin` untuk menunjukkan badge koneksi hijau (`MySQL 26.10.0 • toko_pulih`) dan kartu statistik jumlah baris dari `information_schema`.
3. Buka tab **Pesanan (1 Jt+)**, klik **Berikutnya** untuk membuktikan *keyset pagination* tetap instan pada 1 juta baris, dan klik **Detail** pada salah satu pesanan.
4. Uji coba penolakan constraint secara aman: jelaskan bagaimana penghapusan pelanggan/produk yang masih punya relasi akan ditolak `409 Conflict` (atau tunjukkan kode di `src/routes/pelanggan.js` & `src/middleware/errorHandler.js`).
5. Jalankan `npm run test:security` dan `npm run test:api` di terminal untuk menunjukkan verifikasi otomatis (termasuk matriks RBAC 4 user).

---

## 4. Bank Soal Tanya Jawab Individu (Kesiapan Sidang/Presentasi)

1. **Mengapa di skema `toko_pulih` tidak memakai `AUTO_INCREMENT`, dan bagaimana aplikasi mengatasinya agar tidak error duplicate key atau no default value?**  
   *Jawaban:* Pada dump `toko_pulih`, kolom `id_pelanggan`, `id_produk`, dan `id_pesanan` bertipe `INT NOT NULL` tanpa `AUTO_INCREMENT`. Untuk mematuhi aturan tidak mengubah skema existing, backend menyediakan `getNextId()` di `src/utils/idGenerator.js` yang menjalankan `SELECT COALESCE(MAX(id), 0) + 1 FROM <tabel> FOR UPDATE` di dalam transaksi aktif. Karena `id` adalah Primary Key, `MAX(id)` selesai dalam $O(1)$ (`Rows fetched before execution`).

2. **Bagaimana cara mencegah SQL Injection pada aplikasi ini?**  
   *Jawaban:* Seluruh query memakai server-side prepared statements (`pool.execute` / `conn.execute`) dengan placeholder `?`, `multipleStatements: false` di `src/config/db.js` untuk memblokir stacked queries, whitelist nama tabel/kolom pada generator ID, serta validasi tipe/rentang ketat di `src/middleware/validators.js` sebelum menyentuh database.

3. **Apa yang terjadi jika dua pengguna membeli produk terakhir yang stoknya tinggal 1 pada waktu bersamaan?**  
   *Jawaban:* Di `POST /api/pesanan`, baris produk yang dibeli dikunci menggunakan `SELECT ... FOR UPDATE` dalam urutan `id_produk ASC` di dalam transaksi ACID (`withTransaction`). Transaksi pertama akan mengurangi stok menjadi 0 lalu `COMMIT`, sedangkan transaksi kedua menunggu lock dilepas dan membaca stok terbaru (`0`), lalu gagal secara bersih dengan HTTP `409 Conflict` ("Stok produk tidak mencukupi") serta `ROLLBACK`.

4. **Mengapa aplikasi memakai *keyset pagination* (`before_id`) alih-alih `LIMIT ... OFFSET ...` pada tabel `pesanan`?**  
   *Jawaban:* Pada 1 juta baris, `OFFSET 500000` tetap memindai 500.000 baris sebelum membuangnya. Dengan `WHERE id_pesanan < ? ORDER BY id_pesanan DESC LIMIT 20`, MySQL melakukan *reverse index scan* langsung dari posisi kursor sehingga waktu respons rata-rata tetap ~10,8 ms (P50 ~4,3 ms).

5. **Apa temuan paling mencolok dari uji beban / JMeter terhadap database `toko_pulih`?**  
   *Jawaban:* Query berdasarkan Primary Key (`GET /api/pesanan/:id`) mencapai **6.248 RPS** dengan latensi rata-rata **3,90 ms**, sedangkan filter rentang tanggal (`start_date`–`end_date`) anjlok menjadi **2,93 RPS** dengan rata-rata **4.825 ms** (lebih dari 1.200x lebih lambat) karena kolom `tanggal` belum memiliki index sehingga `EXPLAIN` menunjukkan *Table scan* ~997.920 baris. Solusinya terdokumentasi di `database/optimasi_index.sql`.

6. **Bagaimana strategi backup tanpa menghentikan layanan transaksi, dan bagaimana memulihkan data jika ada kesalahan hapus (`DELETE`) jam 10:15?**  
   *Jawaban:* Backup penuh memakai `mysqldump --single-transaction --source-data=2` agar InnoDB membuat snapshot konsisten tanpa `LOCK TABLES`. Karena server MySQL lokal sudah mengaktifkan `log_bin=ON` (`binlog_format=ROW`, `gtid_mode=ON`), pemulihan dilakukan dengan merestore full backup lalu memutar ulang binary log memakai `mysqlbinlog --stop-datetime="... 10:14:59"` tepat sebelum insiden.

7. **Mengapa `detail_pesanan` memiliki Primary Key gabungan `(id_pesanan, id_produk)` dan bukan kolom `id_detail` terpisah?**  
   *Jawaban:* Karena secara bisnis satu produk yang sama dalam satu pesanan seharusnya direpresentasikan dalam satu baris dengan akumulasi `jumlah`, bukan dua baris terpisah. Composite PK `(id_pesanan, id_produk)` otomatis menjamin keunikan pasangan pesanan-produk sekaligus menjadi index efisien saat mencari item milik `id_pesanan` tertentu.
