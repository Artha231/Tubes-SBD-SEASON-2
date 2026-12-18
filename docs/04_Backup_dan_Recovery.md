# 04. Dokumentasi Backup, Binary Log & Recovery (`toko_pulih`)

## 1. Kondisi Konfigurasi Server MySQL Saat Ini
Berdasarkan pengecekan langsung ke server MySQL lokal (`127.0.0.1:3306`, versi `26.10.0`):
- **`log_bin`**: `ON` (Binary logging aktif — siap untuk *Point-in-Time Recovery* / PITR)
- **`binlog_format`**: `ROW` (Mencatat perubahan tiap baris secara akurat dan deterministik)
- **`gtid_mode`**: `ON` (Global Transaction Identifier aktif)
- **Dump Existing**: Tersedia file [toko_pulih_1jt.sql](file:///Users/arthasuratinoyo/%3Cpath_folder_tubes%3E/database/toko_pulih_1jt.sql) berukuran 54 MB (hasil `mysqldump` pada `2026-12-16 07:48:16`).

---

## 2. Alur Backup Logikal (`mysqldump`)
Untuk membackup database InnoDB berukuran jutaan baris secara konsisten **tanpa mengunci tabel produksi** (non-blocking), gunakan flag `--single-transaction`:

```bash
# Buat direktori backup
mkdir -p backups

# Full backup konsisten dengan posisi binlog/GTID
mysqldump -h 127.0.0.1 -P 3306 -u root \
  --single-transaction \
  --routines \
  --triggers \
  --events \
  --source-data=2 \
  toko_pulih > backups/toko_pulih_$(date +%Y%m%d_%H%M%S).sql
```

### Penjelasan Flag Penting
- `--single-transaction`: Membuka snapshot transaksi InnoDB (`REPEATABLE READ`) sehingga backup konsisten secara transaksional tanpa `LOCK TABLES`.
- `--source-data=2`: Menyisipkan komentar posisi file binary log & koordinat (`CHANGE REPLICATION SOURCE TO ...`) di bagian atas file `.sql` sebagai titik awal PITR.
- `--routines --triggers --events`: Memastikan objek logika database ikut terbackup.

---

## 3. Alur Restore Dasar ke Database Baru / Simulasi Uji
> **Penting:** Saat menguji restore untuk tugas besar, lakukan ke database uji terpisah (misalnya `toko_pulih_restore_test`) agar database `toko_pulih` utama tidak terganggu.

```bash
# 1. Buat database uji kosong
mysql -h 127.0.0.1 -P 3306 -u root -e "CREATE DATABASE IF NOT EXISTS toko_pulih_restore_test;"

# 2. Restore dari file dump
mysql -h 127.0.0.1 -P 3306 -u root toko_pulih_restore_test < database/toko_pulih_1jt.sql

# 3. Verifikasi jumlah tabel dan sampel baris
mysql -h 127.0.0.1 -P 3306 -u root toko_pulih_restore_test -e "SHOW TABLES; SELECT COUNT(*) AS jml_pesanan FROM pesanan;"
```

*(Catatan: Jika file dump berisi `SET @@GLOBAL.GTID_PURGED=...` dari server yang sama dan menyebabkan error GTID saat restore ulang di server yang sama, tambahkan `--set-gtid-purged=OFF` saat melakukan `mysqldump` untuk keperluan restore lokal/uji).*

---

## 4. Point-in-Time Recovery (PITR) dengan Binary Log
Karena `log_bin = ON`, setiap operasi `INSERT`, `UPDATE`, dan `DELETE` setelah backup penuh terekam di binary log. Jika terjadi insiden (misalnya `DELETE` tanpa `WHERE` pada pukul `10:15:00`), langkah pemulihannya adalah:

1. **Cek daftar binary log aktif**:
   ```bash
   mysql -h 127.0.0.1 -P 3306 -u root -e "SHOW BINARY LOGS;"
   ```
2. **Lihat koordinat binlog dari file dump backup**:
   ```bash
   head -n 40 backups/toko_pulih_latest.sql | grep -E "MASTER_LOG_FILE|SOURCE_LOG_FILE|GTID_PURGED"
   ```
3. **Inspeksi kejadian pada binary log dengan `mysqlbinlog`** untuk menemukan waktu/posisi tepat sebelum kesalahan:
   ```bash
   mysqlbinlog --base64-output=DECODE-ROWS -v \
     --start-datetime="2026-12-16 08:00:00" \
     --stop-datetime="2026-12-16 10:15:00" \
     /opt/homebrew/var/mysql/binlog.000001 | less
   ```
4. **Pulihkan Full Backup + Replay Binary Log hingga 1 detik sebelum insiden**:
   ```bash
   # Langkah A: Pulihkan full backup
   mysql -h 127.0.0.1 -P 3306 -u root toko_pulih < backups/toko_pulih_latest.sql

   # Langkah B: Replay transaksi valid dari binlog sebelum insiden
   mysqlbinlog --stop-datetime="2026-12-16 10:14:59" \
     /opt/homebrew/var/mysql/binlog.000001 | mysql -h 127.0.0.1 -P 3306 -u root toko_pulih
   ```

---

## 5. Checklist SOP Disaster Recovery
- [ ] Jadwalkan backup penuh harian di jam sepi (`cron` + retensi 7–30 hari + kompresi `gzip`).
- [ ] Pastikan binary log disimpan pada disk terpisah dari direktori data InnoDB bila memungkinkan.
- [ ] Lakukan uji restore berkala ke database uji untuk memverifikasi file backup tidak korup.
- [ ] Gunakan skrip aplikasi dengan `withTransaction` agar kegagalan parsial otomatis di-`ROLLBACK` sebelum tercatat permanen di binlog.
