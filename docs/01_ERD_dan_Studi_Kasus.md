# 01. Studi Kasus & Entity Relationship Diagram (ERD) — Toko Pulih

## 1. Deskripsi Studi Kasus
**Toko Pulih** adalah sistem manajemen penjualan perangkat keras komputer, periferal gaming, dan aksesori kreator (seperti keyboard mekanikal, mouse gaming, monitor OLED, SSD NVMe, memori DDR5, dan perangkat audio).  
Database target bernama `toko_pulih` berjalan pada **MySQL 26.10.0 (InnoDB, `utf8mb4_0900_ai_ci`)** dengan skala data besar (~1 juta baris pada `pesanan` dan >1 juta baris pada `detail_pesanan`) untuk mensimulasikan beban transaksi operasional nyata.

### Volume Data Aktual pada `toko_pulih`
Berdasarkan inspeksi `information_schema.TABLES` (estimasi InnoDB):
| Tabel | Engine | Estimasi Baris | Data (MB) | Index (MB) | Keterangan |
| :--- | :--- | ---: | ---: | ---: | :--- |
| `pelanggan` | InnoDB | 20 | 0,02 | 0,00 | Master pelanggan (`id_pelanggan` 1–20) |
| `produk` | InnoDB | 15 | 0,02 | 0,00 | Master produk (`id_produk` 1–15) |
| `pesanan` | InnoDB | ~997.920 | 38,56 | 16,55 | Header pesanan (`id_pesanan` maks `1001000`, rentang `2025-01-01` s/d `2026-12-06`) |
| `detail_pesanan` | InnoDB | ~1.037.535 | 55,58 | 29,55 | Rincian item setiap pesanan |

---

## 2. Diagram ERD (Mermaid)

```mermaid
erDiagram
    PELANGGAN ||--o{ PESANAN : "memiliki (1:N)"
    PESANAN ||--|{ DETAIL_PESANAN : "memuat (1:N)"
    PRODUK ||--o{ DETAIL_PESANAN : "tercantum_pada (1:N)"

    PELANGGAN {
        int id_pelanggan PK "NOT NULL (manual/app-generated)"
        varchar_80 nama "NOT NULL"
        varchar_40 kota "DEFAULT NULL"
    }

    PRODUK {
        int id_produk PK "NOT NULL (manual/app-generated)"
        varchar_80 nama "NOT NULL"
        decimal_12_2 harga "DEFAULT NULL"
        int stok "DEFAULT NULL"
    }

    PESANAN {
        int id_pesanan PK "NOT NULL (manual/app-generated)"
        int id_pelanggan FK "INDEX id_pelanggan"
        timestamp tanggal "DEFAULT CURRENT_TIMESTAMP"
        decimal_12_2 total "DEFAULT NULL"
    }

    DETAIL_PESANAN {
        int id_pesanan PK,FK "Composite PK"
        int id_produk PK,FK "Composite PK, INDEX id_produk"
        int jumlah "DEFAULT NULL"
    }
```

### Relasi & Kardinalitas
1. **`pelanggan` $\rightarrow$ `pesanan` (One-to-Many / `1:N`)**
   - Satu pelanggan dapat memiliki nol atau banyak pesanan (`pesanan.id_pelanggan` mereferensikan `pelanggan.id_pelanggan` via constraint `pesanan_ibfk_1`).
2. **`pesanan` $\rightarrow$ `detail_pesanan` (One-to-Many / `1:N`)**
   - Satu pesanan terdiri atas satu atau banyak baris rincian produk (`detail_pesanan.id_pesanan` mereferensikan `pesanan.id_pesanan` via constraint `detail_pesanan_ibfk_1`).
3. **`produk` $\rightarrow$ `detail_pesanan` (One-to-Many / `1:N`)**
   - Satu produk dapat muncul di banyak baris `detail_pesanan` (`detail_pesanan.id_produk` mereferensikan `produk.id_produk` via constraint `detail_pesanan_ibfk_2`).
4. **Relasi `pesanan` $\leftrightarrow$ `produk` (Many-to-Many / `M:N`)**
   - Dipecah melalui tabel asosiatif/junction `detail_pesanan` dengan **Composite Primary Key (`id_pesanan`, `id_produk`)**, sehingga dalam satu pesanan tidak dapat terjadi duplikasi baris untuk produk yang sama.

---

## 3. Kamus Data & Catatan Desain Penting

### A. Tabel `pelanggan`
- `id_pelanggan` (`INT NOT NULL`, `PRIMARY KEY`) — *Catatan: tidak memakai `AUTO_INCREMENT`.*
- `nama` (`VARCHAR(80) NOT NULL`) — Nama lengkap pelanggan.
- `kota` (`VARCHAR(40) NULL`) — Kota domisili.

### B. Tabel `produk`
- `id_produk` (`INT NOT NULL`, `PRIMARY KEY`) — *Catatan: tidak memakai `AUTO_INCREMENT`.*
- `nama` (`VARCHAR(80) NOT NULL`) — Nama produk.
- `harga` (`DECIMAL(12,2) NULL`) — Harga satuan (Rupiah).
- `stok` (`INT NULL`) — Jumlah stok tersedia.

### C. Tabel `pesanan`
- `id_pesanan` (`INT NOT NULL`, `PRIMARY KEY`) — *Catatan: tidak memakai `AUTO_INCREMENT`.*
- `id_pelanggan` (`INT NULL`, `KEY id_pelanggan`, `FK -> pelanggan.id_pelanggan`).
- `tanggal` (`TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP`).
- `total` (`DECIMAL(12,2) NULL`).

### D. Tabel `detail_pesanan`
- `id_pesanan` (`INT NOT NULL`, `PRIMARY KEY part 1`, `FK -> pesanan.id_pesanan`).
- `id_produk` (`INT NOT NULL`, `PRIMARY KEY part 2`, `KEY id_produk`, `FK -> produk.id_produk`).
- `jumlah` (`INT NULL`).

### Penanganan Skema Non-`AUTO_INCREMENT` dan Foreign Key di Aplikasi
Karena seluruh tabel master/transaksi pada `toko_pulih` tidak menggunakan `AUTO_INCREMENT` dan mempertahankan foreign key `ON DELETE RESTRICT`:
1. **Generasi ID Aman (`src/utils/idGenerator.js`)**: Saat `POST` tanpa ID manual, backend memulai transaksi dan mengeksekusi `SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM <tabel> FOR UPDATE`. Query `MAX(id)` pada Primary Key berjalan dalam $O(1)$ (`Rows fetched before execution`) tanpa memindai 1 juta baris.
2. **Penggabungan Item Duplikat (`src/routes/pesanan.js`)**: Sebelum menyimpan ke `detail_pesanan`, backend menggabungkan item dengan `id_produk` yang sama agar tidak melanggar Composite Primary Key `(id_pesanan, id_produk)`.
3. **Penghapusan Aman (`src/routes/pelanggan.js`, `produk.js`, `pesanan.js`)**:
   - Menghapus `pelanggan` atau `produk` yang masih direferensikan ditolak dengan HTTP `409 Conflict` (`FOREIGN_KEY_REFERENCED`).
   - Menghapus `pesanan` menghapus anak di `detail_pesanan` terlebih dahulu dalam satu transaksi, mengembalikan stok produk, lalu menghapus header `pesanan`.
