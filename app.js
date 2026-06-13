/* ── State ───────────────────────────────────────────────── */
let claims    = [];
let settings  = { name: 'My Company', regno: '', address: '', phone: '', email: '', retention: 5 };
let currentUser = null;
let editingId = null;
let deletingId = null;
let chart = null;

function loadClaims() { return []; /* loaded async from Supabase after login */ }
function normalizeClaim(c) {
  return {
    id: c.id,
    claimNo:    c.claimNo,
    type:       c.type || 'pc',
    project:    c.project,
    client:     c.client,
    amount:     Number(c.amount) || 0,
    retention:  c.retention != null ? Number(c.retention) : null,
    amountPaid: Number(c.amountPaid) || 0,
    claimDate:  c.claimDate,
    dueDate:    c.dueDate,
    status:     c.status,
    notes:      c.notes || '',
  };
}
function saveClaims() { /* no-op — claims persist directly via sbUpsertClaim */ }
function saveSettings() { if (currentUser) sbSaveSettings(settings, currentUser.id); }

function seedData() { return []; /* deprecated — cloud users start with empty state */ }

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ── DOM References ──────────────────────────────────────── */
const $ = id => document.getElementById(id);

const navItems       = document.querySelectorAll('.nav-item');
const viewDash       = $('view-dashboard');
const viewClaims     = $('view-claims');
const viewProjects   = $('view-projects');
const viewAdmin      = $('view-admin');
const navAdmin       = $('navAdmin');
const pageTitle      = $('pageTitle');

const heroOutstanding = $('heroOutstanding');
const heroCaption     = $('heroCaption');
const heroCollected   = $('heroCollected');
const heroRetention   = $('heroRetention');

const statTotal     = $('statTotal');
const statPaid      = $('statPaid');
const statPending   = $('statPending');
const statOverdue   = $('statOverdue');

const legendPaid    = $('legendPaid');
const legendPending = $('legendPending');
const legendOverdue = $('legendOverdue');
const chartTotal    = $('chartTotalAmount');

const agingRows     = $('agingRows');
const topProjects   = $('topProjectsList');
const recentList    = $('recentList');
const projectsGrid  = $('projectsGrid');

const tableBody     = $('claimsTableBody');
const searchInput   = $('searchInput');
const filterStatus  = $('filterStatus');
const filterProject = $('filterProject');
const projectList   = $('projectList');

const modalOverlay  = $('modalOverlay');
const modalTitle    = $('modalTitle');
const claimForm     = $('claimForm');
const addClaimBtn   = $('addClaimBtn');
const cancelBtn     = $('cancelBtn');
const modalClose    = $('modalClose');
const saveBtn       = $('saveBtn');
const nettValue     = $('nettValue');
const fileInput     = $('f-files');
const attachListEl  = $('attachList');

let pendingFiles      = [];      // staged uploads (new claim, no id yet)
let existingAttachments = [];    // already-uploaded for editing claim

const deleteOverlay    = $('deleteOverlay');
const deleteClose      = $('deleteClose');
const deleteCancelBtn  = $('deleteCancelBtn');
const deleteConfirmBtn = $('deleteConfirmBtn');

const settingsOverlay   = $('settingsOverlay');
const settingsBtn       = $('settingsBtn');
const bottomSettingsBtn = $('bottomSettingsBtn');
const settingsClose     = $('settingsClose');
const settingsCancelBtn = $('settingsCancelBtn');
const settingsSaveBtn   = $('settingsSaveBtn');

const bottomNavItems = document.querySelectorAll('.bottom-nav-item:not(.bottom-nav-settings)');
const fabBtn         = $('fabBtn');
const langToggle     = $('langToggle');
const langFlag       = $('langFlag');
const langLabel      = $('langLabel');

const companyName    = $('companyNameSidebar');
const companyInitial = $('companyInitial');

/* ── i18n bindings ───────────────────────────────────────── */
function applyTranslations() {
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  const isBM = currentLang === 'bm';
  langFlag.textContent  = isBM ? '🇲🇾' : '🇬🇧';
  langLabel.textContent = isBM ? 'EN' : 'BM';
  langToggle.classList.toggle('active-bm', isBM);
  document.documentElement.lang = isBM ? 'ms' : 'en';
  // Refresh dynamic strings
  pageTitle.textContent = t(currentView === 'dashboard' ? 'page_dashboard' : currentView === 'projects' ? 'page_projects' : 'page_claims');
}

langToggle.addEventListener('click', () => {
  setLang(currentLang === 'en' ? 'bm' : 'en');
  applyTranslations();
  renderAll();
});

/* ── Navigation ──────────────────────────────────────────── */
let currentView = 'dashboard';

