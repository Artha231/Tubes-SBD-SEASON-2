const assert = require('node:assert/strict');
const app = require('../src/app');
const { pool } = require('../src/config/db');

async function request(baseUrl, path, { method = 'GET', token = null, body = undefined, headers = {} } = {}) {
  const reqHeaders = { 'Content-Type': 'application/json', ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, body: data };
}

async function login(baseUrl, username, password) {
  const res = await request(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { username, password }
  });
  assert.equal(res.status, 200, `Login ${username} harus berhasil`);
  return res.body.data.token;
}

async function run() {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Security Headers (Helmet) & Unauthenticated Access Rejection (401)
    const health = await request(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(health.headers.get('content-security-policy'));

    const unauth = await request(baseUrl, '/api/pesanan?limit=5');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.body.error.code, 'UNAUTHORIZED');

    // 2. Tolak login salah password & token palsu
    const badLogin = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'WrongPassword!' }
    });
    assert.equal(badLogin.status, 401);

    const tampered = await request(baseUrl, '/api/auth/me', {
      token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbiIsInJvbGUiOiJBRE1JTiJ9.tampered'
    });
    assert.equal(tampered.status, 401);

    // 3. Login keempat user untuk uji SQLi & Access Control (RBAC)
    const [adminToken, kasirToken, gudangToken, analisToken] = await Promise.all([
      login(baseUrl, 'admin', process.env.USER_ADMIN_PASS || 'Admin#2026'),
      login(baseUrl, 'kasir', process.env.USER_KASIR_PASS || 'Kasir#2026'),
      login(baseUrl, 'gudang', process.env.USER_GUDANG_PASS || 'Gudang#2026'),
      login(baseUrl, 'analis', process.env.USER_ANALIS_PASS || 'Analis#2026')
    ]);

    // 4. Uji SQL Injection dengan token terautentikasi
    const sqliId = await request(baseUrl, '/api/pesanan/1%20OR%201=1', { token: adminToken });
    assert.equal(sqliId.status, 400);
    assert.equal(sqliId.body.error.code, 'VALIDATION_ERROR');

    const sqliCust = await request(baseUrl, '/api/pesanan?id_pelanggan=1;DROP%20TABLE%20pesanan', { token: adminToken });
    assert.equal(sqliCust.status, 400);

    const sqliSearch = await request(baseUrl, `/api/produk?search=${encodeURIComponent("' OR '1'='1")}`, {
      token: adminToken
    });
    assert.equal(sqliSearch.status, 200);
    assert.deepEqual(sqliSearch.body.data, []);

    const badDate = await request(baseUrl, '/api/pesanan?start_date=2026-11-01%27%20OR%201=1--', {
      token: adminToken
    });
    assert.equal(badDate.status, 400);

    // 5. Uji RBAC Access Control Matrix (4 Role) tanpa memodifikasi toko_pulih
    // ADMIN: lolos ke endpoint delete/write/laporan (validation 400 membuktikan lolos 403 RBAC)
    assert.equal((await request(baseUrl, '/api/laporan/produk-terlaris?limit=5', { token: adminToken })).status, 200);
    assert.equal((await request(baseUrl, '/api/produk', { method: 'POST', token: adminToken, body: {} })).status, 400);
    assert.equal((await request(baseUrl, '/api/pesanan/0', { method: 'DELETE', token: adminToken })).status, 400);

    // KASIR: boleh pelanggan & buat pesanan, DITOLAK produk write, delete, dan laporan
    assert.equal((await request(baseUrl, '/api/pelanggan?limit=5', { token: kasirToken })).status, 200);
    assert.equal((await request(baseUrl, '/api/pesanan', { method: 'POST', token: kasirToken, body: {} })).status, 400);
    assert.equal((await request(baseUrl, '/api/produk', { method: 'POST', token: kasirToken, body: {} })).status, 403);
    assert.equal((await request(baseUrl, '/api/pelanggan/0', { method: 'DELETE', token: kasirToken })).status, 403);
    assert.equal((await request(baseUrl, '/api/laporan/produk-terlaris?limit=5', { token: kasirToken })).status, 403);

    // GUDANG: boleh produk write & baca pesanan, DITOLAK pelanggan PII, buat pesanan, delete, laporan
    assert.equal((await request(baseUrl, '/api/produk?limit=5', { token: gudangToken })).status, 200);
    assert.equal((await request(baseUrl, '/api/produk', { method: 'POST', token: gudangToken, body: {} })).status, 400);
    assert.equal((await request(baseUrl, '/api/pelanggan?limit=5', { token: gudangToken })).status, 403);
    assert.equal((await request(baseUrl, '/api/pesanan', { method: 'POST', token: gudangToken, body: {} })).status, 403);
    assert.equal((await request(baseUrl, '/api/produk/0', { method: 'DELETE', token: gudangToken })).status, 403);
    assert.equal((await request(baseUrl, '/api/laporan/ringkasan', { token: gudangToken })).status, 403);

    // ANALIS: read-only semua data & laporan, DITOLAK seluruh POST/PUT/DELETE
    assert.equal((await request(baseUrl, '/api/pelanggan?limit=5', { token: analisToken })).status, 200);
    assert.equal((await request(baseUrl, '/api/laporan/produk-terlaris?limit=5', { token: analisToken })).status, 200);
    assert.equal((await request(baseUrl, '/api/pelanggan', { method: 'POST', token: analisToken, body: {} })).status, 403);
    assert.equal((await request(baseUrl, '/api/produk', { method: 'POST', token: analisToken, body: {} })).status, 403);
    assert.equal((await request(baseUrl, '/api/pesanan', { method: 'POST', token: analisToken, body: {} })).status, 403);
    assert.equal((await request(baseUrl, '/api/pesanan/0', { method: 'DELETE', token: analisToken })).status, 403);

    // 6. DoS limit clamping
    const bounded = await request(baseUrl, '/api/pesanan?limit=999999', { token: adminToken });
    assert.equal(bounded.status, 200);
    assert.equal(bounded.body.pagination.limit, 100);
    assert.ok(bounded.body.data.length <= 100);

    console.log('ALL SECURITY & 4-USER RBAC TESTS PASSED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Security test failed:', err);
  process.exit(1);
});
