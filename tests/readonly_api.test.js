const assert = require('node:assert/strict');
const app = require('../src/app');
const { pool } = require('../src/config/db');

async function getJson(baseUrl, path, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${baseUrl}${path}`, { headers });
  const body = await res.json();
  return { status: res.status, body };
}

async function run() {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Login sebagai analis (read-only) untuk menguji seluruh endpoint pembacaan
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'analis',
        password: process.env.USER_ANALIS_PASS || 'Analis#2026'
      })
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const token = loginBody.data.token;

    // 1. Health check
    const health = await getJson(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);
    assert.equal(health.body.data.database.active_database, 'toko_pulih');

    // 2. Dashboard metadata
    const dash = await getJson(baseUrl, '/api/laporan/dashboard', token);
    assert.equal(dash.status, 200);
    assert.equal(dash.body.data.tables.length, 4);
    assert.equal(dash.body.data.recent_orders.length, 5);

    // 3. Pelanggan & Produk master
    const cust = await getJson(baseUrl, '/api/pelanggan?limit=20', token);
    assert.equal(cust.status, 200);
    assert.equal(cust.body.data.length, 20);

    const prod = await getJson(baseUrl, '/api/produk?limit=15', token);
    assert.equal(prod.status, 200);
    assert.equal(prod.body.data.length, 15);

    // 4. Pesanan keyset pagination (halaman 1 & halaman 2)
    const p1 = await getJson(baseUrl, '/api/pesanan?limit=10', token);
    assert.equal(p1.status, 200);
    assert.equal(p1.body.data.length, 10);
    assert.equal(p1.body.pagination.has_more, true);

    const p2 = await getJson(baseUrl, `/api/pesanan?limit=10&before_id=${p1.body.pagination.next_before_id}`, token);
    assert.equal(p2.status, 200);
    assert.equal(p2.body.data.length, 10);
    assert.ok(p2.body.data[0].id_pesanan < p1.body.data[9].id_pesanan);

    // 5. Detail pesanan
    const firstOrderId = p1.body.data[0].id_pesanan;
    const detail = await getJson(baseUrl, `/api/pesanan/${firstOrderId}`, token);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.id_pesanan, firstOrderId);
    assert.ok(Array.isArray(detail.body.data.items));

    // 6. Laporan agregasi
    const topProd = await getJson(baseUrl, '/api/laporan/produk-terlaris?limit=15', token);
    assert.equal(topProd.status, 200);
    assert.equal(topProd.body.data.length, 15);

    const summary = await getJson(baseUrl, '/api/laporan/ringkasan', token);
    assert.equal(summary.status, 200);
    assert.ok(summary.body.data.per_pelanggan.length > 0);
    assert.ok(summary.body.data.per_bulan.length > 0);

    console.log('ALL READ-ONLY API TESTS PASSED (6/6)');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Read-only API test failed:', err);
  process.exit(1);
});