function showView(name) {
  currentView = name;
  viewDash.classList.toggle('active', name === 'dashboard');
  viewClaims.classList.toggle('active', name === 'claims');
  viewProjects.classList.toggle('active', name === 'projects');
  viewAdmin.classList.toggle('active', name === 'admin');
  const titles = { dashboard: 'page_dashboard', projects: 'page_projects', claims: 'page_claims', admin: 'Admin' };
  pageTitle.textContent = name === 'admin' ? 'Admin Overview' : t(titles[name] || 'page_dashboard');
  navItems.forEach(n => n.classList.toggle('active', n.dataset.view === name));
  bottomNavItems.forEach(n => n.classList.toggle('active', n.dataset.view === name));
  if (name === 'admin') renderAdmin();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

navItems.forEach(item => item.addEventListener('click', e => { e.preventDefault(); showView(item.dataset.view); }));
bottomNavItems.forEach(item => item.addEventListener('click', e => { e.preventDefault(); showView(item.dataset.view); }));
if (fabBtn) fabBtn.addEventListener('click', openAddModal);

document.addEventListener('click', e => {
  const link = e.target.closest('[data-view]');
  if (link && !link.classList.contains('nav-item') && !link.classList.contains('bottom-nav-item')) {
    e.preventDefault();
    showView(link.dataset.view);
  }
});

/* ── Format Helpers ──────────────────────────────────────── */
const fmtMoney = n => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate  = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

function statusBadge(s) { return `<span class="badge badge--${s}">${t('badge_' + s)}</span>`; }

function typePillLabel(type) {
  return { pc: 'PC', final: 'Final', vo: 'VO', retention: 'Ret' }[type] || type;
}
function typeFullLabel(type) {
  return { pc: t('type_pc'), final: t('type_final'), vo: t('type_vo'), retention: t('type_retention') }[type] || type;
}

function initials(str) {
  return (str || '?').split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
}
function iconColor(s)     { return { paid: 'rgba(68,222,140,0.14)', pending: 'rgba(255,201,71,0.14)', overdue: 'rgba(255,107,107,0.14)' }[s] || 'rgba(255,255,255,0.07)'; }
function iconTextColor(s) { return { paid: '#44de8c', pending: '#ffc947', overdue: '#ff6b6b' }[s] || '#a0aad0'; }

function nettOf(c) {
  const r = c.retention != null ? c.retention : 0;
  return Number(c.amount) * (1 - r / 100);
}
function outstandingOf(c) {
  return Math.max(0, nettOf(c) - Number(c.amountPaid));
}
function retentionAmtOf(c) {
  const r = c.retention != null ? c.retention : 0;
  return Number(c.amount) * (r / 100);
}
function daysOverdue(c) {
  if (c.status === 'paid' || !c.dueDate) return 0;
  const due = new Date(c.dueDate + 'T00:00:00');
  const today = new Date(); today.setHours(0,0,0,0);
  return Math.max(0, Math.floor((today - due) / 86400000));
}

/* ── Stats / Hero / Chart ────────────────────────────────── */
function calcStats() {
  const paid    = claims.filter(c => c.status === 'paid');
  const pending = claims.filter(c => c.status === 'pending');
  const overdue = claims.filter(c => c.status === 'overdue');
  const unpaid  = claims.filter(c => c.status !== 'paid');
  const sumA = arr => arr.reduce((a, c) => a + Number(c.amount), 0);
  return {
    total: claims.length, paid: paid.length, pending: pending.length, overdue: overdue.length,
    paidAmt: sumA(paid), pendingAmt: sumA(pending), overdueAmt: sumA(overdue), totalAmt: sumA(claims),
    outstandingAmt: unpaid.reduce((a, c) => a + outstandingOf(c), 0),
    unpaidCount:    unpaid.length,
    collectedAmt:   claims.reduce((a, c) => a + Number(c.amountPaid), 0),
    retentionAmt:   unpaid.reduce((a, c) => a + retentionAmtOf(c), 0),
  };
}

function renderHero() {
  const s = calcStats();
  heroOutstanding.textContent = fmtMoney(s.outstandingAmt);
  heroCaption.textContent     = t('hero_caption', { n: s.unpaidCount });
  heroCollected.textContent   = fmtMoney(s.collectedAmt);
  heroRetention.textContent   = fmtMoney(s.retentionAmt);
}

function renderStats() {
  const s = calcStats();
  statTotal.textContent     = s.total;
  statPaid.textContent      = s.paid;
  statPending.textContent   = s.pending;
  statOverdue.textContent   = s.overdue;
  chartTotal.textContent    = fmtMoney(s.totalAmt);
  legendPaid.textContent    = fmtMoney(s.paidAmt);
  legendPending.textContent = fmtMoney(s.pendingAmt);
  legendOverdue.textContent = fmtMoney(s.overdueAmt);
}

function renderChart() {
  const s = calcStats();
  const ctx = $('claimChart').getContext('2d');
  const data = [s.paidAmt, s.pendingAmt, s.overdueAmt];
  const hasData = data.some(v => v > 0);
  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: [t('legend_paid'), t('legend_pending'), t('legend_overdue')],
      datasets: [{
        data: hasData ? data : [1],
        backgroundColor: hasData ? ['#44de8c', '#ffc947', '#ff6b6b'] : ['rgba(255,255,255,0.08)'],
        borderWidth: hasData ? 3 : 0,
        borderColor: hasData ? ['#07071a', '#07071a', '#07071a'] : 'transparent',
        hoverOffset: 8, hoverBorderWidth: 3,
        hoverBorderColor: hasData ? ['#44de8c', '#ffc947', '#ff6b6b'] : 'transparent',
      }],
    },
    options: {
      cutout: '72%',
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: hasData,
          backgroundColor: 'rgba(10,10,30,0.90)',
          borderColor: 'rgba(255,255,255,0.12)', borderWidth: 1, padding: 10,
          titleColor: '#f0f2ff', bodyColor: 'rgba(200,205,230,0.70)',
          callbacks: { label: ctx => `  ${ctx.label}: ${fmtMoney(ctx.raw)}` },
        },
      },
      animation: { duration: 700, easing: 'easeInOutQuart' },
    },
  });
}

/* ── Aging ───────────────────────────────────────────────── */
function calcAging() {
  const buckets = { current: 0, '30': 0, '60': 0, '90': 0 };
  claims.filter(c => c.status !== 'paid').forEach(c => {
    const d = daysOverdue(c);
    const out = outstandingOf(c);
    if (d <= 30) buckets.current += out;
    else if (d <= 60) buckets['30'] += out;
    else if (d <= 90) buckets['60'] += out;
    else buckets['90'] += out;
  });
  return buckets;
}

function renderAging() {
  const b = calcAging();
  const max = Math.max(b.current, b['30'], b['60'], b['90'], 1);
  const rows = [
    { key: 'current', label: t('aging_current'), v: b.current },
    { key: '30',      label: t('aging_30'),      v: b['30'] },
    { key: '60',      label: t('aging_60'),      v: b['60'] },
    { key: '90',      label: t('aging_90'),      v: b['90'] },
  ];
  agingRows.innerHTML = rows.map(r => `
    <div class="aging-row" data-bucket="${r.key}">
      <span class="aging-label">${r.label}</span>
      <div class="aging-bar-track"><div class="aging-bar-fill" style="width:${(r.v / max) * 100}%"></div></div>
      <span class="aging-amount">${fmtMoney(r.v)}</span>
    </div>
  `).join('');
}

