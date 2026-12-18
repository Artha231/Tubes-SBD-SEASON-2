# 02. Keamanan Database & Aplikasi (Security Hardening)

Dokumen ini merangkum kontrol keamanan yang diterapkan pada lapisan aplikasi (`src/`) serta rekomendasi hardening untuk server MySQL `toko_pulih`.

---

## 1. Pencegahan SQL Injection (Parameterized Queries / Prepared Statements)
Seluruh query SQL di `src/routes/` menggunakan **MySQL Prepared Statements** melalui `pool.execute(sql, params)` dan `conn.execute(sql, params)` dari paket `mysql2/promise`:
- Nilai input pengguna tidak pernah digabungkan dengan string concatenation atau template literal ke dalam klausa SQL.
- Pada klausa `WHERE ... IN (...)` di `POST /api/pesanan`, jumlah placeholder `?` dibentuk secara dinamis berdasarkan jumlah ID produk yang sudah divalidasi sebagai integer positif, sementara nilainya tetap dikirim melalui array parameter.
- Opsi driver **`multipleStatements: false`** diaktifkan secara eksplisit pada `src/config/db.js` untuk memblokir serangan *stacked queries* (misalnya `; DROP TABLE pesanan; --`).
- Pengujian otomatis di `tests/security.test.js` memverifikasi bahwa payload seperti `1 OR 1=1`, `1;DROP TABLE pesanan`, dan `' OR '1'='1` ditolak validator (`400 Bad Request`) atau diproses aman sebagai literal parameter tanpa mengubah logika query.

---

## 2. Manajemen Kredensial & Environment Variables
- Kredensial koneksi (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) tidak pernah ditulis *hardcoded* di kode sumber; seluruhnya dibaca melalui `dotenv` di `src/config/env.js`.
- File `.env` dimasukkan ke `.gitignore` agar rahasia lokal tidak ikut masuk ke repositori Git; `.env.example` disediakan sebagai templat.

---

## 3. Validasi Input & Pencegahan Race Condition
1. **Validasi Ketat (`src/middleware/validators.js`)**:
   - Semua ID (`id_pelanggan`, `id_produk`, `id_pesanan`, `before_id`, `after_id`) wajib berupa integer positif (`^\d+$`, `> 0`).
   - `limit` pada query daftar dibatasi maksimal `100` baris (`parseBoundedLimit`) untuk mencegah *Denial of Service* (DoS) akibat permintaan jutaan baris sekaligus.
   - Panjang string dibatasi sesuai skema MySQL (`nama` maks 80 karakter, `kota` maks 40 karakter).
2. **Integritas Transaksi & Kalkulasi Server-Side (`src/routes/pesanan.js`)**:
   - Harga dan `total` pesanan selalu dihitung di server berdasarkan kolom `produk.harga` di database, tidak pernah memercayai total yang dikirim client.
   - Baris `produk` dikunci menggunakan `SELECT ... FOR UPDATE` dalam urutan `id_produk ASC` di dalam transaksi ACID (`withTransaction`) untuk mencegah *race condition* (overselling stok) dan *deadlock*.

---

## 4. Hardening HTTP & API (`src/app.js`)
- **HTTP Security Headers (`helmet`)**: Mengaktifkan `Content-Security-Policy` (`script-src 'self'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options`, dan perlindungan XSS lainnya. Frontend (`public/js/app.js`) juga melakukan `escapeHtml()` sebelum merender teks ke DOM.
- **CORS Terbatas**: Header `Access-Control-Allow-Origin` hanya mengizinkan origin yang terdaftar di `CORS_ORIGIN`.
- **Rate Limiting (`express-rate-limit`)**: Membatasi 300 request per menit per IP pada rute `/api/*` untuk mitigasi *brute force* dan *flood* (dapat dinonaktifkan sementara via `BENCHMARK_MODE=true` saat stress testing lokal).
- **Pembatasan Payload & Error Masking**: Ukuran body JSON dibatasi `100kb`, dan `errorHandler` tidak pernah membocorkan stack trace atau pesan error SQL mentah ke client.

---

## 5. Autentikasi & Role-Based Access Control (RBAC 4 User)
Aplikasi dilengkapi halaman login (`POST /api/auth/login`) dan proteksi middleware [auth.js](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/src/middleware/auth.js) untuk menguji pemisahan hak akses (*Access Control*) terhadap 4 peran pengguna yang didefinisikan di [users.js](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/src/config/users.js):

- **Hashing Password & Session Token**: Password diverifikasi menggunakan `crypto.scryptSync` + per-user random salt dan `crypto.timingSafeEqual`. Sesi memakai token bertanda tangan HMAC-SHA256 (`AUTH_SECRET` di `.env`) yang dikirim via cookie `HttpOnly; SameSite=Strict` maupun header `Authorization: Bearer`.
- **Brute-Force Protection**: Endpoint `/api/auth/login` dibatasi maksimal 30 percobaan per 15 menit per IP.

### Matriks Hak Akses 4 User Uji
| Username | Password Uji | Role | Pelanggan | Produk | Pesanan | Laporan Analitik |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `admin` | `Admin#2026` | `ADMIN` | Read, Write, Delete | Read, Write, Delete | Read, Create, Delete | Read |
| `kasir` | `Kasir#2026` | `KASIR` | Read, Write *(403 Delete)* | Read *(403 Write/Delete)* | Read, Create *(403 Delete)* | *(403 Forbidden)* |
| `gudang` | `Gudang#2026` | `GUDANG` | *(403 Forbidden — PII)* | Read, Write *(403 Delete)* | Read *(403 Create/Delete)* | *(403 Forbidden)* |
| `analis` | `Analis#2026` | `ANALIS` | Read *(403 Write/Delete)* | Read *(403 Write/Delete)* | Read *(403 Create/Delete)* | Read |

Di antarmuka web tersedia tab **Uji Access Control** untuk menjalankan probe langsung ke seluruh endpoint API dan memverifikasi status HTTP `200/400 (Lolos Otorisasi)` vs `403 Forbidden`.

---

## 6. Rekomendasi Hardening MySQL (Least Privilege & 4 User DB)
Untuk lingkungan produksi/staging, disarankan tidak memakai user `root` pada aplikasi, melainkan membuat akun khusus dengan hak akses minimum (DML only pada `toko_pulih` tanpa hak `DROP`, `ALTER`, atau `GRANT`). Skrip referensi 4 user level MySQL (`tp_admin`, `tp_kasir`, `tp_gudang`, `tp_analis`) tersedia di [rbac_mysql_users.sql](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/database/rbac_mysql_users.sql).

```sql
CREATE USER IF NOT EXISTS 'app_toko_pulih'@'127.0.0.1'
  IDENTIFIED BY 'GantiDenganPasswordKuat123!';

GRANT SELECT, INSERT, UPDATE, DELETE
  ON toko_pulih.*
  TO 'app_toko_pulih'@'127.0.0.1';

FLUSH PRIVILEGES;
```
> **Catatan:** Pada lingkungan tugas besar lokal saat ini, `.env` tetap dikonfigurasi menggunakan `root` di `127.0.0.1:3306` sesuai spesifikasi target database lokal.
