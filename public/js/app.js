const state = {
  user: null,
  rolesMatrix: null,
  customers: [],
  products: [],
  ordersCursor: {
    nextBeforeId: null,
    nextAfterId: null,
    historyStack: []
  }
};

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRupiah(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Number(num || 0));
}

function formatNumber(num) {
  return new Intl.NumberFormat('id-ID').format(Number(num || 0));
}

function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID');
}

function showAlert(message, type = 'success') {
  const box = document.getElementById('alertBox');
  box.textContent = message;
  box.className = `alert ${type}`;
  box.classList.remove('hidden');
  setTimeout(() => {
    box.classList.add('hidden');
  }, 5000);
}

function showLoginAlert(message, type = 'error') {
  const box = document.getElementById('loginAlertBox');
  box.textContent = message;
  box.className = `alert ${type}`;
  box.classList.remove('hidden');
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    if (res.status === 401 && url !== '/api/auth/login' && url !== '/api/auth/me') {
      handleLoggedOut();
    }
    const msg = data?.error?.message || `Permintaan gagal (HTTP ${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

function hasPermission(perm) {
  return Boolean(state.user && Array.isArray(state.user.permissions) && state.user.permissions.includes(perm));
}

// --- AUTH FLOW ---
async function checkSession() {
  try {
    const res = await apiFetch('/api/auth/me');
    await handleLoggedIn(res.data.user);
  } catch (_) {
    handleLoggedOut();
  }
}

async function handleLoggedIn(user) {
  state.user = user;
  document.getElementById('loginSection').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  document.getElementById('userSessionBox').classList.remove('hidden');
  document.getElementById('activeUserLabel').textContent = `${user.nama} (${user.role})`;
  document.getElementById('loginAlertBox').classList.add('hidden');

  applyRoleVisibility();
  await Promise.all([loadDashboard(), loadMasterData(), loadRolesMatrix()]);
}

function handleLoggedOut() {
  state.user = null;
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('userSessionBox').classList.add('hidden');
  document.getElementById('loginSection').classList.remove('hidden');
}

function applyRoleVisibility() {
  // Tombol aksi disesuaikan role, namun endpoint tetap terproteksi RBAC di server
  document.getElementById('toggleOrderFormBtn').classList.toggle('hidden', !hasPermission('pesanan:create'));
  document.getElementById('newProductBtn').classList.toggle('hidden', !hasPermission('produk:write'));
  document.getElementById('newCustomerBtn').classList.toggle('hidden', !hasPermission('pelanggan:write'));
  document.getElementById('rbacProbeBody').innerHTML =
    '<tr><td colspan="4" class="muted">Klik "Jalankan Uji Akses Role Aktif" untuk memulai pengujian.</td></tr>';
}

// --- HEALTH & DASHBOARD ---
async function checkDbHealth() {
  const badge = document.getElementById('dbStatusBadge');
  try {
    const res = await apiFetch('/api/health');
    const db = res.data.database;
    badge.textContent = `MySQL ${db.mysql_version} • ${db.active_database}`;
    badge.className = 'db-badge ok';
  } catch (_) {
    badge.textContent = 'Koneksi DB Gagal';
    badge.className = 'db-badge err';
  }
}

async function loadDashboard() {
  try {
    const res = await apiFetch('/api/laporan/dashboard');
    const { tables, recent_orders: recentOrders, low_stock_products: lowStock } = res.data;

    document.getElementById('tableStatsGrid').innerHTML = tables
      .map(
        (t) => `
        <div class="stat-card">
          <div class="stat-title">${escapeHtml(t.table_name)}</div>
          <div class="stat-value">~${formatNumber(t.estimated_rows)}</div>
          <div class="stat-sub">Data: ${escapeHtml(t.data_mb)} MB • Index: ${escapeHtml(t.index_mb)} MB</div>
        </div>`
      )
      .join('');

    document.getElementById('recentOrdersBody').innerHTML = recentOrders
      .map(
        (o) => `
        <tr>
          <td>#${escapeHtml(o.id_pesanan)}</td>
          <td>${escapeHtml(o.nama_pelanggan || `ID ${o.id_pelanggan}`)}</td>
          <td>${escapeHtml(formatDate(o.tanggal))}</td>
          <td>${escapeHtml(formatRupiah(o.total))}</td>
        </tr>`
      )
      .join('');

    document.getElementById('lowStockBody').innerHTML = lowStock
      .map(
        (p) => `
        <tr>
          <td>#${escapeHtml(p.id_produk)}</td>
          <td>${escapeHtml(p.nama)}</td>
          <td>${escapeHtml(formatRupiah(p.harga))}</td>
          <td><strong>${escapeHtml(p.stok)}</strong></td>
        </tr>`
      )
      .join('');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// --- MASTER DATA CACHE ---
async function loadMasterData() {
  const tasks = [apiFetch('/api/produk?limit=100')];
  if (hasPermission('pelanggan:read')) {
    tasks.push(apiFetch('/api/pelanggan?limit=100'));
  } else {
    tasks.push(Promise.resolve({ data: [] }));
  }

  const [prodRes, custRes] = await Promise.all(tasks);
  state.products = prodRes.data;
  state.customers = custRes.data;
  populateCustomerSelects();
}

function populateCustomerSelects() {
  const filterSel = document.getElementById('filterCustomer');
  const orderSel = document.getElementById('orderCustomerSelect');

  const currentFilter = filterSel.value;
  filterSel.innerHTML =
    '<option value="">Semua Pelanggan</option>' +
    state.customers
      .map((c) => `<option value="${c.id_pelanggan}">${escapeHtml(c.nama)} (${escapeHtml(c.kota || '-')})</option>`)
      .join('');
  filterSel.value = currentFilter;

  orderSel.innerHTML = state.customers
    .map((c) => `<option value="${c.id_pelanggan}">${escapeHtml(c.nama)} — ${escapeHtml(c.kota || '-')}</option>`)
    .join('');
}

// --- PESANAN ---
async function loadOrders({ beforeId = null, afterId = null } = {}) {
  try {
    const params = new URLSearchParams();
    const limit = document.getElementById('filterLimit').value || '20';
    params.set('limit', limit);

    const cust = document.getElementById('filterCustomer').value;
    const startDate = document.getElementById('filterStartDate').value;
    const endDate = document.getElementById('filterEndDate').value;

    if (cust) params.set('id_pelanggan', cust);
    if (startDate) params.set('start_date', startDate);
    if (endDate) params.set('end_date', endDate);
    if (beforeId) params.set('before_id', beforeId);
    if (afterId) params.set('after_id', afterId);

    const res = await apiFetch(`/api/pesanan?${params.toString()}`);
    const items = res.data;
    const pg = res.pagination;

    state.ordersCursor.nextBeforeId = pg.next_before_id;
    state.ordersCursor.nextAfterId = pg.next_after_id;

    const canDeleteOrder = hasPermission('pesanan:delete');
    const tbody = document.getElementById('ordersTableBody');
    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">Tidak ada data pesanan yang sesuai.</td></tr>';
    } else {
      tbody.innerHTML = items
        .map(
          (o) => `
          <tr>
            <td>#${escapeHtml(o.id_pesanan)}</td>
            <td>${escapeHtml(o.nama_pelanggan || `ID ${o.id_pelanggan}`)}</td>
            <td>${escapeHtml(o.kota_pelanggan || '-')}</td>
            <td>${escapeHtml(formatDate(o.tanggal))}</td>
            <td>${escapeHtml(formatRupiah(o.total))}</td>
            <td>
              <button class="btn btn-secondary btn-sm" data-action="detail-order" data-id="${o.id_pesanan}">Detail</button>
              ${canDeleteOrder ? `<button class="btn btn-danger btn-sm" data-action="delete-order" data-id="${o.id_pesanan}">Hapus</button>` : ''}
            </td>
          </tr>`
        )
        .join('');
    }

    document.getElementById('nextOrdersBtn').disabled = !pg.has_more && !afterId;
    document.getElementById('prevOrdersBtn').disabled = state.ordersCursor.historyStack.length === 0;
    document.getElementById('ordersCursorInfo').textContent =
      items.length > 0
        ? `ID #${items[0].id_pesanan} s/d #${items[items.length - 1].id_pesanan}`
        : 'Tidak ada data';
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function openOrderDetail(id) {
  try {
    const res = await apiFetch(`/api/pesanan/${id}`);
    const o = res.data;
    document.getElementById('modalOrderTitle').textContent = `Detail Pesanan #${o.id_pesanan}`;
    document.getElementById('modalOrderMeta').innerHTML = `
      <div><strong>Pelanggan:</strong> ${escapeHtml(o.nama_pelanggan || '-')}</div>
      <div><strong>Kota:</strong> ${escapeHtml(o.kota_pelanggan || '-')}</div>
      <div><strong>Tanggal:</strong> ${escapeHtml(formatDate(o.tanggal))}</div>
      <div><strong>Total:</strong> ${escapeHtml(formatRupiah(o.total))}</div>
    `;
    document.getElementById('modalOrderItemsBody').innerHTML = o.items
      .map(
        (it) => `
        <tr>
          <td>#${escapeHtml(it.id_produk)}</td>
          <td>${escapeHtml(it.nama_produk)}</td>
          <td>${escapeHtml(formatRupiah(it.harga_satuan))}</td>
          <td>${escapeHtml(it.jumlah)}</td>
          <td>${escapeHtml(formatRupiah(it.subtotal))}</td>
        </tr>`
      )
      .join('');
    document.getElementById('orderDetailModal').classList.remove('hidden');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

function addOrderItemRow() {
  const container = document.getElementById('orderItemsContainer');
  const row = document.createElement('div');
  row.className = 'order-item-row';

  const select = document.createElement('select');
  select.className = 'order-product-select';
  select.required = true;
  select.innerHTML = state.products
    .map(
      (p) =>
        `<option value="${p.id_produk}" data-harga="${p.harga}">${escapeHtml(p.nama)} (${escapeHtml(
          formatRupiah(p.harga)
        )} | Stok: ${p.stok})</option>`
    )
    .join('');

  const qtyInput = document.createElement('input');
  qtyInput.type = 'number';
  qtyInput.className = 'order-qty-input';
  qtyInput.min = '1';
  qtyInput.value = '1';
  qtyInput.required = true;

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-danger btn-sm';
  removeBtn.textContent = 'Hapus';
  removeBtn.addEventListener('click', () => {
    if (container.children.length > 1) {
      row.remove();
      updateOrderPreviewTotal();
    }
  });

  select.addEventListener('change', updateOrderPreviewTotal);
  qtyInput.addEventListener('input', updateOrderPreviewTotal);

  row.append(select, qtyInput, removeBtn);
  container.appendChild(row);
  updateOrderPreviewTotal();
}

function updateOrderPreviewTotal() {
  let total = 0;
  document.querySelectorAll('.order-item-row').forEach((row) => {
    const sel = row.querySelector('.order-product-select');
    const qty = Number(row.querySelector('.order-qty-input').value || 0);
    const opt = sel.options[sel.selectedIndex];
    const harga = Number(opt?.dataset?.harga || 0);
    if (qty > 0 && harga >= 0) total += qty * harga;
  });
  document.getElementById('orderPreviewTotal').textContent = formatRupiah(total);
}

// --- PRODUK ---
async function loadProducts(search = '') {
  try {
    const res = await apiFetch(`/api/produk?limit=100&search=${encodeURIComponent(search)}`);
    if (!search) state.products = res.data;
    const canWrite = hasPermission('produk:write');
    const canDelete = hasPermission('produk:delete');
    document.getElementById('productsTableBody').innerHTML = res.data
      .map(
        (p) => `
        <tr>
          <td>#${escapeHtml(p.id_produk)}</td>
          <td>${escapeHtml(p.nama)}</td>
          <td>${escapeHtml(formatRupiah(p.harga))}</td>
          <td>${escapeHtml(p.stok)}</td>
          <td>
            ${canWrite ? `<button class="btn btn-secondary btn-sm" data-action="edit-product" data-id="${p.id_produk}">Edit</button>` : '<span class="muted">Read-only</span>'}
            ${canDelete ? `<button class="btn btn-danger btn-sm" data-action="delete-product" data-id="${p.id_produk}">Hapus</button>` : ''}
          </td>
        </tr>`
      )
      .join('');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// --- PELANGGAN ---
async function loadCustomers(search = '') {
  try {
    const res = await apiFetch(`/api/pelanggan?limit=100&search=${encodeURIComponent(search)}`);
    if (!search) {
      state.customers = res.data;
      populateCustomerSelects();
    }
    const canWrite = hasPermission('pelanggan:write');
    const canDelete = hasPermission('pelanggan:delete');
    document.getElementById('customersTableBody').innerHTML = res.data
      .map(
        (c) => `
        <tr>
          <td>#${escapeHtml(c.id_pelanggan)}</td>
          <td>${escapeHtml(c.nama)}</td>
          <td>${escapeHtml(c.kota || '-')}</td>
          <td>
            ${canWrite ? `<button class="btn btn-secondary btn-sm" data-action="edit-customer" data-id="${c.id_pelanggan}">Edit</button>` : '<span class="muted">Read-only</span>'}
            ${canDelete ? `<button class="btn btn-danger btn-sm" data-action="delete-customer" data-id="${c.id_pelanggan}">Hapus</button>` : ''}
          </td>
        </tr>`
      )
      .join('');
  } catch (err) {
    document.getElementById('customersTableBody').innerHTML =
      `<tr><td colspan="4" class="muted">${escapeHtml(err.message)}</td></tr>`;
    showAlert(err.message, 'error');
  }
}

// --- LAPORAN ---
async function loadTopProducts() {
  const badge = document.getElementById('topProductsTiming');
  badge.textContent = 'Menghitung...';
  try {
    const res = await apiFetch('/api/laporan/produk-terlaris?limit=15');
    badge.textContent = `${res.meta.query_time_ms} ms`;
    document.getElementById('topProductsBody').innerHTML = res.data
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.nama)}</td>
          <td>${formatNumber(r.jumlah_transaksi)}</td>
          <td><strong>${formatNumber(r.total_unit_terjual)}</strong></td>
          <td>${escapeHtml(formatRupiah(r.estimasi_omzet))}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    badge.textContent = 'Ditolak/Gagal';
    showAlert(err.message, 'error');
  }
}

async function loadMonthlySummary() {
  const badge = document.getElementById('summaryTiming');
  badge.textContent = 'Menghitung...';
  try {
    const res = await apiFetch('/api/laporan/ringkasan');
    badge.textContent = `${res.meta.query_time_ms} ms`;
    document.getElementById('monthlySummaryBody').innerHTML = res.data.per_bulan
      .map(
        (m) => `
        <tr>
          <td>${escapeHtml(m.bulan)}</td>
          <td>${formatNumber(m.total_pesanan)}</td>
          <td>${escapeHtml(formatRupiah(m.total_omzet))}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    badge.textContent = 'Ditolak/Gagal';
    showAlert(err.message, 'error');
  }
}

// --- ACCESS CONTROL TESTER ---
async function loadRolesMatrix() {
  try {
    const res = await apiFetch('/api/auth/roles');
    state.rolesMatrix = res.data;
    const usernames = {
      ADMIN: 'admin',
      KASIR: 'kasir',
      GUDANG: 'gudang',
      ANALIS: 'analis'
    };
    document.getElementById('roleMatrixBody').innerHTML = Object.entries(res.data)
      .map(
        ([role, info]) => `
        <tr>
          <td><code>${escapeHtml(usernames[role] || role.toLowerCase())}</code></td>
          <td><strong>${escapeHtml(role)}</strong> (${escapeHtml(info.label)})</td>
          <td>${escapeHtml(info.summary)}</td>
        </tr>`
      )
      .join('');
  } catch (_) {
    // Abaikan jika belum login
  }
}

async function runRbacProbe() {
  const probes = [
    { label: 'GET /api/laporan/dashboard', method: 'GET', url: '/api/laporan/dashboard', allowed: ['ADMIN', 'KASIR', 'GUDANG', 'ANALIS'] },
    { label: 'GET /api/pelanggan (Baca PII)', method: 'GET', url: '/api/pelanggan?limit=5', allowed: ['ADMIN', 'KASIR', 'ANALIS'] },
    { label: 'POST /api/pelanggan (Tambah/Ubah)', method: 'POST', url: '/api/pelanggan', body: {}, allowed: ['ADMIN', 'KASIR'] },
    { label: 'DELETE /api/pelanggan/0 (Hapus)', method: 'DELETE', url: '/api/pelanggan/0', allowed: ['ADMIN'] },
    { label: 'GET /api/produk (Baca Katalog)', method: 'GET', url: '/api/produk?limit=5', allowed: ['ADMIN', 'KASIR', 'GUDANG', 'ANALIS'] },
    { label: 'POST /api/produk (Tambah/Ubah)', method: 'POST', url: '/api/produk', body: {}, allowed: ['ADMIN', 'GUDANG'] },
    { label: 'DELETE /api/produk/0 (Hapus)', method: 'DELETE', url: '/api/produk/0', allowed: ['ADMIN'] },
    { label: 'GET /api/pesanan (Baca Transaksi)', method: 'GET', url: '/api/pesanan?limit=5', allowed: ['ADMIN', 'KASIR', 'GUDANG', 'ANALIS'] },
    { label: 'POST /api/pesanan (Buat Transaksi)', method: 'POST', url: '/api/pesanan', body: {}, allowed: ['ADMIN', 'KASIR'] },
    { label: 'DELETE /api/pesanan/0 (Hapus)', method: 'DELETE', url: '/api/pesanan/0', allowed: ['ADMIN'] },
    { label: 'GET /api/laporan/produk-terlaris', method: 'GET', url: '/api/laporan/produk-terlaris?limit=5', allowed: ['ADMIN', 'ANALIS'] }
  ];

  const role = state.user?.role;
  const tbody = document.getElementById('rbacProbeBody');
  tbody.innerHTML = '<tr><td colspan="4" class="muted">Menguji seluruh endpoint...</td></tr>';

  const rows = [];
  for (const p of probes) {
    const shouldAllow = p.allowed.includes(role);
    const res = await fetch(p.url, {
      method: p.method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: p.body ? JSON.stringify(p.body) : undefined
    });
    const actualAllowed = res.status !== 403 && res.status !== 401;
    const statusText = actualAllowed
      ? `HTTP ${res.status} — Lolos Otorisasi`
      : `HTTP ${res.status} — Ditolak (Forbidden)`;
    const badgeClass = actualAllowed ? 'status-allow' : 'status-deny';

    rows.push(`
      <tr>
        <td><code>${escapeHtml(p.label)}</code></td>
        <td>${escapeHtml(p.allowed.join(', '))}</td>
        <td>${shouldAllow ? 'Diizinkan' : 'Ditolak (403)'}</td>
        <td><span class="${badgeClass}">${escapeHtml(statusText)}</span></td>
      </tr>
    `);
  }
  tbody.innerHTML = rows.join('');
}

// --- EVENT LISTENERS ---
function setupEvents() {
  // Login & demo fill
  document.querySelectorAll('.demo-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('loginUsername').value = btn.dataset.user;
      document.getElementById('loginPassword').value = btn.dataset.pass;
    });
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const username = document.getElementById('loginUsername').value;
      const password = document.getElementById('loginPassword').value;
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      await handleLoggedIn(res.data.user);
    } catch (err) {
      showLoginAlert(err.message, 'error');
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    handleLoggedOut();
  });

  // Navigation tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.tab;
      document.getElementById(`tab-${target}`).classList.add('active');
      if (target === 'pesanan') loadOrders();
      if (target === 'produk') loadProducts();
      if (target === 'pelanggan') loadCustomers();
    });
  });

  document.getElementById('refreshDashboardBtn').addEventListener('click', loadDashboard);
  document.getElementById('runRbacProbeBtn').addEventListener('click', runRbacProbe);

  // Orders filter & pagination
  document.getElementById('orderFilterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.ordersCursor.historyStack = [];
    loadOrders();
  });

  document.getElementById('resetOrderFilterBtn').addEventListener('click', () => {
    document.getElementById('filterCustomer').value = '';
    document.getElementById('filterStartDate').value = '';
    document.getElementById('filterEndDate').value = '';
    state.ordersCursor.historyStack = [];
    loadOrders();
  });

  document.getElementById('nextOrdersBtn').addEventListener('click', () => {
    if (!state.ordersCursor.nextBeforeId) return;
    state.ordersCursor.historyStack.push(state.ordersCursor.nextAfterId);
    loadOrders({ beforeId: state.ordersCursor.nextBeforeId });
  });

  document.getElementById('prevOrdersBtn').addEventListener('click', () => {
    const prevAfter = state.ordersCursor.historyStack.pop();
    if (state.ordersCursor.historyStack.length === 0) {
      loadOrders();
    } else if (prevAfter) {
      loadOrders({ beforeId: prevAfter + 1 });
    }
  });

  // Order creation form
  document.getElementById('toggleOrderFormBtn').addEventListener('click', () => {
    const card = document.getElementById('orderFormCard');
    card.classList.toggle('hidden');
    if (!card.classList.contains('hidden') && document.getElementById('orderItemsContainer').children.length === 0) {
      addOrderItemRow();
    }
  });

  document.getElementById('cancelOrderFormBtn').addEventListener('click', () => {
    document.getElementById('orderFormCard').classList.add('hidden');
  });

  document.getElementById('addOrderItemBtn').addEventListener('click', addOrderItemRow);

  document.getElementById('createOrderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const id_pelanggan = Number(document.getElementById('orderCustomerSelect').value);
      const items = Array.from(document.querySelectorAll('.order-item-row')).map((row) => ({
        id_produk: Number(row.querySelector('.order-product-select').value),
        jumlah: Number(row.querySelector('.order-qty-input').value)
      }));

      const res = await apiFetch('/api/pesanan', {
        method: 'POST',
        body: JSON.stringify({ id_pelanggan, items })
      });
      showAlert(`Pesanan #${res.data.id_pesanan} berhasil disimpan (Total: ${formatRupiah(res.data.total)}).`);
      document.getElementById('orderFormCard').classList.add('hidden');
      document.getElementById('orderItemsContainer').innerHTML = '';
      await loadMasterData();
      await loadOrders();
      await loadDashboard();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // Order table actions
  document.getElementById('ordersTableBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'detail-order') {
      openOrderDetail(id);
    } else if (btn.dataset.action === 'delete-order') {
      if (!confirm(`Hapus pesanan #${id}? Stok produk akan dikembalikan.`)) return;
      try {
        const res = await apiFetch(`/api/pesanan/${id}`, { method: 'DELETE' });
        showAlert(res.message);
        await loadMasterData();
        await loadOrders();
        await loadDashboard();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    }
  });

  document.getElementById('closeModalBtn').addEventListener('click', () => {
    document.getElementById('orderDetailModal').classList.add('hidden');
  });

  // Product CRUD
  document.getElementById('newProductBtn').addEventListener('click', () => {
    document.getElementById('productFormTitle').textContent = 'Tambah Produk';
    document.getElementById('productIdInput').value = '';
    document.getElementById('productForm').reset();
    document.getElementById('productFormCard').classList.remove('hidden');
  });

  document.getElementById('cancelProductBtn').addEventListener('click', () => {
    document.getElementById('productFormCard').classList.add('hidden');
  });

  document.getElementById('productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('productIdInput').value;
    const payload = {
      nama: document.getElementById('productNameInput').value,
      harga: Number(document.getElementById('productPriceInput').value),
      stok: Number(document.getElementById('productStockInput').value)
    };
    try {
      if (id) {
        await apiFetch(`/api/produk/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showAlert(`Produk #${id} berhasil diperbarui.`);
      } else {
        await apiFetch('/api/produk', { method: 'POST', body: JSON.stringify(payload) });
        showAlert('Produk baru berhasil ditambahkan.');
      }
      document.getElementById('productFormCard').classList.add('hidden');
      await loadProducts();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  document.getElementById('productSearchBtn').addEventListener('click', () => {
    loadProducts(document.getElementById('productSearchInput').value);
  });

  document.getElementById('productsTableBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (btn.dataset.action === 'edit-product') {
      const prod = state.products.find((p) => p.id_produk === id);
      if (!prod) return;
      document.getElementById('productFormTitle').textContent = `Edit Produk #${id}`;
      document.getElementById('productIdInput').value = id;
      document.getElementById('productNameInput').value = prod.nama;
      document.getElementById('productPriceInput').value = prod.harga;
      document.getElementById('productStockInput').value = prod.stok;
      document.getElementById('productFormCard').classList.remove('hidden');
    } else if (btn.dataset.action === 'delete-product') {
      if (!confirm(`Hapus produk #${id}?`)) return;
      try {
        const res = await apiFetch(`/api/produk/${id}`, { method: 'DELETE' });
        showAlert(res.message);
        await loadProducts();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    }
  });

  // Customer CRUD
  document.getElementById('newCustomerBtn').addEventListener('click', () => {
    document.getElementById('customerFormTitle').textContent = 'Tambah Pelanggan';
    document.getElementById('customerIdInput').value = '';
    document.getElementById('customerForm').reset();
    document.getElementById('customerFormCard').classList.remove('hidden');
  });

  document.getElementById('cancelCustomerBtn').addEventListener('click', () => {
    document.getElementById('customerFormCard').classList.add('hidden');
  });

  document.getElementById('customerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('customerIdInput').value;
    const payload = {
      nama: document.getElementById('customerNameInput').value,
      kota: document.getElementById('customerCityInput').value
    };
    try {
      if (id) {
        await apiFetch(`/api/pelanggan/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showAlert(`Pelanggan #${id} berhasil diperbarui.`);
      } else {
        await apiFetch('/api/pelanggan', { method: 'POST', body: JSON.stringify(payload) });
        showAlert('Pelanggan baru berhasil ditambahkan.');
      }
      document.getElementById('customerFormCard').classList.add('hidden');
      await loadCustomers();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  document.getElementById('customerSearchBtn').addEventListener('click', () => {
    loadCustomers(document.getElementById('customerSearchInput').value);
  });

  document.getElementById('customersTableBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (btn.dataset.action === 'edit-customer') {
      const cust = state.customers.find((c) => c.id_pelanggan === id);
      if (!cust) return;
      document.getElementById('customerFormTitle').textContent = `Edit Pelanggan #${id}`;
      document.getElementById('customerIdInput').value = id;
      document.getElementById('customerNameInput').value = cust.nama;
      document.getElementById('customerCityInput').value = cust.kota || '';
      document.getElementById('customerFormCard').classList.remove('hidden');
    } else if (btn.dataset.action === 'delete-customer') {
      if (!confirm(`Hapus pelanggan #${id}?`)) return;
      try {
        const res = await apiFetch(`/api/pelanggan/${id}`, { method: 'DELETE' });
        showAlert(res.message);
        await loadCustomers();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    }
  });

  // Reports
  document.getElementById('loadTopProductsBtn').addEventListener('click', loadTopProducts);
  document.getElementById('loadSummaryBtn').addEventListener('click', loadMonthlySummary);
}

document.addEventListener('DOMContentLoaded', async () => {
  setupEvents();
  await checkDbHealth();
  await checkSession();
});