/* ── Projects (auto-grouped) ─────────────────────────────── */
function calcProjects() {
  const map = new Map();
  claims.forEach(c => {
    if (!map.has(c.project)) {
      map.set(c.project, { name: c.project, client: c.client, count: 0, total: 0, received: 0, outstanding: 0 });
    }
    const p = map.get(c.project);
    p.count++;
    p.total       += Number(c.amount);
    p.received    += Number(c.amountPaid);
    p.outstanding += outstandingOf(c);
  });
  return [...map.values()];
}

function renderTopProjects() {
  const top = calcProjects().filter(p => p.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding).slice(0, 5);
  if (!top.length) {
    topProjects.innerHTML = `<div class="empty-state"><p>—</p></div>`;
    return;
  }
  topProjects.innerHTML = top.map((p, i) => `
    <div class="top-project-item" data-project="${esc(p.name)}">
      <div class="tp-rank">${i + 1}</div>
      <div class="tp-info">
        <div class="tp-name">${esc(p.name)}</div>
        <div class="tp-meta">${p.count} ${t('proj_claims')} · ${esc(p.client)}</div>
      </div>
      <div class="tp-amount">${fmtMoney(p.outstanding)}</div>
    </div>
  `).join('');
}

topProjects.addEventListener('click', e => {
  const item = e.target.closest('[data-project]');
  if (!item) return;
  filterProject.value = item.dataset.project;
  showView('claims');
  renderTable();
});

