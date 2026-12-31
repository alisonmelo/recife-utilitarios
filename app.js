const STORAGE_API_URL_KEY = 'recife_utilitarios_api_url';
const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const state = {
  apiBaseUrl: localStorage.getItem(STORAGE_API_URL_KEY) || '',
  mode: 'snapshot', // 'snapshot' | 'live'
  sweep: null,
  allQuotes: [],
  providers: [],
  selectedWindow: 'all',
  selectedType: 'all',
  selectedSupplier: 'all',
  searchQuery: '',
};

const els = {
  sourcePill: document.getElementById('data-source-pill'),
  heroHeading: document.getElementById('hero-heading'),
  heroMeta: document.getElementById('hero-meta'),
  heroPrice: document.getElementById('hero-price-value'),
  heroBookLink: document.getElementById('hero-book-link'),
  windowsGrid: document.getElementById('windows-grid'),
  btnAllWindows: document.getElementById('btn-all-windows'),
  filterWindow: document.getElementById('filter-window'),
  filterType: document.getElementById('filter-type'),
  filterSupplier: document.getElementById('filter-supplier'),
  filterQuery: document.getElementById('filter-query'),
  btnResetFilters: document.getElementById('btn-reset-filters'),
  liveQueryForm: document.getElementById('live-query-form'),
  liveRetirada: document.getElementById('live-retirada'),
  liveDevolucao: document.getElementById('live-devolucao'),
  liveRefresh: document.getElementById('live-refresh'),
  btnLiveSearch: document.getElementById('btn-live-search'),
  kpiCount: document.getElementById('kpi-count'),
  kpiMin: document.getElementById('kpi-min'),
  kpiAvg: document.getElementById('kpi-avg'),
  kpiUpdated: document.getElementById('kpi-updated'),
  table: document.getElementById('quotes-table'),
  tbody: document.getElementById('quotes-tbody'),
  emptyState: document.getElementById('empty-state'),
  tableStatus: document.getElementById('table-status'),
  auditBadge: document.getElementById('audit-badge'),
  auditGrid: document.getElementById('audit-grid'),
  apiDialog: document.getElementById('api-dialog'),
  openApiModalBtn: document.getElementById('open-api-modal-btn'),
  apiUrlInput: document.getElementById('api-url-input'),
  apiTestFeedback: document.getElementById('api-test-feedback'),
  btnTestApi: document.getElementById('btn-test-api'),
  btnDisconnectApi: document.getElementById('btn-disconnect-api'),
};

function fmtBRL(value) {
  return typeof value === 'number' && !Number.isNaN(value) ? brlFormatter.format(value) : '—';
}

function fmtType(type) {
  return type === 'furgao' ? 'Furgão' : 'Picape CS';
}

function fmtPayment(opt) {
  switch (opt) {
    case 'pix': return 'PIX';
    case 'pre_pago_cartao': return 'Pré-pago (-5%)';
    case 'agregador_online': return 'Online (Agreg.)';
    case 'pagamento_loja': return 'Balcão / Loja';
    default: return opt || 'Padrão';
  }
}

function fmtTimestamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function shortWindowLabel(janela) {
  return (janela || '').replace(' (Qua-Sex)', '').replace(/\/2027/g, '/27');
}

/* ============================================================================
 * Modern Web Guidance Fallbacks (Invoker commands & dialog closedby)
 * ========================================================================== */
function setupModernFallbacks() {
  // Fallback for command="show-modal" / command="close" / command="--sort" when commandForElement is unsupported
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    els.openApiModalBtn?.addEventListener('click', () => els.apiDialog?.showModal());
    document.querySelectorAll('button[command="close"]').forEach((btn) => {
      btn.addEventListener('click', () => els.apiDialog?.close());
    });
    for (const button of els.table.tHead.querySelectorAll('button[command="--sort"]')) {
      button.addEventListener('click', () => sortTableByButton(button));
    }
  }

  // Fallback for <dialog closedby="any"> light-dismiss
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    els.apiDialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, els.apiDialog);
    });
    els.apiDialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, els.apiDialog)) els.apiDialog.close();
    });
  }

  // Reset dialog returnValue cleanly on close
  els.apiDialog.addEventListener('close', () => {
    els.apiDialog.returnValue = '';
  });
}

