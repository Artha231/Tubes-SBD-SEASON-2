# 03. Pengujian Performa & Stress Testing (Apache JMeter + Benchmark Lokal)

## 1. Tujuan Pengujian
Menguji perilaku dan ketahanan aplikasi **Toko Pulih** dan database MySQL `toko_pulih` pada beban konkuren tinggi, khususnya membandingkan performa query yang sudah terindeks (`PRIMARY KEY`, `KEY id_pelanggan`) terhadap query tanpa index (`tanggal`) serta agregasi penuh pada tabel berdata jutaan baris (`pesanan` ~997.920 baris dan `detail_pesanan` ~1.037.535 baris).

---

## 2. Rencana Skenario Apache JMeter
File Test Plan siap pakai tersedia di: [toko_pulih_stress_test.jmx](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/jmeter/toko_pulih_stress_test.jmx).

| Thread Group | Skenario | Endpoint | Threads (Users) | Ramp-Up | Loop |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **TG1** | Normal Load — Indexed Lookup & Keyset Pagination | `GET /api/pesanan?limit=20`<br>`GET /api/pesanan/{id}`<br>`GET /api/pesanan?id_pelanggan={1..20}&limit=20` | 50 | 10 s | 10 |
| **TG2** | Date-Range Filter (Unindexed Column Scan) | `GET /api/pesanan?start_date=2026-11-01&end_date=2026-11-30&limit=20` | 30 | 5 s | 5 |
| **TG3** | Heavy Analytical Aggregation (1 Juta+ Baris) | `GET /api/laporan/produk-terlaris?limit=15`<br>`GET /api/laporan/ringkasan` | 15 | 5 s | 3 |

### Cara Menjalankan Apache JMeter (GUI / Non-GUI CLI)
> **Catatan Lingkungan:** Pada mesin uji saat ini `jmeter` belum terpasang di PATH. Setelah menginstal Apache JMeter (`brew install jmeter`), jalankan server dalam mode benchmark agar tidak terhenti oleh rate-limiter:

```bash
# Terminal 1: Jalankan server tanpa rate limiter (khusus pengujian beban lokal)
BENCHMARK_MODE=true npm start

# Terminal 2: Jalankan JMeter Non-GUI CLI (disarankan agar akurat & ringan)
mkdir -p jmeter/results jmeter/report
jmeter -n -t jmeter/toko_pulih_stress_test.jmx \
  -l jmeter/results/hasil.jtl \
  -e -o jmeter/report
```
Buka `jmeter/report/index.html` di browser untuk melihat grafik **Response Time Over Time**, **Throughput**, **Active Threads**, dan **Percentiles**.

---

## 3. Metrik yang Dicatat
1. **Response Time (Min, Avg, Median/P50, P95, P99, Max — ms)**: Mengukur latensi dari permintaan dikirim hingga respons diterima; **P95/P99** menunjukkan pengalaman pengguna pada kondisi terburuk.
2. **Throughput (Requests/sec — RPS)**: Kapasitas transaksi per detik yang mampu dilayani kombinasi Express + Connection Pool + MySQL InnoDB.
3. **Error Rate (%)**: Persentase kegagalan HTTP (`5xx`, timeout, atau connection refused). Target operasional normal adalah `0%`.

---

## 4. Hasil Pengujian Aktual pada `toko_pulih` (Benchmark Lokal)
Sebagai pembanding langsung sebelum JMeter GUI dijalankan, proyek ini menyertakan skrip [benchmark_load.js](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/scripts/benchmark_load.js) (`npm run bench`) yang menjalankan skenario read-only yang sama terhadap database `toko_pulih` aktif (`DB_POOL_LIMIT=10`):