function renderProjectsGrid() {
  const projs = calcProjects().sort((a, b) => b.outstanding - a.outstanding);
  if (!projs.length) {
    projectsGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>${t('projects_empty')}</p></div>`;
    return;
  }
  projectsGrid.innerHTML = projs.map(p => {
    const pct = p.total > 0 ? Math.min(100, Math.round((p.received / p.total) * 100)) : 0;
    return `
      <div class="project-card" data-project="${esc(p.name)}">
        <div class="project-card-head">
          <div>
            <div class="project-card-title">${esc(p.name)}</div>
            <div class="project-card-client">${esc(p.client)}</div>
          </div>
          <span class="project-claim-count">${p.count} ${t('proj_claims')}</span>
        </div>
        <div class="project-stats">
          <div class="project-stat">
            <span class="project-stat-label">${t('proj_total')}</span>
            <span class="project-stat-value">${fmtMoney(p.total)}</span>
          </div>
          <div class="project-stat">
            <span class="project-stat-label">${t('proj_received')}</span>
            <span class="project-stat-value project-stat-value--green">${fmtMoney(p.received)}</span>
          </div>
          <div class="project-stat" style="grid-column:1/-1;">
            <span class="project-stat-label">${t('proj_outstanding')}</span>
            <span class="project-stat-value project-stat-value--red">${fmtMoney(p.outstanding)}</span>
          </div>
        </div>
        <div class="project-progress">
          <div class="project-progress-head">
            <span>${t('proj_progress')}</span>
            <span>${pct}%</span>
          </div>
          <div class="project-progress-track">
            <div class="project-progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

projectsGrid.addEventListener('click', e => {
  const card = e.target.closest('[data-project]');
  if (!card) return;
  filterProject.value = card.dataset.project;
  showView('claims');
  renderTable();
});

function updateProjectFilter() {
  const projs = calcProjects().map(p => p.name);
  const current = filterProject.value;
  const allLabel = t('filter_all_proj');
  filterProject.innerHTML = `<option value="">${allLabel}</option>` + projs.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
  filterProject.value = current && projs.includes(current) ? current : '';
  projectList.innerHTML = projs.map(p => `<option value="${esc(p)}">`).join('');
}

/* ── Recent Claims ───────────────────────────────────────── */
function renderRecent() {
  const recent = [...claims].sort((a, b) => new Date(b.claimDate) - new Date(a.claimDate)).slice(0, 5);
  if (!recent.length) {
    recentList.innerHTML = `<div class="empty-state"><p>${t('recent_empty')}</p></div>`;
    return;
  }
  recentList.innerHTML = recent.map(c => `
    <div class="recent-item" data-id="${c.id}">
      <div class="recent-item-icon" style="background:${iconColor(c.status)};color:${iconTextColor(c.status)}">${initials(c.project)}</div>
      <div class="recent-info">
        <div class="recent-project">${esc(c.project)}</div>
        <div class="recent-client">${esc(c.client)} · ${esc(c.claimNo)}</div>
      </div>
      <div class="recent-right">
        <div class="recent-amount">${fmtMoney(c.amount)}</div>
        <div class="recent-date">${fmtDate(c.claimDate)}</div>
      </div>
    </div>
  `).join('');
}

/* ── Claims Table ────────────────────────────────────────── */
function filteredClaims() {
  const q  = searchInput.value.toLowerCase();
  const s  = filterStatus.value;
  const p  = filterProject.value;
  return claims.filter(c => {
    const matchSearch = !q || c.claimNo.toLowerCase().includes(q) || c.project.toLowerCase().includes(q) || c.client.toLowerCase().includes(q);
    const matchStatus = !s || c.status === s;
    const matchProj   = !p || c.project === p;
    return matchSearch && matchStatus && matchProj;
  }).sort((a, b) => new Date(b.claimDate) - new Date(a.claimDate));
}

function renderTable() {
  const rows = filteredClaims();
  if (!rows.length) {
    tableBody.innerHTML = `
      <tr class="empty-row"><td colspan="8">
        <div class="empty-state">
          <svg viewBox="0 0 48 48" fill="none"><rect x="8" y="6" width="32" height="36" rx="4" stroke="#CBD5E1" stroke-width="2"/><path d="M16 16h16M16 22h16M16 28h10" stroke="#CBD5E1" stroke-width="2" stroke-linecap="round"/></svg>
          <p>${t('table_empty')}</p>
        </div>
      </td></tr>`;
    return;
  }
  tableBody.innerHTML = rows.map(c => `
    <tr>
      <td class="td-claim-no">${esc(c.claimNo)}</td>
      <td>${esc(c.project)}<div style="font-size:11px;color:var(--text-3);margin-top:2px;">${esc(c.client)}</div></td>
      <td><span class="type-pill">${typePillLabel(c.type)}</span></td>
      <td class="td-amount">${fmtMoney(c.amount)}</td>
      <td class="td-amount">${fmtMoney(nettOf(c))}</td>
      <td>${fmtDate(c.dueDate)}</td>
      <td>${statusBadge(c.status)}</td>
      <td>
        <div class="actions">
          <button class="icon-btn icon-btn--pay" title="Record payment" data-action="pay" data-id="${c.id}" ${c.status === 'paid' ? 'disabled' : ''}>
            <svg viewBox="0 0 20 20" fill="currentColor"><path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z"/><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 7.234 6 8.027 6 9c0 .973.602 1.766 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V17a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 15.766 14 14.973 14 14s-.602-1.766-1.324-2.246A4.535 4.535 0 0011 11.092V9.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V6z" clip-rule="evenodd"/></svg>
          </button>
          <button class="icon-btn" title="Print" data-action="print" data-id="${c.id}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M5 4v3H4a2 2 0 00-2 2v3a2 2 0 002 2h1v2a2 2 0 002 2h6a2 2 0 002-2v-2h1a2 2 0 002-2V9a2 2 0 00-2-2h-1V4a2 2 0 00-2-2H7a2 2 0 00-2 2zm8 0H7v3h6V4zm0 8H7v4h6v-4z" clip-rule="evenodd"/></svg>
          </button>
          <button class="icon-btn" title="Edit" data-action="edit" data-id="${c.id}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/></svg>
          </button>
          <button class="icon-btn icon-btn--danger" title="Delete" data-action="delete" data-id="${c.id}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

tableBody.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  if (action === 'edit')   openEditModal(id);
  if (action === 'delete') openDeleteModal(id);
  if (action === 'print')  printClaim(id);
  if (action === 'pay')    openPayModal(id);
});

searchInput.addEventListener('input', renderTable);
filterStatus.addEventListener('change', renderTable);
filterProject.addEventListener('change', renderTable);

/* ── Escape HTML ─────────────────────────────────────────── */
function esc(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/* ── Add/Edit Modal ──────────────────────────────────────── */
function openAddModal() {
  editingId = null;
  modalTitle.textContent = t('modal_new');
  claimForm.reset();
  $('f-claimDate').value = new Date().toISOString().slice(0, 10);
  $('f-retention').value = settings.retention;
  $('f-id').value = '';
  autoClaimNo();
  updateNettPreview();
  pendingFiles = [];
  existingAttachments = [];
  renderAttachments();
  modalOverlay.classList.add('open');
  $('f-claimNo').focus();
}

function autoClaimNo() {
  const nums = claims.map(c => { const m = c.claimNo.match(/(\d+)$/); return m ? parseInt(m[1]) : 0; });
  const next = (Math.max(0, ...nums) + 1).toString().padStart(3, '0');
  $('f-claimNo').value = `CLM-${next}`;
}

async function openEditModal(id) {
  const c = claims.find(x => x.id === id);
  if (!c) return;
  editingId = id;
  modalTitle.textContent = t('modal_edit');
  $('f-id').value         = c.id;
  $('f-claimNo').value    = c.claimNo;
  $('f-type').value       = c.type || 'pc';
  $('f-status').value     = c.status;
  $('f-project').value    = c.project;
  $('f-client').value     = c.client;
  $('f-amount').value     = c.amount;
  $('f-retention').value  = c.retention != null ? c.retention : settings.retention;
  $('f-amountPaid').value = c.amountPaid || '';
  $('f-claimDate').value  = c.claimDate || '';
  $('f-dueDate').value    = c.dueDate || '';
  $('f-notes').value      = c.notes || '';
  updateNettPreview();
  pendingFiles = [];
  existingAttachments = isDemo ? [] : await sbListAttachments(c.id);
  renderAttachments();
  modalOverlay.classList.add('open');
}

function closeModal() { modalOverlay.classList.remove('open'); editingId = null; }

function updateNettPreview() {
  const amt = parseFloat($('f-amount').value) || 0;
  const ret = parseFloat($('f-retention').value) || 0;
  nettValue.textContent = fmtMoney(amt * (1 - ret / 100));
}
$('f-amount').addEventListener('input', updateNettPreview);
$('f-retention').addEventListener('input', updateNettPreview);

/* ── Attachments ─────────────────────────────────────────── */
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

function fileIconKind(mime, name) {
  const m = (mime || '').toLowerCase();
  const n = (name || '').toLowerCase();
  if (m.includes('pdf') || n.endsWith('.pdf')) return 'pdf';
  if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(n)) return 'img';
  if (/\.xlsx?|\.csv/.test(n) || m.includes('sheet')) return 'xls';
  return 'doc';
}
function fileIconSvg() {
  return `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clip-rule="evenodd"/></svg>`;
}
function fmtBytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024*1024) return (n/1024).toFixed(0) + ' KB';
  return (n/1024/1024).toFixed(1) + ' MB';
}

function renderAttachments() {
  const rows = [];
  existingAttachments.forEach(a => {
    rows.push(`
      <div class="attach-item" data-existing-id="${a.id}">
        <div class="attach-icon attach-icon--${fileIconKind(a.mime_type, a.file_name)}">${fileIconSvg()}</div>
        <div class="attach-info">
          <span class="attach-name" data-path="${esc(a.file_path)}">${esc(a.file_name)}</span>
          <span class="attach-size">${fmtBytes(a.file_size)}</span>
        </div>
        <button type="button" class="attach-remove" data-remove-id="${a.id}" title="Remove">
          <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
        </button>
      </div>
    `);
  });
  pendingFiles.forEach((f, i) => {
    rows.push(`
      <div class="attach-item" data-pending-idx="${i}">
        <div class="attach-icon attach-icon--${fileIconKind(f.type, f.name)}">${fileIconSvg()}</div>
        <div class="attach-info">
          <span class="attach-name">${esc(f.name)}</span>
          <span class="attach-size">${fmtBytes(f.size)} · pending</span>
        </div>
        <button type="button" class="attach-remove" data-pending-remove="${i}" title="Remove">
          <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
        </button>
      </div>
    `);
  });
  attachListEl.innerHTML = rows.join('');
}

fileInput.addEventListener('change', e => {
  if (isDemo) {
    e.target.value = '';
    blockIfDemo('upload attachments');
    return;
  }
  const files = Array.from(e.target.files || []);
  files.forEach(f => {
    if (f.size > MAX_FILE_BYTES) { alert(`${f.name} is larger than 25 MB`); return; }
    pendingFiles.push(f);
  });
  e.target.value = '';
  renderAttachments();
});

attachListEl.addEventListener('click', async e => {
  const removeExisting = e.target.closest('[data-remove-id]');
  const removePending  = e.target.closest('[data-pending-remove]');
  const openLink       = e.target.closest('[data-path]');
  if (removeExisting) {
    const id = removeExisting.dataset.removeId;
    const att = existingAttachments.find(a => a.id === id);
    if (!att) return;
    if (!confirm(`Delete ${att.file_name}?`)) return;
    await sbDeleteAttachment(att);
    existingAttachments = existingAttachments.filter(a => a.id !== id);
    renderAttachments();
  } else if (removePending) {
    const idx = +removePending.dataset.pendingRemove;
    pendingFiles.splice(idx, 1);
    renderAttachments();
  } else if (openLink) {
    const url = await sbGetSignedUrl(openLink.dataset.path);
    if (url) window.open(url, '_blank', 'noopener');
  }
});

addClaimBtn.addEventListener('click', openAddModal);
cancelBtn.addEventListener('click', closeModal);
modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });

saveBtn.addEventListener('click', async () => {
  if (!claimForm.reportValidity()) return;
  if (blockIfDemo('save your claims to cloud')) { closeModal(); return; }
  const data = {
    id:         editingId || null,
    claimNo:    $('f-claimNo').value.trim(),
    type:       $('f-type').value,
    status:     $('f-status').value,
    project:    $('f-project').value.trim(),
    client:     $('f-client').value.trim(),
    amount:     parseFloat($('f-amount').value) || 0,
    retention:  $('f-retention').value === '' ? settings.retention : parseFloat($('f-retention').value),
    amountPaid: parseFloat($('f-amountPaid').value) || 0,
    claimDate:  $('f-claimDate').value,
    dueDate:    $('f-dueDate').value,
    notes:      $('f-notes').value.trim(),
  };
  saveBtn.disabled = true;
  const origLabel = saveBtn.textContent;
  try {
    const saved = await sbUpsertClaim(data, currentUser.id);
    if (editingId) { const i = claims.findIndex(c => c.id === editingId); if (i !== -1) claims[i] = saved; }
    else claims.unshift(saved);

    // Upload pending attachments
    if (pendingFiles.length) {
      saveBtn.textContent = `Uploading 0/${pendingFiles.length}…`;
      for (let i = 0; i < pendingFiles.length; i++) {
        saveBtn.textContent = `Uploading ${i + 1}/${pendingFiles.length}…`;
        try { await sbUploadAttachment(pendingFiles[i], saved.id, currentUser.id); }
        catch (err) { console.error('Upload failed for', pendingFiles[i].name, err); alert(`Upload failed: ${pendingFiles[i].name}\n${err.message}`); }
      }
      pendingFiles = [];
    }

    renderAll();
    closeModal();
  } catch (e) {
    alert('Save failed: ' + e.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = origLabel;
  }
});

/* ── Delete Modal ────────────────────────────────────────── */
function openDeleteModal(id) { deletingId = id; deleteOverlay.classList.add('open'); }
function closeDeleteModal()   { deleteOverlay.classList.remove('open'); deletingId = null; }
deleteClose.addEventListener('click', closeDeleteModal);
deleteCancelBtn.addEventListener('click', closeDeleteModal);
deleteOverlay.addEventListener('click', e => { if (e.target === deleteOverlay) closeDeleteModal(); });
deleteConfirmBtn.addEventListener('click', async () => {
  if (!deletingId) return;
  if (blockIfDemo('delete claims')) { closeDeleteModal(); return; }
  const id = deletingId;
  claims = claims.filter(c => c.id !== id);
  renderAll();
  closeDeleteModal();
  await sbDeleteClaim(id);
});

/* ── Settings Modal ──────────────────────────────────────── */
function openSettings() {
  $('s-name').value      = settings.name || '';
  $('s-regno').value     = settings.regno || '';
  $('s-address').value   = settings.address || '';
  $('s-phone').value     = settings.phone || '';
  $('s-email').value     = settings.email || '';
  $('s-retention').value = settings.retention != null ? settings.retention : 5;
  settingsOverlay.classList.add('open');
}
function closeSettings() { settingsOverlay.classList.remove('open'); }

settingsBtn.addEventListener('click', openSettings);
if (bottomSettingsBtn) bottomSettingsBtn.addEventListener('click', openSettings);
settingsClose.addEventListener('click', closeSettings);
settingsCancelBtn.addEventListener('click', closeSettings);
settingsOverlay.addEventListener('click', e => { if (e.target === settingsOverlay) closeSettings(); });

settingsSaveBtn.addEventListener('click', () => {
  if (blockIfDemo('save your company settings')) { closeSettings(); return; }
  settings.name      = $('s-name').value.trim() || t('company_default');
  settings.regno     = $('s-regno').value.trim();
  settings.address   = $('s-address').value.trim();
  settings.phone     = $('s-phone').value.trim();
  settings.email     = $('s-email').value.trim();
  settings.retention = parseFloat($('s-retention').value) || 0;
  saveSettings();
  applyCompanyToSidebar();
  closeSettings();
});

function applyCompanyToSidebar() {
  companyName.textContent    = settings.name;
  companyInitial.textContent = (settings.name || 'M').trim().charAt(0).toUpperCase();
}

/* ── Record Payment ──────────────────────────────────────── */
const payOverlay     = $('payOverlay');
const payClose       = $('payClose');
const payCancelBtn   = $('payCancelBtn');
const payConfirmBtn  = $('payConfirmBtn');
const payAmount      = $('payAmount');
const payDate        = $('payDate');
const payQuickFull   = $('payQuickFull');
const payQuickHalf   = $('payQuickHalf');
const payResult      = $('payResult');
let payingClaim = null;

function openPayModal(id) {
  const c = claims.find(x => x.id === id);
  if (!c) return;
  payingClaim = c;
  const nett = nettOf(c);
  const outstanding = outstandingOf(c);
  $('payClaimNo').textContent     = c.claimNo;
  $('payProject').textContent     = c.project;
  $('payNett').textContent        = fmtMoney(nett);
  $('payAlready').textContent     = fmtMoney(c.amountPaid);
  $('payOutstanding').textContent = fmtMoney(outstanding);
  payAmount.value = outstanding.toFixed(2);
  payDate.value   = new Date().toISOString().slice(0, 10);
  updatePayResult();
  payOverlay.classList.add('open');
  setTimeout(() => payAmount.select(), 100);
}
function closePayModal() { payOverlay.classList.remove('open'); payingClaim = null; }

function updatePayResult() {
  if (!payingClaim) return;
  const c = payingClaim;
  const amt = parseFloat(payAmount.value) || 0;
  const newPaid = Number(c.amountPaid) + amt;
  const nett = nettOf(c);
  const remaining = Math.max(0, nett - newPaid);
  if (amt <= 0) {
    payResult.textContent = '';
    payResult.classList.remove('warn');
  } else if (remaining <= 0.01) {
    payResult.textContent = `✓ This will mark claim as fully PAID`;
    payResult.classList.remove('warn');
  } else {
    payResult.textContent = `After this payment, ${fmtMoney(remaining)} will still be outstanding`;
    payResult.classList.add('warn');
  }
}
payAmount.addEventListener('input', updatePayResult);
payQuickFull.addEventListener('click', () => { payAmount.value = outstandingOf(payingClaim).toFixed(2); updatePayResult(); });
payQuickHalf.addEventListener('click', () => { payAmount.value = (outstandingOf(payingClaim) / 2).toFixed(2); updatePayResult(); });

payClose.addEventListener('click', closePayModal);
payCancelBtn.addEventListener('click', closePayModal);
payOverlay.addEventListener('click', e => { if (e.target === payOverlay) closePayModal(); });

payConfirmBtn.addEventListener('click', async () => {
  if (!payingClaim) return;
  if (blockIfDemo('record payments')) { closePayModal(); return; }
  const amt = parseFloat(payAmount.value) || 0;
  if (amt <= 0) { alert('Enter a payment amount greater than 0'); return; }

  const c = payingClaim;
  const newPaid = Number(c.amountPaid) + amt;
  const nett = nettOf(c);
  const newStatus = newPaid >= nett - 0.01 ? 'paid' : c.status === 'overdue' ? 'overdue' : 'pending';

  const updated = { ...c, amountPaid: newPaid, status: newStatus };
  // Append a payment note line for audit
  const noteLine = `[${payDate.value}] Payment received: ${fmtMoney(amt)}`;
  updated.notes = (c.notes ? c.notes + '\n' : '') + noteLine;

  payConfirmBtn.disabled = true;
  const orig = payConfirmBtn.textContent;
  payConfirmBtn.textContent = 'Recording…';
  try {
    const saved = await sbUpsertClaim(updated, currentUser.id);
    const i = claims.findIndex(x => x.id === c.id);
    if (i !== -1) claims[i] = saved;
    renderAll();
    closePayModal();
  } catch (e) {
    alert('Failed to record payment: ' + e.message);
  } finally {
    payConfirmBtn.disabled = false;
    payConfirmBtn.textContent = orig;
  }
});

/* ── Print / PDF ─────────────────────────────────────────── */
function printClaim(id) {
  const c = claims.find(x => x.id === id);
  if (!c) return;
  const ret = c.retention != null ? c.retention : 0;
  const retAmt = retentionAmtOf(c);
  const nett = nettOf(c);
  const balance = Math.max(0, nett - Number(c.amountPaid));
  const printArea = $('printArea');

  printArea.innerHTML = `
    <div class="print-head">
      <div>
        <div class="print-company-name">${esc(settings.name || 'My Company')}</div>
        <div class="print-company-meta">${esc(settings.regno ? '(Reg. ' + settings.regno + ')' : '')}
${esc(settings.address || '')}
${esc([settings.phone, settings.email].filter(Boolean).join(' · '))}</div>
      </div>
      <div>
        <div class="print-title">${t('print_title')}</div>
        <div class="print-claim-no">${t('print_claimno')}: ${esc(c.claimNo)}</div>
      </div>
    </div>

    <div class="print-section">
      <div class="print-section-label">${t('print_to')}</div>
      <div class="print-section-value">${esc(c.client)}</div>
    </div>

    <div class="print-section">
      <div class="print-section-label">${t('print_re')}</div>
      <div class="print-section-value">${esc(c.project)}</div>
    </div>

    <table class="print-table">
      <thead>
        <tr><th>${t('print_type')}</th><th>${t('print_claimdate')}</th><th>${t('print_duedate')}</th><th>${t('print_status')}</th></tr>
      </thead>
      <tbody>
        <tr><td>${typeFullLabel(c.type)}</td><td>${fmtDate(c.claimDate)}</td><td>${fmtDate(c.dueDate)}</td><td>${t('badge_' + c.status)}</td></tr>
      </tbody>
    </table>

    <table class="print-table">
      <tbody>
        <tr><td>${t('print_gross')}</td><td class="num">${fmtMoney(c.amount)}</td></tr>
        <tr><td>${t('print_retention')} (${ret}%)</td><td class="num">- ${fmtMoney(retAmt)}</td></tr>
        <tr class="print-total"><td>${t('print_nett')}</td><td class="num">${fmtMoney(nett)}</td></tr>
        <tr><td>${t('print_paid')}</td><td class="num">- ${fmtMoney(c.amountPaid)}</td></tr>
        <tr class="print-balance"><td>${t('print_balance')}</td><td class="num">${fmtMoney(balance)}</td></tr>
      </tbody>
    </table>

    ${c.notes ? `<div class="print-section"><div class="print-section-label">Notes</div><div class="print-section-value" style="font-weight:400;">${esc(c.notes)}</div></div>` : ''}

    <div class="print-sign-row">
      <div class="print-sign">${t('print_signature')}</div>
      <div class="print-sign">${t('print_date')}</div>
    </div>

    <div class="print-footer">${t('print_footer')}</div>
  `;
  window.print();
}

/* ── Render All ──────────────────────────────────────────── */
function renderAll() {
  renderHero();
  renderStats();
  renderChart();
  renderAging();
  renderTopProjects();
  renderRecent();
  updateProjectFilter();
  renderTable();
  renderProjectsGrid();
}

/* ── Auth UI ─────────────────────────────────────────────── */
const authOverlay    = $('authOverlay');
const authForm       = $('authForm');
const authEmail      = $('authEmail');
const authPassword   = $('authPassword');
const authError      = $('authError');
const authSubmit     = $('authSubmit');
const authTitle      = $('authTitle');
const authSub        = $('authSub');
const authSwitchText = $('authSwitchText');
const authSwitchLink = $('authSwitchLink');
const signOutBtn     = $('signOutBtn');
const companyEmail   = $('companyEmail');
const passwordToggle = $('passwordToggle');

passwordToggle.addEventListener('click', () => {
  const isPassword = authPassword.type === 'password';
  authPassword.type = isPassword ? 'text' : 'password';
  passwordToggle.querySelector('.eye-open').style.display   = isPassword ? 'none' : '';
  passwordToggle.querySelector('.eye-closed').style.display = isPassword ? '' : 'none';
  passwordToggle.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
});

let authMode = 'signin'; // or 'signup'

function setAuthMode(mode) {
  authMode = mode;
  if (mode === 'signin') {
    authTitle.textContent = 'Welcome back';
    authSub.textContent   = 'Sign in to continue tracking your claims';
    authSubmit.textContent = 'Sign In';
    authSwitchText.textContent = "Don't have an account?";
    authSwitchLink.textContent = 'Sign up';
    authPassword.setAttribute('autocomplete', 'current-password');
  } else {
    authTitle.textContent = 'Create your account';
    authSub.textContent   = 'Start tracking claims in seconds';
    authSubmit.textContent = 'Sign Up';
    authSwitchText.textContent = 'Already have an account?';
    authSwitchLink.textContent = 'Sign in';
    authPassword.setAttribute('autocomplete', 'new-password');
  }
  authError.textContent = '';
}

authSwitchLink.addEventListener('click', e => {
  e.preventDefault();
  setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
});

authForm.addEventListener('submit', async e => {
  e.preventDefault();
  authError.textContent = '';
  authSubmit.disabled = true;
  const original = authSubmit.textContent;
  authSubmit.textContent = authMode === 'signin' ? 'Signing in…' : 'Creating account…';
  try {
    const email = authEmail.value.trim();
    const pw = authPassword.value;
    const { data, error } = authMode === 'signin'
      ? await sbSignIn(email, pw)
      : await sbSignUp(email, pw);
    if (error) throw error;
    // Signup may need email confirmation depending on project settings.
    if (authMode === 'signup' && !data.session) {
      authError.style.color = '#44de8c';
      authError.textContent = 'Account created. Check your email to confirm, then sign in.';
      setAuthMode('signin');
      authSubmit.disabled = false;
      authSubmit.textContent = original;
      return;
    }
    await onSignedIn(data.user || data.session.user);
  } catch (err) {
    authError.style.color = '';
    authError.textContent = err.message || 'Authentication failed';
    authSubmit.disabled = false;
    authSubmit.textContent = original;
  }
});

signOutBtn.addEventListener('click', async () => {
  if (isDemo) { location.href = location.pathname; return; }
  await sbSignOut();
  location.reload();
});

async function onSignedIn(user) {
  currentUser = user;
  authOverlay.classList.remove('open');
  companyEmail.textContent = user.email;
  // Check admin status
  const isAdmin = await sbIsAdmin(user.id);
  currentUser.isAdmin = isAdmin;
  if (isAdmin) navAdmin.style.display = 'flex';
  // Load cloud settings + claims
  const cloudSettings = await sbFetchSettings(user.id);
  if (cloudSettings) {
    settings = Object.assign(settings, cloudSettings);
    if (cloudSettings.lang && cloudSettings.lang !== currentLang) {
      setLang(cloudSettings.lang);
      applyTranslations();
    }
  }
  claims = await sbFetchClaims();
  applyCompanyToSidebar();
  renderAll();
}

/* ── Admin view ──────────────────────────────────────────── */
async function renderAdmin() {
  if (!currentUser || !currentUser.isAdmin) return;

  const [profiles, allClaims] = await Promise.all([
    sbFetchAllProfiles(),
    sbFetchAllClaims(),
  ]);

  // Aggregate per user
  const byUser = new Map();
  profiles.forEach(p => byUser.set(p.user_id, { ...p, count: 0, total: 0, outstanding: 0 }));
  allClaims.forEach(c => {
    const u = byUser.get(c.user_id);
    if (!u) return;
    u.count++;
    u.total += Number(c.amount);
    if (c.status !== 'paid') {
      const retention = c.retention != null ? Number(c.retention) : 0;
      const nett = Number(c.amount) * (1 - retention / 100);
      u.outstanding += Math.max(0, nett - Number(c.amount_paid));
    }
  });

  const totals = {
    users: profiles.length,
    claims: allClaims.length,
    total: allClaims.reduce((a, c) => a + Number(c.amount), 0),
    outstanding: [...byUser.values()].reduce((a, u) => a + u.outstanding, 0),
  };

  $('adminUsers').textContent       = totals.users;
  $('adminClaims').textContent      = totals.claims;
  $('adminTotal').textContent       = fmtMoney(totals.total);
  $('adminOutstanding').textContent = fmtMoney(totals.outstanding);

  // Users table
  const usersBody = $('adminUsersBody');
  if (!profiles.length) {
    usersBody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><p>No users yet.</p></div></td></tr>`;
  } else {
    usersBody.innerHTML = [...byUser.values()].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(u => `
      <tr>
        <td><strong>${esc(u.email)}</strong></td>
        <td>${fmtDate(u.created_at ? u.created_at.slice(0, 10) : '')}</td>
        <td>${u.count}</td>
        <td class="td-amount">${fmtMoney(u.total)}</td>
        <td class="td-amount" style="color:${u.outstanding > 0 ? 'var(--red)' : 'var(--text-3)'};">${fmtMoney(u.outstanding)}</td>
        <td><span class="role-badge role-badge--${u.is_admin ? 'admin' : 'user'}">${u.is_admin ? 'Admin' : 'User'}</span></td>
      </tr>
    `).join('');
  }

  // All claims table
  const claimsBody = $('adminClaimsBody');
  if (!allClaims.length) {
    claimsBody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><p>No claims yet.</p></div></td></tr>`;
  } else {
    claimsBody.innerHTML = allClaims.slice(0, 100).map(c => {
      const owner = byUser.get(c.user_id);
      return `
        <tr>
          <td>${esc(owner ? owner.email : '—')}</td>
          <td class="td-claim-no">${esc(c.claim_no)}</td>
          <td>${esc(c.project)}</td>
          <td>${esc(c.client)}</td>
          <td class="td-amount">${fmtMoney(c.amount)}</td>
          <td>${statusBadge(c.status)}</td>
          <td>${fmtDate(c.claim_date)}</td>
        </tr>
      `;
    }).join('');
  }
}

/* ── Demo mode ───────────────────────────────────────────── */
let isDemo = false;
const authDemoBtn   = $('authDemoBtn');
const demoBanner    = $('demoBanner');
const demoSignupBtn = $('demoSignupBtn');

function demoSeedClaims() {
  const today = new Date();
  const fmt = d => d.toISOString().slice(0, 10);
  const ago = n => { const d = new Date(today); d.setDate(d.getDate() - n); return fmt(d); };
  const fwd = n => { const d = new Date(today); d.setDate(d.getDate() + n); return fmt(d); };
  return [
    { id: 'd1', claimNo: 'CLM-001', type: 'pc',  project: 'KLCC Tower Renovation', client: 'ABC Construction Sdn Bhd', amount: 85000,  retention: 5, amountPaid: 85000, claimDate: ago(45), dueDate: ago(15), status: 'paid',    notes: 'Progress claim for substructure works.' },
    { id: 'd2', claimNo: 'CLM-002', type: 'pc',  project: 'Subang Highway Bypass', client: 'Mega Infra Berhad',        amount: 120000, retention: 5, amountPaid: 0,     claimDate: ago(20), dueDate: fwd(10), status: 'pending', notes: '' },
    { id: 'd3', claimNo: 'CLM-003', type: 'pc',  project: 'Putrajaya Office Park', client: 'GHL Builders Sdn Bhd',     amount: 47500,  retention: 5, amountPaid: 0,     claimDate: ago(95), dueDate: ago(65), status: 'overdue', notes: 'Awaiting certification from QS.' },
    { id: 'd4', claimNo: 'CLM-004', type: 'pc',  project: 'KLCC Tower Renovation', client: 'ABC Construction Sdn Bhd', amount: 92000,  retention: 5, amountPaid: 92000, claimDate: ago(10), dueDate: fwd(20), status: 'paid',    notes: '' },
    { id: 'd5', claimNo: 'CLM-005', type: 'pc',  project: 'Penang Bridge Link',     client: 'THL Engineering Bhd',     amount: 63000,  retention: 5, amountPaid: 30000, claimDate: ago(5),  dueDate: fwd(25), status: 'pending', notes: 'Partial payment received on 3rd June.' },
    { id: 'd6', claimNo: 'CLM-006', type: 'vo',  project: 'Subang Highway Bypass', client: 'Mega Infra Berhad',        amount: 25000,  retention: 0, amountPaid: 0,     claimDate: ago(50), dueDate: ago(20), status: 'overdue', notes: 'VO-1 — additional retaining wall.' },
  ];
}

function enterDemoMode() {
  isDemo = true;
  currentUser = { id: 'demo-user', email: 'demo@claimit.my', isAdmin: false };
  claims = demoSeedClaims();
  settings = { name: 'Demo Contractor Sdn Bhd', regno: '', address: '', phone: '', email: '', retention: 5 };
  authOverlay.classList.remove('open');
  demoBanner.classList.add('open');
  document.body.classList.add('demo-active');
  companyEmail.textContent = '🎬 demo mode';
  applyCompanyToSidebar();
  renderAll();
}

function exitDemoToSignup() {
  isDemo = false;
  demoBanner.classList.remove('open');
  document.body.classList.remove('demo-active');
  authOverlay.classList.add('open');
  setAuthMode('signup');
  $('authEmail').focus();
}

if (authDemoBtn)   authDemoBtn.addEventListener('click', enterDemoMode);
if (demoSignupBtn) demoSignupBtn.addEventListener('click', exitDemoToSignup);

// Intercept all CRUD writes when in demo mode → prompt signup instead of persisting
function blockIfDemo(action) {
  if (!isDemo) return false;
  const ok = confirm(`Sign up to ${action}.\n\nYou'll keep all the claims you've already entered.\nIt's free and takes 10 seconds.`);
  if (ok) exitDemoToSignup();
  return true;
}

/* ── Init ────────────────────────────────────────────────── */
applyTranslations();
applyCompanyToSidebar();

(async () => {
  // Auto-enter demo mode if URL has ?demo=1
  const url = new URL(location.href);
  if (url.searchParams.get('demo') === '1') {
    enterDemoMode();
    return;
  }

  // Check existing session
  const { data: { session } } = await sb.auth.getSession();
  if (session && session.user) {
    await onSignedIn(session.user);
  } else {
    authOverlay.classList.add('open');
    setAuthMode('signin');
  }
})();

