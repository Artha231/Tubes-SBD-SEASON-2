/**
 * Skrip Uji Beban Lokal (Read-Only) yang mencerminkan skenario Apache JMeter.
 * Menjalankan server sementara dengan BENCHMARK_MODE=true agar tidak terblokir rate-limiter,
 * lalu mengukur Response Time (Avg/P50/P95/P99/Max), Throughput (RPS), dan Error Rate.
 */
process.env.BENCHMARK_MODE = 'true';

const app = require('../src/app');
const { pool } = require('../src/config/db');

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function runScenario(baseUrl, token, { name, concurrency, iterationsPerWorker, buildPath }) {
  const latencies = [];
  let errorCount = 0;
  const startAll = process.hrtime.bigint();

  async function worker(workerId) {
    for (let i = 0; i < iterationsPerWorker; i += 1) {
      const url = `${baseUrl}${buildPath(workerId, i)}`;
      const t0 = process.hrtime.bigint();
      try {
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` }
        });
        await res.arrayBuffer();
        if (!res.ok) {
          errorCount += 1;
        }
      } catch (_) {
        errorCount += 1;
      } finally {
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        latencies.push(ms);
      }
    }
  }

  await Promise.all(
    Array.from({ length: concurrency }, (_, idx) => worker(idx + 1))
  );

  const totalSec = Number(process.hrtime.bigint() - startAll) / 1e9;
  const totalReq = latencies.length;
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);

  return {
    scenario: name,
    concurrency,
    total_requests: totalReq,
    errors: errorCount,
    error_rate_pct: Number(((errorCount / totalReq) * 100).toFixed(2)),
    duration_sec: Number(totalSec.toFixed(2)),
    throughput_rps: Number((totalReq / totalSec).toFixed(2)),
    min_ms: Number(sorted[0].toFixed(2)),
    avg_ms: Number((sum / totalReq).toFixed(2)),
    p50_ms: Number(percentile(sorted, 50).toFixed(2)),
    p95_ms: Number(percentile(sorted, 95).toFixed(2)),
    p99_ms: Number(percentile(sorted, 99).toFixed(2)),
    max_ms: Number(sorted[sorted.length - 1].toFixed(2))
  };
}

async function main() {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'analis',
        password: process.env.USER_ANALIS_PASS || 'Analis#2026'
      })
    });
    const loginData = await loginRes.json();
    if (!loginRes.ok) {
      throw new Error(`Login benchmark gagal: ${loginData?.error?.message || loginRes.status}`);
    }
    const token = loginData.data.token;

    const results = [];

    results.push(
      await runScenario(baseUrl, token, {
        name: '1. Keyset Pagination Pesanan (GET /api/pesanan?limit=20)',
        concurrency: 25,
        iterationsPerWorker: 10,
        buildPath: () => '/api/pesanan?limit=20'
      })
    );

    results.push(
      await runScenario(baseUrl, token, {
        name: '2. Point Lookup Detail Pesanan (GET /api/pesanan/:id)',
        concurrency: 25,
        iterationsPerWorker: 10,
        buildPath: (w, i) => `/api/pesanan/${1001 + ((w * 100 + i) % 990000)}`
      })
    );

    results.push(
      await runScenario(baseUrl, token, {
        name: '3. Filter Pelanggan (GET /api/pesanan?id_pelanggan=1..20)',
        concurrency: 25,
        iterationsPerWorker: 10,
        buildPath: (w, i) => `/api/pesanan?id_pelanggan=${((w + i) % 20) + 1}&limit=20`
      })
    );

    results.push(
      await runScenario(baseUrl, token, {
        name: '4. Filter Tanggal Tanpa Index (GET /api/pesanan?start_date=...)',
        concurrency: 15,
        iterationsPerWorker: 4,
        buildPath: () => '/api/pesanan?start_date=2026-11-01&end_date=2026-11-30&limit=20'
      })
    );

    results.push(
      await runScenario(baseUrl, token, {
        name: '5. Agregasi Produk Terlaris 1.04jt baris (GET /api/laporan/produk-terlaris)',
        concurrency: 10,
        iterationsPerWorker: 2,
        buildPath: () => '/api/laporan/produk-terlaris?limit=15'
      })
    );

    results.push(
      await runScenario(baseUrl, token, {
        name: '6. Ringkasan Omzet 1jt baris (GET /api/laporan/ringkasan)',
        concurrency: 10,
        iterationsPerWorker: 2,
        buildPath: () => '/api/laporan/ringkasan'
      })
    );

    console.log('\n=== HASIL UJI BEBAN LOKAL TOKO PULIH (READ-ONLY) ===');
    console.table(results);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Benchmark gagal:', err);
  process.exit(1);
});