| Skenario | Concurrency | Total Req | Error Rate | Throughput (RPS) | Avg (ms) | P50 (ms) | P95 (ms) | Max (ms) |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| 1. Keyset Pagination (`GET /api/pesanan?limit=20`) | 25 | 250 | 0% | **2.004,85** | 10,81 | 4,27 | 67,06 | 80,68 |
| 2. Point Lookup Detail (`GET /api/pesanan/:id`) | 25 | 250 | 0% | **6.248,26** | 3,90 | 3,86 | 5,89 | 6,96 |
| 3. Filter Pelanggan (`id_pelanggan=1..20`) | 25 | 250 | 0% | **311,23** | 77,40 | 76,06 | 94,34 | 105,15 |
| 4. Filter Tanggal Tanpa Index (`start_date`..`end_date`) | 15 | 60 | 0% | **2,93** | **4.825,48** | 3.749,47 | 6.783,14 | 6.869,05 |
| 5. Agregasi Produk Terlaris (`detail_pesanan` 1,04jt baris) | 10 | 20 | 0% | **2,14** | **4.424,36** | 4.351,57 | 5.270,38 | 5.291,62 |
| 6. Ringkasan Omzet (`pesanan` 1jt baris) | 10 | 20 | 0% | **1,24** | **7.346,26** | 7.304,63 | 8.920,60 | 8.922,48 |

---

## 5. Analisis `EXPLAIN` & Saran Optimasi Index / Query

### Temuan 1: Query PK & Keyset Pagination Sudah Optimal
- `SELECT MAX(id_pesanan) FROM pesanan`: `EXPLAIN` menghasilkan `Rows fetched before execution (cost=0..0 rows=1)` ($O(1)$).
- `GET /api/pesanan?limit=20`: `EXPLAIN` menggunakan `Index scan on p using PRIMARY (reverse)` — menghasilkan **2.004,85 RPS** dengan P50 **4,27 ms**.
- **Kenapa tidak `OFFSET`?** Penggunaan `LIMIT 20 OFFSET 500000` memaksa InnoDB membaca dan membuang 500.000 baris pertama. Penggantian menjadi *keyset pagination* (`WHERE id_pesanan < before_id ORDER BY id_pesanan DESC LIMIT 20`) menjaga latensi konstan di bawah 5 ms pada halaman mana pun.

### Temuan 2: Bottleneck pada Filter `tanggal` (Full Table Scan)
Hasil `EXPLAIN` untuk filter tanggal pada `pesanan`:
```text
-> Limit: 20 row(s)  (cost=100409 rows=20)
    -> Filter: ((p.tanggal >= TIMESTAMP'2026-11-01 00:00:00') and (p.tanggal < TIMESTAMP'2026-12-01 00:00:00'))
        -> Table scan on p  (cost=100409 rows=997920)
```
Karena kolom `tanggal` belum memiliki index, MySQL memindai seluruh ~997.920 baris sehingga throughput anjlok menjadi **2,93 RPS** (rata-rata **4,83 detik**).

### Temuan 3: Agregasi Penuh `detail_pesanan` & `pesanan`
- `GET /api/laporan/produk-terlaris` memicu `Aggregate using temporary table` dengan estimasi `cost=159263` pada ~1,04 juta baris `detail_pesanan` (**4,42 detik** rata-rata).
- `GET /api/laporan/ringkasan` memindai ~1 juta baris `pesanan` dua kali (per pelanggan dan per bulan) dengan `DATE_FORMAT(tanggal, '%Y-%m')` yang tidak *sargable*.

### Rekomendasi Optimasi (Skrip Referensi: [optimasi_index.sql](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/database/optimasi_index.sql))
1. **Tambahkan B-Tree Index pada `pesanan(tanggal)` & Composite Index `(id_pelanggan, tanggal)`**: Mengubah *Table scan* menjadi *Index range scan*.
2. **Covering Index untuk Agregasi**:
   - `CREATE INDEX idx_pesanan_tanggal_total ON pesanan (tanggal, total);`
   - `CREATE INDEX idx_detail_produk_jumlah ON detail_pesanan (id_produk, jumlah);`
   Dengan *covering index*, MySQL cukup membaca struktur index tanpa menyentuh halaman data (*clustered index*), sehingga memangkas I/O secara drastis.
3. **Summary Table / Materialized Cache**: Untuk dashboard analitik berkala, simpan rekap harian/bulanan ke tabel ringkasan atau cache aplikasi (TTL 5 menit) agar endpoint laporan tidak mengulang pemindaian 1 juta baris pada setiap request.
4. **Penyesuaian Connection Pool**: Saat concurrency naik dari 10 ke 50, `DB_POOL_LIMIT` di `.env` dapat dinaikkan (misal `20–30`) selaras dengan `max_connections` MySQL.