/* ============================================================================
 * Sortable Table (in-place DOM row reordering per Modern Web Guidance)
 * ========================================================================== */
els.table.addEventListener('command', (event) => {
  if (event.command === '--sort' && event.source) {
    sortTableByButton(event.source);
  }
});

function reorderRows(container, orderedRows) {
  const move = typeof container.moveBefore === 'function'
    ? (row) => container.moveBefore(row, null)
    : (row) => container.appendChild(row);
  for (const row of orderedRows) move(row);
}

function sortTableByButton(button) {
  const th = button.closest('th');
  if (!th) return;
  const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';

  for (const header of els.table.tHead.rows[0].cells) {
    header.removeAttribute('aria-sort');
  }
  th.setAttribute('aria-sort', direction);

  const colIdx = th.cellIndex;
  const type = th.dataset.type || 'string';
  const factor = direction === 'ascending' ? 1 : -1;

  const rows = [...els.tbody.rows];
  const keyed = rows.map((row) => {
    const cell = row.cells[colIdx];
    const raw = cell?.dataset.value ?? cell?.textContent.trim() ?? '';
    return { row, val: type === 'number' ? Number(raw) : raw };
  });

  keyed.sort((a, b) =>
    factor * (type === 'number' ? a.val - b.val : collator.compare(a.val, b.val))
  );

  const ordered = keyed.map((k) => k.row);
  const apply = () => reorderRows(els.tbody, ordered);
  if (typeof els.table.startViewTransition === 'function') {
    els.table.startViewTransition(apply);
  } else {
    apply();
  }

  els.tableStatus.textContent = `Ordenado por ${button.textContent.trim()}, ${
    direction === 'ascending' ? 'crescente' : 'decrescente'
  }, ${ordered.length} ofertas`;
}

/* ============================================================================
 * Data Loading (Snapshot JSON or Live API)
 * ========================================================================== */
async function loadInitialData() {
  // Auto-detect if served directly by our local Express server (same origin has /api/health)
  if (!state.apiBaseUrl && window.location.protocol.startsWith('http') && !window.location.hostname.endsWith('github.io')) {
    try {
      const probe = await fetch('/api/health');
      if (probe.ok) {
        state.apiBaseUrl = window.location.origin;
      }
    } catch {
      // Fall back to static snapshot
    }
  }

  if (state.apiBaseUrl) {
    const ok = await tryLoadFromLiveApi(state.apiBaseUrl, false);
    if (ok) return;
  }

  await loadStaticSnapshot();
}

async function loadStaticSnapshot() {
  state.mode = 'snapshot';
  els.liveQueryForm.hidden = true;
  els.sourcePill.textContent = 'Snapshot Janeiro/2027';
  els.sourcePill.className = 'pill pill--snapshot';

  const res = await fetch('./data/janeiro-2027.json');
  if (!res.ok) throw new Error(`Falha ao carregar snapshot (${res.status})`);
  const sweep = await res.json();
  applySweepData(sweep);
}

async function tryLoadFromLiveApi(baseUrl, refresh = false) {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${cleanUrl}/api/janeiro-completo${refresh ? '?refresh=true' : ''}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const sweep = await res.json();
    state.mode = 'live';
    state.apiBaseUrl = cleanUrl;
    els.liveQueryForm.hidden = false;
    els.sourcePill.textContent = 'API Ao Vivo Conectada';
    els.sourcePill.className = 'pill pill--live';
    applySweepData(sweep);
    return true;
  } catch (err) {
    console.warn('Live API fallback to snapshot:', err);
    return false;
  }
}

