# Toko Pulih — Sistem Manajemen Basis Data (Tugas Besar)

Implementasi aplikasi web **Toko Pulih** (Node.js + Express + Vanilla JS + MySQL `toko_pulih`) lengkap dengan kontrol keamanan, skenario uji beban Apache JMeter, dan dokumentasi teknis Tugas Besar Basis Data.

> **Penting:** Seluruh skrip uji dan benchmark dalam proyek ini bersifat **read-only** sehingga tidak mengubah atau menghapus data existing di database `toko_pulih`.

---

## Struktur Proyek

```text
.
├── .env                          # Konfigurasi koneksi DB lokal (toko_pulih @ 127.0.0.1:3306)
├── .env.example                  # Templat environment variables
├── package.json                  # Dependensi & npm scripts
├── database/
│   ├── toko_pulih_1jt.sql        # Dump asli database toko_pulih (54 MB)
│   ├── optimasi_index.sql        # Referensi DDL optimasi index (tidak dieksekusi otomatis)
│   └── rbac_mysql_users.sql      # Referensi RBAC 4 user level MySQL (tp_admin..tp_analis)
├── src/
│   ├── server.js                 # Entry point HTTP server & graceful shutdown
│   ├── app.js                    # Express setup (helmet, CORS, rate-limit, routes)
│   ├── config/
│   │   ├── env.js                # Loader & validator .env
│   │   ├── db.js                 # Pool mysql2/promise & helper withTransaction
│   │   └── users.js              # Definisi 4 user RBAC & verifikasi password scrypt
│   ├── middleware/
│   │   ├── auth.js               # Autentikasi token HMAC-SHA256 & otorisasi role
│   │   ├── errorHandler.js       # Pemetaan error FK/MySQL aman tanpa leak stack trace
│   │   └── validators.js         # Validasi integer, tanggal, harga, panjang teks, limit
│   ├── utils/
│   │   └── idGenerator.js        # Generasi ID aman tanpa AUTO_INCREMENT (FOR UPDATE)
│   └── routes/
│       ├── health.js             # GET /api/health
│       ├── auth.js               # Login, logout, /me, matriks role
│       ├── pelanggan.js          # CRUD /api/pelanggan (terproteksi RBAC)
│       ├── produk.js             # CRUD /api/produk (terproteksi RBAC)
│       ├── pesanan.js            # Keyset pagination, detail, transaksi POST, DELETE (RBAC)
│       └── laporan.js            # Dashboard metadata & agregasi berat 1jt+ baris (RBAC)
├── public/
│   ├── index.html                # Antarmuka web Toko Pulih
│   ├── css/style.css             # Styling dashboard & tabel
│   └── js/app.js                 # Logika frontend (escapeHtml anti-XSS, fetch API)
├── jmeter/
│   └── toko_pulih_stress_test.jmx # Test Plan Apache JMeter (3 Thread Groups)
├── scripts/
│   └── benchmark_load.js         # Uji beban lokal (mirror skenario JMeter, read-only)
├── tests/
│   ├── security.test.js          # Uji proteksi SQL injection, headers, validasi
│   └── readonly_api.test.js      # Uji fungsional read-only seluruh endpoint utama
└── docs/
    ├── 01_ERD_dan_Studi_Kasus.md
    ├── 02_Keamanan_Database_dan_Aplikasi.md
    ├── 03_Pengujian_Performa_JMeter.md
    ├── 04_Backup_dan_Recovery.md
    └── 05_Panduan_Laporan_dan_Presentasi.md
```

---

## Cara Menjalankan Aplikasi & Pengujian

1. **Instalasi dependensi** (jika belum):
   ```bash
   npm install
   ```
2. **Pastikan MySQL lokal aktif** di `127.0.0.1:3306` dengan database `toko_pulih`.
3. **Jalankan aplikasi**:
   ```bash
   npm start
   ```
   Buka `http://localhost:3000` di browser.
4. **Jalankan verifikasi keamanan & API (read-only)**:
   ```bash
   npm run test:security
   npm run test:api
   ```
5. **Jalankan benchmark performa lokal (read-only)**:
   ```bash
   npm run bench
   ```
6. **Jalankan Apache JMeter CLI** (bila JMeter sudah terinstal):
   ```bash
   BENCHMARK_MODE=true npm start
   jmeter -n -t jmeter/toko_pulih_stress_test.jmx -l jmeter/results/hasil.jtl -e -o jmeter/report
   ```
# Tubes-SBD-SEASON-2
