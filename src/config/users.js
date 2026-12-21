const crypto = require('crypto');

const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  KASIR: 'KASIR',
  GUDANG: 'GUDANG',
  ANALIS: 'ANALIS'
});

/**
 * Matriks hak akses RBAC untuk 4 peran pada Toko Pulih.
 */
const ROLE_DESCRIPTIONS = Object.freeze({
  ADMIN: {
    label: 'Administrator',
    summary: 'Akses penuh: baca/tulis/hapus seluruh master, transaksi, dan laporan analitik.',
    permissions: [
      'dashboard:read',
      'pelanggan:read', 'pelanggan:write', 'pelanggan:delete',
      'produk:read', 'produk:write', 'produk:delete',
      'pesanan:read', 'pesanan:create', 'pesanan:delete',
      'laporan:read'
    ]
  },
  KASIR: {
    label: 'Kasir / Front-Office',
    summary: 'Operasional penjualan: lihat produk, kelola pelanggan (tanpa hapus), buat pesanan baru.',
    permissions: [
      'dashboard:read',
      'pelanggan:read', 'pelanggan:write',
      'produk:read',
      'pesanan:read', 'pesanan:create'
    ]
  },
  GUDANG: {
    label: 'Staf Gudang / Inventaris',
    summary: 'Pengelolaan katalog & stok produk (tanpa hapus), baca daftar pesanan untuk pemenuhan.',
    permissions: [
      'dashboard:read',
      'produk:read', 'produk:write',
      'pesanan:read'
    ]
  },
  ANALIS: {
    label: 'Analis / Auditor (Read-Only)',
    summary: 'Hanya baca seluruh data dan jalankan laporan agregasi; seluruh operasi ubah/hapus ditolak.',
    permissions: [
      'dashboard:read',
      'pelanggan:read',
      'produk:read',
      'pesanan:read',
      'laporan:read'
    ]
  }
});

function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function buildUserRecord({ username, nama, role, password }) {
  const { salt, hash } = hashPassword(password);
  return Object.freeze({
    username,
    nama,
    role,
    salt,
    passwordHash: hash
  });
}

const USERS = [
  buildUserRecord({
    username: 'admin',
    nama: 'Administrator Toko',
    role: ROLES.ADMIN,
    password: process.env.USER_ADMIN_PASS || 'Admin#2026'
  }),
  buildUserRecord({
    username: 'kasir',
    nama: 'Budi Kasir',
    role: ROLES.KASIR,
    password: process.env.USER_KASIR_PASS || 'Kasir#2026'
  }),
  buildUserRecord({
    username: 'gudang',
    nama: 'Siti Gudang',
    role: ROLES.GUDANG,
    password: process.env.USER_GUDANG_PASS || 'Gudang#2026'
  }),
  buildUserRecord({
    username: 'analis',
    nama: 'Rina Analis',
    role: ROLES.ANALIS,
    password: process.env.USER_ANALIS_PASS || 'Analis#2026'
  })
];

const USER_MAP = new Map(USERS.map((u) => [u.username, u]));

/**
 * Memverifikasi username & password secara constant-time (anti timing attack).
 */
function verifyCredentials(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return null;
  const user = USER_MAP.get(username.trim().toLowerCase());
  if (!user) return null;

  const candidate = crypto.scryptSync(password, user.salt, 64);
  const stored = Buffer.from(user.passwordHash, 'hex');
  if (candidate.length !== stored.length || !crypto.timingSafeEqual(candidate, stored)) {
    return null;
  }

  const meta = ROLE_DESCRIPTIONS[user.role];
  return {
    username: user.username,
    nama: user.nama,
    role: user.role,
    role_label: meta.label,
    permissions: meta.permissions
  };
}

module.exports = {
  ROLES,
  ROLE_DESCRIPTIONS,
  verifyCredentials
};