function applySweepData(sweep) {
  state.sweep = sweep;
  state.allQuotes = sweep.rankingGeral || [];
  state.providers = sweep.statusPorFonte || [];

  // Hero Banner
  const best = sweep.melhorOpcaoDoMes;
  if (best) {
    els.heroHeading.textContent = `${best.supplier} — ${best.models}`;
    els.heroMeta.textContent = `${best.janela} • ${best.locationName} • KM Livre`;
    els.heroPrice.textContent = fmtBRL(best.totalWithTaxesBRL);
    els.heroBookLink.href = best.bookingUrl || '#ranking-section';
  }

  els.kpiUpdated.textContent = fmtTimestamp(sweep.generatedAt);

  // Populate Window Cards + Select
  const minWindowPrice = Math.min(
    ...(sweep.janelas || []).map((j) => j.menorPrecoTotalBRL ?? Infinity)
  );
  els.windowsGrid.replaceChildren();
  els.filterWindow.innerHTML = '<option value="all">Todas as janelas (Jan/2027)</option>';

  for (const w of sweep.janelas || []) {
    const isBest = w.menorPrecoTotalBRL === minWindowPrice;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'window-card';
    card.dataset.window = w.janela;
    card.setAttribute('aria-pressed', String(state.selectedWindow === w.janela));
    card.innerHTML = `
      <div class="window-card__top">
        <span class="window-card__date">${shortWindowLabel(w.janela)}</span>
        ${isBest ? '<span class="window-card__badge">Mais barata</span>' : `<span class="window-card__sub">${w.totalOfertas} ofertas</span>`}
      </div>
      <div class="window-card__price">${fmtBRL(w.menorPrecoTotalBRL)}</div>
      <div class="window-card__sub">${w.melhorLocadora ?? '—'} • ${fmtType(w.melhorTipo)}</div>
    `;
    card.addEventListener('click', () => {
      state.selectedWindow = state.selectedWindow === w.janela ? 'all' : w.janela;
      els.filterWindow.value = state.selectedWindow;
      syncWindowCardPressedState();
      renderFilteredTable();
    });
    els.windowsGrid.appendChild(card);

    const opt = document.createElement('option');
    opt.value = w.janela;
    opt.textContent = `${w.janela} (${fmtBRL(w.menorPrecoTotalBRL)})`;
    els.filterWindow.appendChild(opt);
  }

  // Populate Suppliers dropdown
  const suppliers = [...new Set(state.allQuotes.map((q) => q.supplier))].sort((a, b) => collator.compare(a, b));
  els.filterSupplier.innerHTML = '<option value="all">Todas as locadoras</option>';
  for (const sup of suppliers) {
    const opt = document.createElement('option');
    opt.value = sup;
    opt.textContent = sup;
    els.filterSupplier.appendChild(opt);
  }

  renderProvidersAudit(state.providers);
  renderFilteredTable();
}

function syncWindowCardPressedState() {
  for (const card of els.windowsGrid.querySelectorAll('.window-card')) {
    card.setAttribute('aria-pressed', String(card.dataset.window === state.selectedWindow));
  }
}

/* ============================================================================
 * Filtering & Table Rendering
 * ========================================================================== */
function renderFilteredTable() {
  const qLower = state.searchQuery.trim().toLowerCase();
  const filtered = state.allQuotes.filter((q) => {
    if (state.selectedWindow !== 'all' && q.janela !== state.selectedWindow) return false;
    if (state.selectedType !== 'all' && q.vehicleType !== state.selectedType) return false;
    if (state.selectedSupplier !== 'all' && q.supplier !== state.selectedSupplier) return false;
    if (qLower) {
      const hay = `${q.supplier} ${q.source} ${q.models} ${q.categoryName} ${q.locationName} ${q.janela} ${q.groupCode}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  // Update KPIs
  els.kpiCount.textContent = String(filtered.length);
  if (filtered.length > 0) {
    const min = Math.min(...filtered.map((q) => q.totalWithTaxesBRL));
    const avg = filtered.reduce((acc, q) => acc + q.totalWithTaxesBRL, 0) / filtered.length;
    els.kpiMin.textContent = fmtBRL(min);
    els.kpiAvg.textContent = fmtBRL(avg);
  } else {
    els.kpiMin.textContent = '—';
    els.kpiAvg.textContent = '—';
  }

  els.tbody.replaceChildren();
  els.emptyState.hidden = filtered.length > 0;

  const frag = document.createDocumentFragment();
  for (const q of filtered) {
    const tr = document.createElement('tr');

    const th = document.createElement('th');
    th.scope = 'row';
    th.dataset.value = `${q.supplier} ${q.models}`;
    th.innerHTML = `
      <span class="cell-primary">${escapeHtml(q.supplier)}</span>
      <span class="cell-sub">${escapeHtml(q.models)} [${escapeHtml(q.groupCode)}]</span>
      ${q.source !== q.supplier ? `<span class="cell-sub">via ${escapeHtml(q.source)}</span>` : ''}
    `;

    const tdWindow = document.createElement('td');
    tdWindow.dataset.value = q.pickupDateTime || q.janela;
    tdWindow.textContent = shortWindowLabel(q.janela);

    const tdType = document.createElement('td');
    tdType.dataset.value = fmtType(q.vehicleType);
    tdType.innerHTML = `<span class="tag ${q.vehicleType === 'furgao' ? 'tag--furgao' : 'tag--picape'}">${fmtType(q.vehicleType)}</span>`;

    const tdDaily = document.createElement('td');
    tdDaily.dataset.value = String(q.dailyRateBRL);
    tdDaily.innerHTML = `<span class="price-daily">${fmtBRL(q.dailyRateBRL)}/dia</span>`;

    const tdTotal = document.createElement('td');
    tdTotal.dataset.value = String(q.totalWithTaxesBRL);
    tdTotal.innerHTML = `
      <span class="price-total">${fmtBRL(q.totalWithTaxesBRL)}</span>
      <span class="cell-sub">${q.rentalDays} diárias • KM Livre</span>
    `;

    const tdPayLoc = document.createElement('td');
    tdPayLoc.dataset.value = `${fmtPayment(q.paymentOption)} ${q.locationName}`;
    tdPayLoc.innerHTML = `
      <span class="cell-primary">${escapeHtml(fmtPayment(q.paymentOption))}</span>
      <span class="cell-sub">${escapeHtml(q.locationName)}</span>
    `;

    const tdAction = document.createElement('td');
    tdAction.innerHTML = `
      <a class="btn btn--primary btn--sm" href="${escapeAttr(q.bookingUrl)}" target="_blank" rel="noopener noreferrer">
        Reservar ↗
      </a>
    `;

    tr.append(th, tdWindow, tdType, tdDaily, tdTotal, tdPayLoc, tdAction);
    frag.appendChild(tr);
  }
  els.tbody.appendChild(frag);
}

function renderProvidersAudit(providers) {
  els.auditBadge.textContent = `${providers.length} adapters`;
  els.auditGrid.replaceChildren();

  for (const p of providers) {
    const pillClass =
      p.status === 'ok'
        ? 'status-pill--ok'
        : p.status === 'blocked_antibot' || p.status === 'error'
          ? 'status-pill--blocked'
          : 'status-pill--warn';

    const card = document.createElement('article');
    card.className = 'audit-item';
    card.innerHTML = `
      <div class="audit-item__head">
        <strong>${escapeHtml(p.source)}</strong>
        <span class="status-pill ${pillClass}">${escapeHtml(p.status)}</span>
      </div>
      <p class="audit-item__msg">${escapeHtml(p.message)}</p>
    `;
    els.auditGrid.appendChild(card);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:' ? escapeHtml(u.toString()) : '#';
  } catch {
    return '#';
  }
}

/* ============================================================================
 * Event Wiring
 * ========================================================================== */
els.filterWindow.addEventListener('change', () => {
  state.selectedWindow = els.filterWindow.value;
  syncWindowCardPressedState();
  renderFilteredTable();
});

els.btnAllWindows.addEventListener('click', () => {
  state.selectedWindow = 'all';
  els.filterWindow.value = 'all';
  syncWindowCardPressedState();
  renderFilteredTable();
});

els.filterType.addEventListener('change', () => {
  state.selectedType = els.filterType.value;
  renderFilteredTable();
});

els.filterSupplier.addEventListener('change', () => {
  state.selectedSupplier = els.filterSupplier.value;
  renderFilteredTable();
});

els.filterQuery.addEventListener('input', () => {
  state.searchQuery = els.filterQuery.value;
  renderFilteredTable();
});

els.btnResetFilters.addEventListener('click', () => {
  state.selectedWindow = 'all';
  state.selectedType = 'all';
  state.selectedSupplier = 'all';
  state.searchQuery = '';
  els.filterWindow.value = 'all';
  els.filterType.value = 'all';
  els.filterSupplier.value = 'all';
  els.filterQuery.value = '';
  syncWindowCardPressedState();
  renderFilteredTable();
});

// Live custom date query when API is connected
els.liveQueryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.apiBaseUrl) return;
  const retirada = els.liveRetirada.value;
  const devolucao = els.liveDevolucao.value;
  const refresh = els.liveRefresh.checked ? '&refresh=true' : '';

  els.btnLiveSearch.disabled = true;
  els.btnLiveSearch.textContent = 'Consultando…';
  try {
    const res = await fetch(
      `${state.apiBaseUrl}/api/cotacoes?retirada=${encodeURIComponent(retirada)}&devolucao=${encodeURIComponent(devolucao)}${refresh}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const janelaLabel = `${retirada.split('-').reverse().join('/')} a ${devolucao.split('-').reverse().join('/')}`;
    const quotesWithWindow = (data.quotes || []).map((q) => ({ ...q, janela: janelaLabel }));

    state.allQuotes = quotesWithWindow;
    state.selectedWindow = 'all';
    state.providers = (data.providers || []).map((p) => ({
      sourceId: p.sourceId,
      source: p.source,
      sourceType: p.sourceType,
      status: p.status,
      message: p.message,
    }));

    const best = quotesWithWindow[0];
    if (best) {
      els.heroHeading.textContent = `${best.supplier} — ${best.models}`;
      els.heroMeta.textContent = `${janelaLabel} • ${best.locationName} • ${data.cached ? 'Cache SQLite' : 'Consulta ao vivo'}`;
      els.heroPrice.textContent = fmtBRL(best.totalWithTaxesBRL);
      els.heroBookLink.href = best.bookingUrl || '#ranking-section';
    }
    els.kpiUpdated.textContent = fmtTimestamp(data.fetchedAt);
    renderProvidersAudit(state.providers);
    renderFilteredTable();
  } catch (err) {
    alert(`Erro na consulta ao vivo: ${err.message}`);
  } finally {
    els.btnLiveSearch.disabled = false;
    els.btnLiveSearch.textContent = 'Consultar agora';
  }
});

// Live API Dialog controls
els.apiUrlInput.value = state.apiBaseUrl;
els.btnTestApi.addEventListener('click', async () => {
  const url = els.apiUrlInput.value.trim().replace(/\/+$/, '');
  if (!url) {
    els.apiTestFeedback.textContent = 'Informe uma URL válida (ex.: http://localhost:3000).';
    return;
  }
  els.apiTestFeedback.textContent = 'Testando /api/health…';
  try {
    const res = await fetch(`${url}/api/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const health = await res.json();
    localStorage.setItem(STORAGE_API_URL_KEY, url);
    els.apiTestFeedback.textContent = `Conectado! ${health.adaptersRegistered} adapters ativos. Carregando cotações…`;
    await tryLoadFromLiveApi(url, false);
  } catch (err) {
    els.apiTestFeedback.textContent = `Não foi possível conectar (${err.message}). Verifique CORS ou se a API está rodando.`;
  }
});

els.btnDisconnectApi.addEventListener('click', async () => {
  localStorage.removeItem(STORAGE_API_URL_KEY);
  state.apiBaseUrl = '';
  els.apiUrlInput.value = '';
  els.apiTestFeedback.textContent = 'Voltando para o snapshot estático de Janeiro/2027.';
  await loadStaticSnapshot();
});

setupModernFallbacks();
loadInitialData().catch((err) => {
  els.heroHeading.textContent = 'Erro ao carregar dados';
  els.heroMeta.textContent = err.message;
});
