/*
 * PRETIQRA — interface. All maths lives in pricing.js (window.PQ).
 * Data is kept in this browser's localStorage only.
 */
(() => {
'use strict';
const PQ = window.PQ;
const KEY = 'pretiqra:v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const clone = (o) => JSON.parse(JSON.stringify(o));
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const C = { forest: '#173F32', forest2: '#2E6A4E', sage: '#829B86', mist: '#DCE5D9', ink: '#23272A', muted: '#5F665F', line: '#E9E7DE', neg: '#A4473B', warn: '#C08A3E', paper: '#FFFEFA' };
const COST_COLORS = ['#173F32', '#2E6A4E', '#4F8467', '#829B86', '#A9BFAD', '#C9D6C6', '#B9B4A3', '#8C8778'];

/* ---------------- tooltips ---------------- */
const TERMS = {
  fees: 'Percentage fees are charged on the selling price, so they grow when the price grows. PRETIQRA includes them in every price: price = (unit cost + fixed share) ÷ (1 − margin − fees).',
  fixed: 'Costs you pay each month whatever you sell: rent, salaries, software. They are spread over your expected monthly sales and counted once, never added twice.',
  net: 'Net profit margin: what you keep from each sale after variable costs, percentage fees and this product\'s share of fixed expenses, as a % of the price.',
  gross: 'Gross margin: price minus production costs (materials, manufacturing, labour, packaging), as a % of price. It ignores shipping, marketing, fees and fixed costs.',
  cm: 'Contribution margin: price minus fees and all variable costs, as a % of price. It is what each sale contributes towards fixed costs.',
  markup: 'Markup: net profit as a % of the all-in cost of one unit. A 40% margin equals a 66.7% markup.',
  be: 'Break-even units = monthly fixed costs ÷ (price × (1 − fees) − variable cost per unit).',
  unit: 'All-in cost of one unit at this price: variable costs + share of fixed expenses + percentage fees.'
};
const tip = (k) => `<button type="button" class="tip" data-t="${k}" aria-label="Explain">i</button>`;
const tipEl = Object.assign(document.createElement('div'), { className: 'tipbox', role: 'tooltip' });
let tipFor = null;
function showTip(b) {
  const t = TERMS[b.dataset.t]; if (!t) return;
  tipEl.textContent = t; document.body.append(tipEl); tipFor = b;
  const r = b.getBoundingClientRect(), w = Math.min(300, innerWidth - 24);
  tipEl.style.width = w + 'px';
  tipEl.style.left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 12)) + 'px';
  const h = tipEl.offsetHeight;
  tipEl.style.top = (r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8) + 'px';
}
const hideTip = () => { tipEl.remove(); tipFor = null; };
document.addEventListener('mouseover', (e) => { const b = e.target.closest?.('.tip'); if (b) showTip(b); });
document.addEventListener('mouseout', (e) => { if (e.target.closest?.('.tip')) hideTip(); });
document.addEventListener('focusin', (e) => { if (e.target.classList?.contains('tip')) showTip(e.target); });
document.addEventListener('focusout', (e) => { if (e.target.classList?.contains('tip')) hideTip(); });
addEventListener('scroll', hideTip, { passive: true });

/* ---------------- state ---------------- */
const blankDraft = () => ({ name: '', costs: {}, paymentFeePct: '', commissionPct: '', fixedMonthly: '', volume: '', currentPrice: '', targetMargin: '30', incomeGoal: '', premiumUplift: '25', competitorsText: '' });
const baseState = () => ({ v: 1, currency: 'INR', products: [], draft: blankDraft(), draftOf: null, dirty: false,
  lab: { src: 'draft', sim: { ...PQ.SIM_DEFAULT }, goal: '', saved: {} }, be: { src: 'manual', manual: { price: '', fee: '', vc: '', fixed: '', vol: '' }, test: null }, ins: 'all', selected: [] });

/** Converts products saved by the previous MarginMate site (key "marginmate_products"). */
function migrateOld() {
  try {
    const old = JSON.parse(localStorage.getItem('marginmate_products') || '[]');
    const cur = localStorage.getItem('mm_currency');
    if (!Array.isArray(old) || !old.length) return null;
    const map = (c) => /raw|component/i.test(c) ? 'materials' : /manufactur|assembl|finish/i.test(c) ? 'manufacturing' : /labou?r/i.test(c) ? 'labour' : /packag/i.test(c) ? 'packaging' : /ship/i.test(c) ? 'shipping' : /market/i.test(c) ? 'marketing' : 'other';
    const s = baseState();
    if (PQ.CURRENCIES[cur]) s.currency = cur;
    s.products = old.filter((p) => p && p.name).map((p) => {
      const produced = Math.max(PQ.num(p.produced), 1);
      const costs = {};
      (p.costs || []).forEach((c) => { const k = map(c.category || ''); costs[k] = PQ.r2((costs[k] || 0) + PQ.num(c.amount) / produced); });
      return { id: uid(), name: String(p.name).slice(0, 80), costs, paymentFeePct: 0, commissionPct: 0, fixedMonthly: PQ.num(p.fixed), volume: PQ.num(p.sold) > 0 ? Math.round(PQ.num(p.sold)) : 1, currentPrice: PQ.num(p.price) || '', targetMargin: 30, incomeGoal: '', premiumUplift: 25, competitors: [], createdAt: p.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), history: [], migrated: true };
    });
    return s;
  } catch (e) { return null; }
}
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && Array.isArray(raw.products)) {
      const b = baseState();
      return { ...b, ...raw, draft: { ...blankDraft(), ...(raw.draft || {}), costs: { ...((raw.draft || {}).costs || {}) } }, lab: { ...b.lab, ...(raw.lab || {}), sim: { ...PQ.SIM_DEFAULT, ...((raw.lab || {}).sim || {}) } }, be: { ...b.be, ...(raw.be || {}), manual: { ...b.be.manual, ...((raw.be || {}).manual || {}) } } };
    }
  } catch (e) { /* fall through */ }
  return migrateOld() || baseState();
}
let state = load();
if (!PQ.CURRENCIES[state.currency]) state.currency = 'INR';
let F = PQ.fmt(state.currency);
let saveOK = true;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); saveOK = true; } catch (e) { saveOK = false; } };
const saveSoon = debounce(save, 250);
save();

function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400);
}
function confirmDlg(title, body, ok = 'Confirm', danger = false) {
  const d = $('#cDlg'), yes = $('#cYes'), no = $('#cNo');
  $('#cTitle').textContent = title; $('#cBody').textContent = body; yes.textContent = ok; yes.className = 'btn ' + (danger ? 'dangerfill' : 'primary');
  return new Promise((res) => {
    const done = (v) => { d.close(); yes.onclick = no.onclick = null; res(v); };
    yes.onclick = () => done(true); no.onclick = () => done(false); d.oncancel = (e) => { e.preventDefault(); done(false); };
    d.showModal(); no.focus();
  });
}

/* product <-> draft */
const parseList = (s) => String(s || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
function draftToProduct(d) {
  const costs = {}; PQ.COSTS.forEach((k) => { costs[k.key] = d.costs[k.key] ?? ''; });
  return { name: d.name, costs, paymentFeePct: d.paymentFeePct, commissionPct: d.commissionPct, fixedMonthly: d.fixedMonthly, volume: d.volume, currentPrice: d.currentPrice, targetMargin: d.targetMargin, incomeGoal: d.incomeGoal, premiumUplift: d.premiumUplift, competitors: parseList(d.competitorsText).map(Number).filter((x) => Number.isFinite(x) && x > 0) };
}
function productToDraft(p) {
  const costs = {}; PQ.COSTS.forEach((k) => { costs[k.key] = p.costs?.[k.key] === 0 || p.costs?.[k.key] ? String(p.costs[k.key]) : ''; });
  const s = (v) => (v === null || v === undefined ? '' : String(v));
  return { name: p.name, costs, paymentFeePct: s(p.paymentFeePct || ''), commissionPct: s(p.commissionPct || ''), fixedMonthly: s(p.fixedMonthly || ''), volume: s(p.volume), currentPrice: s(p.currentPrice), targetMargin: s(p.targetMargin), incomeGoal: s(p.incomeGoal), premiumUplift: s(p.premiumUplift), competitorsText: (p.competitors || []).join(', ') };
}
const SAMPLE = { name: 'Leather Card Wallet (sample)', costs: { materials: 420, manufacturing: 0, labour: 180, packaging: 45, shipping: 70, marketing: 60, other: 25 }, paymentFeePct: 2, commissionPct: 0, fixedMonthly: 30000, volume: 120, currentPrice: 1499, targetMargin: 40, incomeGoal: 60000, premiumUplift: 25, competitors: [1299, 1599, 1899] };

/* ---------------- charts ---------------- */
const charts = {};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function chart(id, cfg) {
  const cv = document.getElementById(id); if (!cv) return;
  if (charts[id]) { charts[id].destroy(); delete charts[id]; }
  if (!window.Chart) { cv.parentElement.innerHTML = '<div class="chartfail">Charts could not load. Every figure is still shown in the cards and tables.</div>'; return; }
  Chart.defaults.font.family = 'Inter, system-ui, sans-serif'; Chart.defaults.font.size = 12; Chart.defaults.color = C.muted; Chart.defaults.borderColor = C.line;
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: { duration: reduced() ? 0 : 500, easing: 'easeOutQuart' } }, cfg.options || {});
  cfg.options.plugins = Object.assign({ legend: { display: false } }, cfg.options.plugins || {});
  cfg.options.plugins.tooltip = Object.assign({ backgroundColor: '#14271F', padding: 10, cornerRadius: 9, boxPadding: 4 }, cfg.options.plugins.tooltip || {});
  charts[id] = new Chart(cv, cfg);
}
const yMoney = (x = {}) => Object.assign({ ticks: { callback: (v) => F.compact(v) }, grid: { color: C.line }, border: { display: false } }, x);
const legend = { display: true, position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14 } };

/* ---------------- routing ---------------- */
const PAGES = {
  dashboard: ['OVERVIEW', 'Dashboard', 'Projections from the products you have analysed.'],
  engine: ['PRICE INTELLIGENCE ENGINE', 'Price your product', 'Your true unit cost and three prices: minimum viable, recommended and premium.'],
  lab: ['PRICE WHAT-IF LAB', 'What-if Lab', 'Change prices, costs, discounts and volume and see the consequences instantly.'],
  products: ['PRODUCT MANAGER', 'Products', 'Saved pricing analyses. Open, duplicate, compare or review earlier calculations.'],
  'break-even': ['PROFITABILITY', 'Break-even analysis', 'How many units you must sell each month before you make a profit.'],
  insights: ['BUSINESS INSIGHTS', 'Insights', 'Your pricing results explained in plain language, calculated from your figures.'],
  reports: ['REPORTS & DATA', 'Reports and data', 'Export CSV files, print reports and manage your saved data.']
};
const route = () => { const h = location.hash.slice(1); return PAGES[h] ? h : 'dashboard'; };
addEventListener('hashchange', () => { document.body.classList.remove('nav-open'); render(); scrollTo(0, 0); });
function render() {
  hideTip();
  const pg = route();
  $$('[data-page]').forEach((s) => (s.hidden = s.dataset.page !== pg));
  $$('.nav a').forEach((a) => { const on = a.getAttribute('href') === '#' + pg; a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const [e, t, l] = PAGES[pg];
  $('#eyebrow').textContent = e; $('#title').textContent = t; $('#lede').textContent = l; $('#mTitle').textContent = t;
  document.title = pg === 'dashboard' ? 'PRETIQRA | Intelligent Product Pricing & Profit Analysis' : `${t} · PRETIQRA`;
  $('#currency').value = state.currency;
  $$('.sym').forEach((s) => (s.textContent = F.symbol));
  ({ dashboard: renderDashboard, engine: renderEngine, lab: renderLab, products: renderProducts, 'break-even': renderBE, insights: renderInsights, reports: () => {} })[pg]();
}

/* ---------------- dashboard ---------------- */
function analyse(p) {
  const use = PQ.priceInUse(p), rec = PQ.recommend(p);
  const at = use.price === null ? null : PQ.atPrice(p, use.price);
  return { p, use, rec, at };
}
function renderDashboard() {
  const list = state.products.map(analyse);
  const empty = !list.length;
  $('#dashEmpty').hidden = !empty; $('#dashBody').hidden = empty;
  if (empty) return;
  const ok = list.filter((x) => x.at);
  const rev = PQ.sum(ok, (x) => x.at.revenue), prof = PQ.sum(ok, (x) => x.at.profit);
  const avgM = ok.length ? PQ.sum(ok, (x) => x.at.netMargin) / ok.length : null;
  $('#kpis').innerHTML = [
    ['Products analysed', String(list.length), ok.length < list.length ? `${list.length - ok.length} need more inputs` : 'All with complete figures'],
    ['Average profit margin', F.pct(avgM), `Net, per product · weighted ${F.pct(rev > 0 ? (prof / rev) * 100 : null)}`, 'net'],
    ['Monthly projected revenue', F.whole(rev), 'At each product\'s price in use'],
    ['Monthly projected profit', F.whole(prof), 'After variable, fee and fixed costs', 'net', true]
  ].map(([l, v, s, t, hero]) => `<div class="card kpi${hero ? ' hero' : ''}"><div class="l">${l} ${t ? tip(t) : ''}</div><b class="${!hero && v.startsWith('−') ? 'neg' : ''}">${v}</b><small>${esc(s)}</small></div>`).join('');
  const best = [...ok].sort((a, b) => b.at.profit - a.at.profit)[0];
  $('#best').innerHTML = best ? `<div class="star"><svg width="40" height="40" aria-hidden="true"><use href="#logo"/></svg><div><span class="muted" style="font-size:12.5px">Highest monthly profit</span><b>${esc(best.p.name)}</b><span style="font-size:13.5px">${F.whole(best.at.profit)} a month · ${F.pct(best.at.netMargin)} margin at ${F.money(best.at.price)}</span></div></div>` : '<p class="muted">Complete a product to see this.</p>';
  const rep = ok.filter((x) => x.use.source === 'current' && x.rec.recommended && x.at.price < x.rec.recommended.price - 0.005);
  $('#reprice').innerHTML = rep.length ? rep.map((x) => `<a href="#engine" data-act="open" data-id="${esc(x.p.id)}"><span><b>${esc(x.p.name)}</b><br><span class="muted" style="font-size:12.5px">${F.money(x.at.price)} → recommended ${F.money(x.rec.recommended.price)}</span></span><span class="pill ${x.rec.minimum && x.at.price < x.rec.minimum.price ? 'bad' : 'warn'}">${x.rec.minimum && x.at.price < x.rec.minimum.price ? 'Below minimum' : 'Below target'}</span></a>`).join('') : '<div class="it"><span class="muted">No products are priced below their recommendation.</span><span class="pill good">✓</span></div>';
  const low = ok.filter((x) => x.at.netMargin < Math.min(PQ.num(x.p.targetMargin), 100) - 1e-6 || x.at.netMargin < 10);
  $('#lowm').innerHTML = low.length ? low.map((x) => `<a href="#insights" data-act="ins-for" data-id="${esc(x.p.id)}"><span><b>${esc(x.p.name)}</b><br><span class="muted" style="font-size:12.5px">target ${F.pct(PQ.num(x.p.targetMargin), 0)}</span></span><span class="pill ${x.at.netMargin < 0 ? 'bad' : 'warn'}">${F.pct(x.at.netMargin)}</span></a>`).join('') : '<div class="it"><span class="muted">Every product meets its target margin.</span><span class="pill good">✓</span></div>';
  $('#fixedNote').textContent = `Fixed expenses are counted once for each product as you entered them (${F.money(PQ.sum(state.products, (p) => PQ.num(p.fixedMonthly)))} a month in total). If products share the same overheads, split them between products so they are not counted twice.`;
  const rows = [...ok].sort((a, b) => b.at.revenue - a.at.revenue);
  chart('cDash', { type: 'bar', data: { labels: rows.map((x) => x.p.name), datasets: [
    { label: 'Revenue', data: rows.map((x) => x.at.revenue), backgroundColor: C.mist, borderRadius: 6, maxBarThickness: 34 },
    { label: 'Profit', data: rows.map((x) => x.at.profit), backgroundColor: rows.map((x) => (x.at.profit < 0 ? C.neg : C.forest)), borderRadius: 6, maxBarThickness: 34 }] },
    options: { scales: { y: yMoney(), x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 30 } } }, plugins: { legend, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${F.money(c.raw)}` } } } } });
  const mrows = [...ok].sort((a, b) => b.at.netMargin - a.at.netMargin);
  $('#mChartBox').style.height = Math.max(200, mrows.length * 44 + 60) + 'px';
  chart('cMargin', { type: 'bar', data: { labels: mrows.map((x) => x.p.name), datasets: [
    { label: 'Net margin', data: mrows.map((x) => x.at.netMargin), backgroundColor: mrows.map((x) => (x.at.netMargin < 0 ? C.neg : x.at.netMargin < PQ.num(x.p.targetMargin) - 1e-6 ? C.warn : C.forest)), borderRadius: 6, barThickness: 18 },
    { type: 'scatter', label: 'Target', data: mrows.map((x, i) => ({ x: PQ.num(x.p.targetMargin), y: i })), pointStyle: 'line', pointRadius: 12, borderWidth: 3, borderColor: C.ink, backgroundColor: C.ink }] },
    options: { indexAxis: 'y', scales: { x: { ticks: { callback: (v) => v + '%' }, grid: { color: C.line }, border: { display: false } }, y: { type: 'category', labels: mrows.map((x) => x.p.name), grid: { display: false }, ticks: { color: C.ink } } }, plugins: { legend, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${F.pct(c.dataset.type === 'scatter' ? c.raw.x : c.raw)}` } } } } });
}

/* ---------------- engine ---------------- */
const d = () => state.draft;
const EF = ['name', 'paymentFeePct', 'commissionPct', 'fixedMonthly', 'volume', 'currentPrice', 'targetMargin', 'incomeGoal', 'premiumUplift', 'competitors'];
function markDirty() { state.dirty = true; saveSoon(); updateStatus(); }
function updateStatus() {
  const el = $('#eStatus');
  el.textContent = state.dirty ? (state.draftOf ? 'Unsaved changes' : 'Not saved yet') : state.draftOf ? 'Saved ✓' : '';
  el.style.color = state.dirty ? 'var(--warn)' : 'var(--good)';
  $('#saveBtn').textContent = state.draftOf ? 'Save changes' : 'Save analysis';
}
function renderEngine() {
  $('#costFields').innerHTML = PQ.COSTS.map((k) => `<label class="f" for="c_${k.key}"><span>${k.label}</span><span class="affix pre"><i class="sym">${esc(F.symbol)}</i><input id="c_${k.key}" data-cost="${k.key}" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0" value="${esc(d().costs[k.key] ?? '')}"></span><span class="err" data-e="cost_${k.key}"></span></label>`).join('');
  EF.forEach((k) => { const el = $('#e_' + k); if (el) el.value = k === 'competitors' ? d().competitorsText : d()[k] ?? ''; });
  $$('#eform .err').forEach((e) => (e.textContent = '')); $$('#eform .bad').forEach((e) => e.classList.remove('bad'));
  renderResult(); updateStatus();
}
$('#eform').addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.cost) d().costs[t.dataset.cost] = t.value;
  else if (t.id === 'e_competitors') d().competitorsText = t.value;
  else if (t.id && t.id.startsWith('e_')) d()[t.id.slice(2)] = t.value;
  t.classList.remove('bad'); const er = t.closest('label')?.querySelector('.err'); if (er) er.textContent = '';
  markDirty(); renderResult();
});
$('#eform').addEventListener('submit', (e) => e.preventDefault());

function recCard(kind, r, title, sub, main) {
  if (!r) return `<div class="rec none"><div class="t">${title}</div><div class="p">—</div><p class="muted" style="font-size:13px;margin:0">${sub}</p></div>`;
  const kv = (l, v, cls = '', t = '') => `<div class="kv"><span>${l} ${t ? tip(t) : ''}</span><b class="${cls}">${v}</b></div>`;
  return `<div class="rec${main ? ' main' : ''}"><div class="t">${title}</div><div class="p">${F.money(r.price, true)}</div>
    ${kv('Cost per unit', F.money(r.unitCost))}${kv('Profit per unit', F.money(r.net), r.net < -0.004 ? 'neg' : '')}
    ${kv('Gross margin', F.pct(r.grossMargin))}${kv('Net margin', F.pct(r.netMargin), r.netMargin < -0.004 ? 'neg' : '')}
    ${kv('Monthly revenue', F.whole(r.revenue))}${kv('Monthly profit', F.whole(r.profit), r.profit < -0.5 ? 'neg' : '')}
    <div class="use"><button class="btn sm" data-act="use-price" data-price="${r.price}" style="width:100%">Use this price</button></div><p class="muted" style="font-size:12px;margin:8px 0 0">${sub}</p></div>`;
}
function renderResult() {
  const p = draftToProduct(d()), rec = PQ.recommend(p), b = rec.base;
  const name = p.name ? esc(p.name) : 'Your product';
  let h = `<div class="head" style="margin-bottom:10px"><div><h2>${name}</h2><p class="sub">Pricing analysis · ${F.code}</p></div></div>`;
  // unit cost
  const segs = PQ.COSTS.map((k, i) => ({ l: k.label, v: PQ.num(p.costs[k.key]), c: COST_COLORS[i] })).filter((s) => s.v > 0);
  if (b.a > 0) segs.push({ l: 'Fixed share', v: b.a, c: COST_COLORS[7] });
  const tot = PQ.sum(segs, (s) => s.v);
  h += `<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px"><span class="lbl" style="margin:0">True cost per unit, before fees</span><b style="font:800 24px Manrope,sans-serif">${b.a === null ? '—' : F.money(b.v + b.a)}</b></div>
    <div class="costbar">${segs.map((s) => `<i style="width:${tot > 0 ? (s.v / tot) * 100 : 0}%;background:${s.c}" title="${esc(s.l)}"></i>`).join('')}</div>
    <div class="costleg">${segs.map((s) => `<span><i style="background:${s.c}"></i>${esc(s.l)} ${F.money(s.v)}</span>`).join('') || '<span>Add costs to see the breakdown.</span>'}</div>
    <p class="muted" style="font-size:12.5px;margin:6px 0 16px">Variable ${F.money(b.v)} + fixed ${b.a === null ? '—' : F.money(b.a)} (${F.money(b.F)} ÷ ${F.units(b.Q)} units)${b.f > 0 ? ` · fees ${F.pct(b.f * 100, 2)} of price, added below` : ''}.</p>`;
  const errs = PQ.validate(p);
  if (rec.issues.includes('volume')) h += '<div class="alert">△<span>Enter your expected monthly sales. PRETIQRA needs it to share fixed costs across units and project monthly results.</span></div>';
  if (rec.issues.includes('margin') || rec.issues.includes('fees')) h += `<div class="alert bad">!<span>Your target margin (${F.pct(PQ.num(p.targetMargin), 1)}) plus fees (${F.pct(b.f * 100, 2)}) is 100% or more of the price, so no price can reach it. Lower the target margin or the fees.</span></div>`;
  h += `<div class="recs" style="margin-top:6px">
    ${recCard('min', rec.minimum, 'MINIMUM VIABLE', 'Covers every cost at your expected volume. Profit is zero; do not go below it.')}
    ${recCard('rec', rec.recommended, 'RECOMMENDED', rec.basis === 'income' ? 'Reaches your monthly income goal (and beats your target margin).' : `Reaches your ${F.pct(PQ.num(p.targetMargin), 1)} target net margin.`, true)}
    ${recCard('pre', rec.premium, 'PREMIUM SCENARIO', `Recommended + ${F.pct(PQ.num(p.premiumUplift), 0)}, at the same volume. Actual demand at this price is unknown.`)}</div>`;
  if (rec.current) {
    const c = rec.current, tm = PQ.num(p.targetMargin);
    const state2 = c.net < 0 ? ['bad', `Below the minimum viable price: you lose ${F.money(-c.net)} per unit.`] : c.netMargin < tm - 1e-6 ? ['', `Your current price earns a ${F.pct(c.netMargin)} net margin, below your ${F.pct(tm, 1)} target.`] : ['good', `Your current price earns a ${F.pct(c.netMargin)} net margin, meeting your ${F.pct(tm, 1)} target.`];
    h += `<div class="alert ${state2[0]}">${state2[0] === 'good' ? '✓' : state2[0] === 'bad' ? '!' : '△'}<span><b>Current price ${F.money(c.price, true)}:</b> ${state2[1]} Monthly profit ${F.whole(c.profit)}; break-even ${c.breakEvenUnitsRounded === null ? 'not reachable' : F.units(c.breakEvenUnitsRounded) + ' units'}.</span></div>`;
  }
  // competitors
  const pos = rec.recommended ? PQ.competitorPosition(rec.recommended.price, p.competitors) : null;
  if (pos) {
    const pts = [...p.competitors, rec.recommended.price, ...(rec.current ? [rec.current.price] : [])];
    const lo = Math.min(...pts) * 0.95, hi = Math.max(...pts) * 1.05, x = (v) => ((v - lo) / (hi - lo)) * 100;
    h += `<div class="why" style="background:var(--paper);border:1px solid var(--line)"><h3>Against the competitor prices you entered</h3>
      <div class="comp"><div class="rail"></div>${p.competitors.map((v) => `<span class="dot c" style="left:${x(v)}%" title="${F.money(v)}"></span><span class="lbl2" style="left:${x(v)}%">${F.money(v)}</span>`).join('')}<span class="dot y" style="left:${x(rec.recommended.price)}%" title="Recommended"></span></div>
      <p style="margin:18px 0 0">Recommended ${F.money(rec.recommended.price)} is <b>${F.pct(Math.abs(pos.vsAvgPct))} ${pos.vsAvgPct >= 0 ? 'above' : 'below'}</b> the average of your ${pos.count} competitor price${pos.count > 1 ? 's' : ''} (${F.money(pos.avg)}), ${pos.position === 'within' ? 'inside their range' : pos.position + ' their range'} of ${F.money(pos.min)}–${F.money(pos.max)}. Price position alone does not tell you what customers will pay.</p></div>`;
  }
  // why
  if (rec.recommended) {
    const r = rec.recommended, m = PQ.num(p.targetMargin) / 100, steps = [];
    steps.push(`<b>True unit cost.</b> Variable costs <code>${F.money(b.v)}</code> + fixed share <code>${F.money(b.F)} ÷ ${F.units(b.Q)} = ${F.money(b.a)}</code> = <code>${F.money(b.v + b.a)}</code>.`);
    if (rec.basis === 'margin') steps.push(`<b>Target margin pricing.</b> You keep ${F.pct(m * 100, 1)} as profit and lose ${F.pct(b.f * 100, 2)} to fees, so cost must be the remaining ${F.pct((1 - m - b.f) * 100, 2)} of the price: <code>${F.money(b.v + b.a)} ÷ (1 − ${PQ.r2(m)} − ${PQ.r2(b.f * 1e4) / 1e4}) = ${F.money(r.price, true)}</code>.`);
    else steps.push(`<b>Income goal pricing.</b> To earn <code>${F.money(PQ.num(p.incomeGoal))}</code> a month from ${F.units(b.Q)} sales: <code>(${F.money(b.v)} + (${F.money(b.F)} + ${F.money(PQ.num(p.incomeGoal))}) ÷ ${F.units(b.Q)}) ÷ (1 − ${PQ.r2(b.f * 1e4) / 1e4}) = ${F.money(r.price, true)}</code>. That is higher than the ${F.money(rec.marginPrice)} needed for your target margin, so it is recommended.`);
    steps.push(`<b>Check.</b> Fees <code>${F.money(r.fees)}</code>, profit per unit <code>${F.money(r.price, true)} − ${F.money(r.fees)} − ${F.money(b.v + b.a)} = ${F.money(r.net)}</code>, net margin <code>${F.pct(r.netMargin)}</code>, markup <code>${F.pct(r.markup)}</code>.`);
    if (b.f === 0 && b.a === 0 && m > 0) steps.push(`<b>Why not cost + ${F.pct(m * 100, 0)}?</b> <code>${F.money(b.v)} × ${PQ.r2(1 + m)} = ${F.money(b.v * (1 + m))}</code> is a ${F.pct(m * 100, 0)} <i>markup</i>, which is only a ${F.pct((m / (1 + m)) * 100)} margin.`);
    steps.push(`<b>Break-even.</b> At this price you cover fixed costs after <code>${F.units(r.breakEvenUnitsRounded)}</code> units a month (you expect ${F.units(b.Q)}).`);
    h += `<div class="why"><h3>Why the recommended price makes sense</h3><ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol></div>`;
  }
  $('#eResult').innerHTML = h;
  void errs;
}
function showErrors(errs) {
  $$('#eform .err').forEach((e) => (e.textContent = errs[e.dataset.e] || ''));
  $$('#eform input').forEach((i) => { const k = i.dataset.cost ? 'cost_' + i.dataset.cost : i.id.slice(2); i.classList.toggle('bad', !!errs[k]); });
}
function saveDraft() {
  const p = draftToProduct(d());
  const errs = PQ.validate(p);
  const bad = parseList(d().competitorsText).filter((x) => !(Number(x) > 0));
  if (bad.length) errs.competitors = `Not a valid price: ${bad.slice(0, 3).join(', ')}`;
  if (!errs.name && state.products.some((x) => x.id !== state.draftOf && x.name.trim().toLowerCase() === p.name.trim().toLowerCase())) errs.name = 'You already have a product with this name.';
  showErrors(errs);
  if (Object.keys(errs).length) {
    const first = $('#eform input.bad') || $('#eform .err:not(:empty)');
    first?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); first?.focus?.();
    toast('Please check the highlighted fields'); return false;
  }
  const rec = PQ.recommend(p), use = PQ.priceInUse(p), at = use.price === null ? null : PQ.atPrice(p, use.price);
  const clean = { ...p, name: p.name.trim() };
  ['paymentFeePct', 'commissionPct', 'fixedMonthly', 'targetMargin', 'premiumUplift'].forEach((k) => (clean[k] = PQ.num(p[k])));
  clean.volume = Math.round(PQ.num(p.volume));
  clean.currentPrice = PQ.has(p.currentPrice) ? PQ.num(p.currentPrice) : '';
  clean.incomeGoal = PQ.has(p.incomeGoal) ? PQ.num(p.incomeGoal) : '';
  PQ.COSTS.forEach((k) => (clean.costs[k.key] = PQ.num(p.costs[k.key])));
  const snap = { ts: Date.now(), priceInUse: use.price, source: use.source, minimum: rec.minimum?.price ?? null, recommended: rec.recommended?.price ?? null, premium: rec.premium?.price ?? null, netMargin: at?.netMargin ?? null, profit: at?.profit ?? null, unitCost: rec.base.a === null ? null : rec.base.v + rec.base.a };
  const now = new Date().toISOString();
  if (state.draftOf && state.products.some((x) => x.id === state.draftOf)) {
    const i = state.products.findIndex((x) => x.id === state.draftOf);
    const prev = state.products[i];
    state.products[i] = { ...prev, ...clean, updatedAt: now, history: [snap, ...(prev.history || [])].slice(0, 25) };
    toast('Analysis saved');
  } else {
    const id = uid();
    state.products.push({ id, ...clean, createdAt: now, updatedAt: now, history: [snap] });
    state.draftOf = id; toast('Analysis saved to Products');
  }
  state.dirty = false; save(); updateStatus(); return true;
}
async function openDraft(id, dupe) {
  if (state.dirty && !(await confirmDlg('Discard unsaved changes?', `“${d().name || 'This analysis'}” has unsaved changes. Continue without saving them?`, 'Discard changes', true))) return;
  if (id) { const p = state.products.find((x) => x.id === id); state.draft = productToDraft(p); state.draftOf = dupe ? null : id; if (dupe) { state.draft.name = p.name + ' (copy)'; } state.dirty = !!dupe; }
  else { state.draft = blankDraft(); state.draftOf = null; state.dirty = false; }
  save();
  if (location.hash !== '#engine') location.hash = '#engine'; else render();
}

/* ---------------- what-if lab ---------------- */
const LEVERS = [
  { k: 'pricePct', l: 'Selling price', min: -50, max: 100, u: '%' },
  { k: 'materialsPct', l: 'Raw material costs', min: -50, max: 100, u: '%' },
  { k: 'productionPct', l: 'Production cost (manufacturing + labour)', min: -50, max: 100, u: '%' },
  { k: 'marketingPct', l: 'Marketing cost per unit', min: -100, max: 300, u: '%' },
  { k: 'discountPct', l: 'Discount offered', min: 0, max: 90, u: '%' },
  { k: 'fixedPct', l: 'Monthly fixed expenses', min: -50, max: 100, u: '%' },
  { k: 'volume', l: 'Monthly sales volume', min: 0, max: 1000, u: 'units' }
];
function labProduct() {
  const s = state.lab.src;
  if (s !== 'draft') { const p = state.products.find((x) => x.id === s); if (p) return { p, name: p.name }; state.lab.src = 'draft'; }
  return { p: draftToProduct(d()), name: d().name ? `${d().name} (unsaved analysis)` : 'Current analysis' };
}
function renderLab() {
  const opts = [['draft', d().name ? `${d().name}: current analysis` : 'Current analysis in the engine'], ...state.products.map((p) => [p.id, p.name])];
  $('#labSrc').innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  const { p } = labProduct(); $('#labSrc').value = state.lab.src;
  const start = PQ.priceInUse(p).price;
  const ready = start !== null && PQ.num(p.volume) > 0;
  $('#labBody').hidden = !ready;
  $('#labEmpty').innerHTML = ready ? '' : `<div class="card empty"><svg><use href="#i-flask"/></svg><h3>Nothing to experiment with yet</h3><p>Complete a pricing analysis, with costs, expected monthly sales and a target margin, then come back to test scenarios.</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><a class="btn primary" href="#engine">Open the Price Intelligence Engine</a><button class="btn" data-act="sample">Try a sample product</button></div>${state.products.length ? '<p style="margin-top:14px">Or choose a saved product: <select id="labSrc2" style="width:auto;margin-left:6px">' + opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('') + '</select></p>' : ''}</div>`;
  if (!ready) return;
  $('#labStart').textContent = `${F.money(start, true)} (${PQ.priceInUse(p).source === 'current' ? 'current price' : 'recommended price'}) · ${F.units(PQ.num(p.volume))} units/month`;
  const goal = state.lab.goal;
  $('#presets').innerHTML = [['Price +10%', 'p10'], ['Materials +15%', 'm15'], ['20% discount', 'd20'], ['Sell 500 units', 'v500'], ['Premium version', 'prem'], [`Earn ${F.compact(100000)}/month`, 'inc']].map(([l, k]) => `<button class="chip" data-act="preset" data-k="${k}">${l}</button>`).join('');
  const s = state.lab.sim, baseQ = PQ.num(p.volume);
  $('#levers').innerHTML = LEVERS.map((L) => {
    const val = L.k === 'volume' ? (s.volume ?? baseQ) : s[L.k];
    const max = L.k === 'volume' ? Math.max(1000, baseQ * 5, PQ.num(val)) : L.max;
    return `<div class="lever"><div class="top"><label for="r_${L.k}">${L.l}</label><span style="display:flex;align-items:center;gap:5px"><input id="n_${L.k}" type="number" inputmode="decimal" step="1" min="${L.k === 'volume' ? 0 : -100}" value="${PQ.r2(PQ.num(val))}" aria-label="${L.l} value"><span class="muted" style="font-size:12.5px">${L.u}</span></span></div>
    <input id="r_${L.k}" type="range" min="${L.min}" max="${max}" step="1" value="${Math.max(L.min, Math.min(max, PQ.num(val)))}" aria-label="${L.l} slider"><div class="res" id="res_${L.k}"></div></div>`;
  }).join('');
  $('#labGoal').value = goal;
  renderLabResults();
}
function setLever(k, v, from) {
  let n = Number(v); if (!Number.isFinite(n)) return;
  if (k === 'volume') n = Math.max(0, Math.round(n)); else if (k === 'discountPct') n = Math.max(0, Math.min(100, n)); else n = Math.max(-100, Math.min(1000, n));
  state.lab.sim[k] = n;
  if (from !== 'n') $('#n_' + k).value = PQ.r2(n);
  if (from !== 'r') { const r = $('#r_' + k); if (n > Number(r.max)) r.max = n; r.value = n; }
  saveSoon(); renderLabResults();
}
$('#levers').addEventListener('input', (e) => { const [t, k] = (e.target.id || '').split('_'); if (!k) return; if (t === 'n' && e.target.value === '') return; setLever(k, e.target.value, t); });
$('#levers').addEventListener('change', (e) => { if (e.target.id.startsWith('n_') && e.target.value === '') setLever(e.target.id.slice(2), 0); });
$('#labSrc').addEventListener('change', (e) => { state.lab.src = e.target.value; state.lab.sim = { ...PQ.SIM_DEFAULT }; save(); renderLab(); });
document.addEventListener('change', (e) => { if (e.target.id === 'labSrc2') { state.lab.src = e.target.value; state.lab.sim = { ...PQ.SIM_DEFAULT }; save(); renderLab(); } });
$('#labGoal').addEventListener('input', (e) => { state.lab.goal = e.target.value; saveSoon(); renderGoal(); });

function scenarioMetrics(r) { return { revenue: r.revenue, totalCosts: r.totalCosts, profit: r.profit, margin: r.revenue > 0 ? (r.profit / r.revenue) * 100 : null, be: r.breakEvenUnitsRounded, volume: r.volume, price: r.price }; }
let lastLab = null;
function renderLabResults() {
  const { p, name } = labProduct();
  const start = PQ.priceInUse(p).price;
  const o = PQ.runScenario(p, start, {}), n = PQ.runScenario(p, start, state.lab.sim);
  lastLab = { p, name, start, o, n };
  const sv = state.lab.sim.volume;
  const active = LEVERS.some((L) => L.k !== 'volume' && PQ.num(state.lab.sim[L.k]) !== 0) || (sv !== null && sv !== undefined && sv !== '' && Number(sv) !== PQ.num(p.volume));
  $('#labBadge').innerHTML = active ? '<span class="pill warn">Scenario active</span>' : '<span class="pill info">No changes</span>';
  $('#labSub').textContent = `${name} · monthly figures`;
  // lever result lines
  const a = PQ.applyScenario(p, start, state.lab.sim);
  const res = {
    pricePct: `List price ${F.money(start, true)} → ${F.money(a.price, true)}`,
    materialsPct: `${F.money(PQ.num(p.costs.materials))} → ${F.money(a.product.costs.materials)} per unit`,
    productionPct: `${F.money(PQ.num(p.costs.manufacturing) + PQ.num(p.costs.labour))} → ${F.money(a.product.costs.manufacturing + a.product.costs.labour)} per unit`,
    marketingPct: `${F.money(PQ.num(p.costs.marketing))} → ${F.money(a.product.costs.marketing)} per unit`,
    discountPct: `Customers pay ${F.money(n.price, true)} instead of ${F.money(a.price, true)}`,
    fixedPct: `${F.money(PQ.num(p.fixedMonthly))} → ${F.money(a.product.fixedMonthly)} a month`,
    volume: `${F.units(PQ.num(p.volume))} → ${F.units(a.product.volume)} units (${F.pct(PQ.num(p.volume) > 0 ? ((a.product.volume - PQ.num(p.volume)) / PQ.num(p.volume)) * 100 : null, 0)})`
  };
  LEVERS.forEach((L) => { const el = $('#res_' + L.k); if (el) el.textContent = res[L.k]; });
  // cards
  const om = scenarioMetrics(o), nm = scenarioMetrics(n);
  const goal = PQ.num(state.lab.goal);
  const dlt = (x, y, kind, up = true) => {
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return '<span class="muted d">—</span>';
    const v = y - x; if (Math.abs(v) < 0.005) return '<span class="muted d">no change</span>';
    const good = up ? v > 0 : v < 0;
    const t = kind === 'pct' ? `${F.pct(Math.abs(v)).replace('%', '')} pts` : kind === 'units' ? F.units(Math.abs(v)) : F.whole(Math.abs(v));
    return `<span class="d ${good ? 'pos' : 'neg'}">${v > 0 ? '▲ +' : '▼ −'}${t}</span>`;
  };
  const card = (l, nv, ov, f, kind, up, focus, extra = '') => `<div class="cc${focus ? ' focus' : ''}"><span>${l}</span><b>${f(nv)}</b><small>was ${f(ov)}</small> ${dlt(ov, nv, kind, up)}${extra}</div>`;
  $('#cmpCards').innerHTML = [
    card('Revenue', nm.revenue, om.revenue, F.whole, 'money', true),
    card('Total costs', nm.totalCosts, om.totalCosts, F.whole, 'money', false),
    card('Profit', nm.profit, om.profit, F.whole, 'money', true, true),
    card('Profit margin', nm.margin, om.margin, (v) => F.pct(v), 'pct', true),
    card('Break-even units', nm.be, om.be, (v) => (v === null ? 'Not reachable' : F.units(v)), 'units', false),
    card('Monthly income', nm.profit, om.profit, F.whole, 'money', true, false, goal > 0 ? `<small style="display:block;margin-top:4px">${nm.profit >= goal - 0.5 ? '✓ meets' : `${F.whole(goal - nm.profit)} short of`} your ${F.whole(goal)} goal</small>` : '<small style="display:block;margin-top:4px">Set an income goal on the left</small>')
  ].join('');
  // changes
  const ex = PQ.explainChange(o, n), li = [];
  if (Math.abs(n.price - o.price) > 0.004) li.push(['Price', `Customers pay ${F.money(n.price, true)} instead of ${F.money(o.price, true)}${PQ.num(state.lab.sim.discountPct) > 0 ? ` (after a ${F.pct(PQ.num(state.lab.sim.discountPct), 0)} discount)` : ''}. Fees change from ${F.money(o.fees)} to ${F.money(n.fees)} per sale.`]);
  if (Math.abs(n.variableCost - o.variableCost) > 0.004) li.push(['Costs', `Variable cost per unit moves from ${F.money(o.variableCost)} to ${F.money(n.variableCost)}.`]);
  if (Math.abs(n.contribution - o.contribution) > 0.004) li.push(['Per sale', `Each sale now contributes ${F.money(n.contribution)} instead of ${F.money(o.contribution)}: ${ex.marginEffect >= 0 ? '+' : '−'}${F.whole(Math.abs(ex.marginEffect))} a month at your original ${F.units(o.volume)} units.`]);
  if (Math.abs(n.volume - o.volume) > 0.004) li.push(['Volume', `Selling ${F.units(n.volume)} instead of ${F.units(o.volume)} units ${ex.volumeEffect >= 0 ? 'adds' : 'removes'} ${F.whole(Math.abs(ex.volumeEffect))} (${F.units(Math.abs(n.volume - o.volume))} × ${F.money(n.contribution)}).`]);
  if (Math.abs(ex.fixedEffect) > 0.004) li.push(['Fixed', `Fixed expenses ${ex.fixedEffect < 0 ? 'rise' : 'fall'} by ${F.money(Math.abs(ex.fixedEffect))} a month.`]);
  if (n.contribution <= 0) li.push(['Warning', 'Each sale no longer covers its own variable costs and fees, so selling more increases the loss and there is no break-even point.']);
  if (li.length) li.push(['Overall', `Monthly profit ${ex.total >= 0 ? 'rises' : 'falls'} by ${F.whole(Math.abs(ex.total))}, from ${F.whole(o.profit)} to ${F.whole(n.profit)}.`]);
  $('#changes').innerHTML = li.length ? li.map(([k, t]) => `<li><b>${k}</b><span>${t}</span></li>`).join('') : '<li><span class="muted">No changes yet. Move a lever or choose a scenario to see what changes and why.</span></li>';
  renderGoal(); renderSaved();
}
function renderGoal() {
  if (!lastLab) return;
  const goal = PQ.num(state.lab.goal), { p, start } = lastLab;
  if (!(goal > 0)) { $('#goalOut').innerHTML = '<p class="muted" style="margin:0;font-size:13.5px">Enter a monthly income to see the price or volume needed.</p>'; return; }
  const a = PQ.applyScenario(p, start, state.lab.sim);
  const charged = PQ.priceForIncome(a.product, goal);
  const disc = PQ.num(a.discountPct) / 100;
  const list = charged === null || disc >= 1 ? null : charged / (1 - disc);
  const units = PQ.unitsForIncome(a.product, a.price, goal, { discountPct: a.discountPct });
  $('#goalOut').innerHTML = `<div class="kv"><span>Price needed at ${F.units(a.product.volume)} units</span><b>${list === null ? '—' : F.money(list, true)}</b></div><div class="kv"><span>Units needed at ${F.money(a.price, true)}</span><b>${units === null ? 'Not reachable' : F.units(units)}</b></div>${list !== null ? `<button class="btn sm" style="margin-top:10px" data-act="apply-goal">Apply the price needed</button>` : ''}`;
}
function labKey() { return state.lab.src; }
function renderSaved() {
  const list = state.lab.saved[labKey()] || [];
  $('#savedChips').innerHTML = list.length ? list.map((s, i) => `<span class="chip" style="display:inline-flex;align-items:center;gap:6px;cursor:default"><button class="btn ghost sm" style="min-height:30px;padding:0 4px" data-act="lab-load" data-i="${i}">${esc(s.name)}</button><button class="btn ghost sm" style="min-height:30px;padding:0 6px" data-act="lab-del" data-i="${i}" aria-label="Remove ${esc(s.name)}">×</button></span>`).join('') : '<span class="muted" style="font-size:13.5px">No saved scenarios yet.</span>';
  const { p, start } = lastLab;
  const cols = [['Original', PQ.runScenario(p, start, {})], ['Current scenario', PQ.runScenario(p, start, state.lab.sim)], ...list.map((s) => [s.name, PQ.runScenario(p, start, s.sim)])];
  const ms = cols.map(([l, r]) => [l, scenarioMetrics(r)]);
  chart('cLab', { type: 'bar', data: { labels: ['Revenue', 'Total costs', 'Profit'], datasets: ms.map(([l, m], i) => ({ label: l, data: [m.revenue, m.totalCosts, m.profit], backgroundColor: [C.mist, C.forest, C.sage, '#B9B4A3', '#4F8467', '#C9D6C6', C.ink][i % 7], borderRadius: 5, maxBarThickness: 30 })) },
    options: { animation: { duration: 250 }, scales: { y: yMoney(), x: { grid: { display: false } } }, plugins: { legend, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${F.money(c.raw)}` } } } } });
  const rows = [['Price customers pay', (m) => F.money(m.price, true)], ['Units sold', (m) => F.units(m.volume)], ['Revenue', (m) => F.whole(m.revenue)], ['Total costs', (m) => F.whole(m.totalCosts)], ['Profit (monthly income)', (m) => F.whole(m.profit)], ['Profit margin', (m) => F.pct(m.margin)], ['Break-even units', (m) => (m.be === null ? '—' : F.units(m.be))]];
  $('#labTable').innerHTML = `<table><thead><tr><th>Metric</th>${ms.map(([l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${rows.map(([l, f]) => `<tr><td>${l}</td>${ms.map(([, m]) => `<td>${f(m)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function preset(k) {
  const { p } = labProduct(); const start = PQ.priceInUse(p).price;
  const base = { ...PQ.SIM_DEFAULT };
  if (k === 'p10') state.lab.sim = { ...base, pricePct: 10 };
  if (k === 'm15') state.lab.sim = { ...base, materialsPct: 15 };
  if (k === 'd20') state.lab.sim = { ...base, discountPct: 20 };
  if (k === 'v500') state.lab.sim = { ...base, volume: 500 };
  if (k === 'prem') state.lab.sim = { ...base, pricePct: PQ.num(p.premiumUplift) || 25 };
  if (k === 'inc') {
    state.lab.goal = '100000';
    const need = PQ.priceForIncome(p, 100000);
    state.lab.sim = { ...base, pricePct: need === null ? 0 : (need / start - 1) * 100 }; // exact, not rounded
  }
  save(); renderLab();
}

/* ---------------- products ---------------- */
let search = '';
function renderProducts() {
  const q = search.trim().toLowerCase();
  state.selected = (state.selected || []).filter((id) => state.products.some((p) => p.id === id));
  const list = state.products.filter((p) => !q || p.name.toLowerCase().includes(q)).map(analyse);
  $('#pCount').textContent = `${state.products.length} saved`;
  $('#cmpBtn').disabled = state.selected.length < 2;
  $('#cmpBtn').textContent = state.selected.length >= 2 ? `Compare ${state.selected.length}` : 'Compare selected';
  if (!state.products.length) { $('#pGrid').innerHTML = `<div class="card empty" style="grid-column:1/-1"><svg><use href="#i-box"/></svg><h3>No saved analyses yet</h3><p>Price a product in the Price Intelligence Engine and save it. It will appear here, ready to compare and revisit.</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn primary" data-act="new">New analysis</button><button class="btn" data-act="sample">Try a sample product</button></div></div>`; $('#cmpCard').hidden = true; return; }
  if (!list.length) { $('#pGrid').innerHTML = `<div class="card empty" style="grid-column:1/-1"><h3>No matches</h3><p>No product names contain “${esc(search)}”.</p></div>`; return; }
  $('#pGrid').innerHTML = list.map(({ p, use, rec, at }) => {
    const flags = [];
    if (at && at.net < 0) flags.push('<span class="pill bad">Loss-making</span>');
    else if (at && at.netMargin < PQ.num(p.targetMargin) - 1e-6) flags.push('<span class="pill warn">Below target</span>');
    if (use.source === 'current' && rec.recommended && use.price < rec.recommended.price - 0.005) flags.push('<span class="pill warn">Needs repricing</span>');
    if (!at) flags.push('<span class="pill info">Incomplete</span>');
    if (p.migrated) flags.push('<span class="pill info">Imported</span>');
    return `<article class="card pc"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><h3>${esc(p.name)}</h3><label class="sel"><input type="checkbox" data-sel="${esc(p.id)}" ${state.selected.includes(p.id) ? 'checked' : ''}>Compare</label></div>
      <div class="price">${F.money(use.price, true)} <small>${use.source === 'current' ? 'current price' : use.source === 'recommended' ? 'recommended' : ''}</small></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${flags.join('')}</div>
      <div class="stats"><div>Cost per unit<b>${F.money(at?.unitCost)}</b></div><div>Net margin<b class="${at && at.netMargin < 0 ? 'neg' : ''}">${F.pct(at?.netMargin)}</b></div><div>Monthly profit<b class="${at && at.profit < 0 ? 'neg' : ''}">${F.whole(at?.profit)}</b></div><div>Recommended<b>${F.money(rec.recommended?.price, true)}</b></div></div>
      <span class="muted" style="font-size:12px">Updated ${new Date(p.updatedAt || p.createdAt || Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} · ${(p.history || []).length} saved calculation${(p.history || []).length === 1 ? '' : 's'}</span>
      <div class="acts"><button class="btn sm primary" data-act="open" data-id="${esc(p.id)}">Open</button><button class="btn sm" data-act="lab-for" data-id="${esc(p.id)}">What-if</button><button class="btn sm ghost" data-act="history" data-id="${esc(p.id)}">History</button><button class="btn sm ghost" data-act="dup" data-id="${esc(p.id)}">Duplicate</button><button class="btn sm ghost danger" data-act="del" data-id="${esc(p.id)}">Delete</button></div></article>`;
  }).join('');
  if (!$('#cmpCard').hidden) renderCompare();
}
$('#pSearch').addEventListener('input', (e) => { search = e.target.value; renderProducts(); });
$('#pGrid').addEventListener('change', (e) => { const id = e.target.dataset.sel; if (!id) return; state.selected = e.target.checked ? [...new Set([...state.selected, id])] : state.selected.filter((x) => x !== id); save(); $('#cmpBtn').disabled = state.selected.length < 2; $('#cmpBtn').textContent = state.selected.length >= 2 ? `Compare ${state.selected.length}` : 'Compare selected'; });
function renderCompare() {
  const rows = state.products.filter((p) => state.selected.includes(p.id)).map(analyse);
  if (rows.length < 2) { $('#cmpCard').hidden = true; return; }
  const M = [
    ['Price in use', (x) => x.use.price, (v) => F.money(v, true), 0], ['Cost per unit', (x) => x.at?.unitCost, F.money, -1], ['Profit per unit', (x) => x.at?.net, F.money, 1],
    ['Gross margin', (x) => x.at?.grossMargin, (v) => F.pct(v), 1], ['Contribution margin', (x) => x.at?.contributionMargin, (v) => F.pct(v), 1], ['Net margin', (x) => x.at?.netMargin, (v) => F.pct(v), 1],
    ['Markup', (x) => x.at?.markup, (v) => F.pct(v), 1], ['Monthly sales', (x) => x.at?.volume, F.units, 0], ['Monthly revenue', (x) => x.at?.revenue, F.whole, 1], ['Monthly profit', (x) => x.at?.profit, F.whole, 1],
    ['Break-even units', (x) => x.at?.breakEvenUnitsRounded, (v) => (v === null || v === undefined ? '—' : F.units(v)), -1],
    ['Minimum viable', (x) => x.rec.minimum?.price, (v) => F.money(v, true), 0], ['Recommended', (x) => x.rec.recommended?.price, (v) => F.money(v, true), 0], ['Premium', (x) => x.rec.premium?.price, (v) => F.money(v, true), 0]
  ];
  $('#cmpCard').hidden = false;
  $('#cmpCard').innerHTML = `<div class="head"><div><h2>Comparing ${rows.length} products</h2><p class="sub">The best value in each row is highlighted.</p></div><button class="btn sm" data-act="cmp-close">Close</button></div><div class="scroll"><table><thead><tr><th>Metric</th>${rows.map((x) => `<th>${esc(x.p.name)}</th>`).join('')}</tr></thead><tbody>${M.map(([l, g, f, dir]) => { const v = rows.map(g); const nums = v.filter((y) => typeof y === 'number' && Number.isFinite(y)); const best = dir && nums.length > 1 ? (dir > 0 ? Math.max(...nums) : Math.min(...nums)) : null; return `<tr><td>${l}</td>${v.map((y) => `<td${best !== null && y === best ? ' style="color:var(--good);font-weight:700"' : ''}>${f(y)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
  $('#cmpCard').scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
}
function showHistory(id) {
  const p = state.products.find((x) => x.id === id); if (!p) return;
  const h = p.history || [];
  $('#histTitle').textContent = `Saved calculations · ${p.name}`;
  $('#histBody').innerHTML = h.length ? `<div class="scroll"><table><thead><tr><th>Saved</th><th>Price in use</th><th>Minimum</th><th>Recommended</th><th>Premium</th><th>Net margin</th><th>Monthly profit</th></tr></thead><tbody>${h.map((s) => `<tr><td>${new Date(s.ts).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${F.money(s.priceInUse, true)} <span class="muted" style="font-size:11.5px">${s.source === 'current' ? 'current' : 'rec.'}</span></td><td>${F.money(s.minimum, true)}</td><td>${F.money(s.recommended, true)}</td><td>${F.money(s.premium, true)}</td><td>${F.pct(s.netMargin)}</td><td>${F.whole(s.profit)}</td></tr>`).join('')}</tbody></table></div><p class="note">Each save keeps a snapshot, so you can see how your pricing changed over time (up to 25).</p>` : '<p class="muted">No saved calculations yet. Each time you save this product in the engine, a snapshot is kept here.</p>';
  $('#histDlg').showModal();
}

/* ---------------- break-even ---------------- */
function beSources() { return [['manual', 'My own figures'], ...state.products.filter((p) => PQ.priceInUse(p).price !== null).map((p) => [p.id, p.name])]; }
function beFrom(id) {
  const p = state.products.find((x) => x.id === id); if (!p) return null;
  const b = PQ.base(p), price = PQ.priceInUse(p).price;
  return { price: PQ.r2(price), fee: PQ.r2(b.f * 100), vc: PQ.r2(b.v), fixed: PQ.r2(b.F), vol: b.Q };
}
function renderBE() {
  const src = beSources();
  if (!src.some(([k]) => k === state.be.src)) state.be.src = src.length > 1 ? src[1][0] : 'manual';
  $('#beSrc').innerHTML = src.map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join(''); $('#beSrc').value = state.be.src;
  const v = state.be.src === 'manual' ? state.be.manual : beFrom(state.be.src);
  $('#be_price').value = v.price; $('#be_fee').value = v.fee; $('#be_vc').value = v.vc; $('#be_fixed').value = v.fixed; $('#be_vol').value = v.vol;
  renderBEResults();
}
function readBE() {
  const g = (id) => $('#be_' + id).value;
  const e = { price: PQ.check(g('price'), 'Selling price', { required: true, positive: true }), fee: PQ.check(g('fee'), 'Fees', { below: 100 }), vc: PQ.check(g('vc'), 'Variable cost', { required: true }), fixed: PQ.check(g('fixed'), 'Fixed costs', { required: true }), vol: PQ.check(g('vol'), 'Expected sales', { integer: true }) };
  Object.entries(e).forEach(([k, m]) => { $('#be_' + k + 'E').textContent = m || ''; $('#be_' + k).classList.toggle('bad', !!m); });
  return { ok: !Object.values(e).some(Boolean), price: PQ.num(g('price')), fee: PQ.num(g('fee')), vc: PQ.num(g('vc')), fixed: PQ.num(g('fixed')), vol: PQ.num(g('vol')) };
}
function renderBEResults() {
  const x = readBE();
  if (!x.ok) { $('#beBanner').innerHTML = '<div class="banner warn"><div><strong>Enter a selling price, variable cost and fixed costs</strong>Use 0 where something does not apply.</div></div>'; $('#beStats').innerHTML = ''; $('#beTable').innerHTML = ''; chart('cBE', { type: 'line', data: { datasets: [] } }); $('#beSub').textContent = ''; return; }
  const p = { costs: { other: x.vc }, paymentFeePct: x.fee, commissionPct: 0, fixedMonthly: x.fixed, volume: x.vol };
  const at = PQ.atPrice(p, x.price);
  const be = at.breakEvenUnits;
  $('#beSub').textContent = state.be.src === 'manual' ? 'Your own figures, per month.' : `${(state.products.find((q) => q.id === state.be.src) || {}).name}, per month.`;
  let bn;
  if (at.contribution <= 0) bn = ['bad', 'No break-even point', `After fees each sale brings in ${F.money(x.price - at.fees)}, which does not cover the ${F.money(x.vc)} variable cost. Selling more only increases the loss.`];
  else if (x.vol > 0) bn = at.profit >= 0 ? ['good', `Profitable at ${F.units(x.vol)} units: ${F.whole(at.profit)} a month`, `You pass break-even after ${F.units(at.breakEvenUnitsRounded)} units, ${F.units(x.vol - be)} units of headroom.`] : ['bad', `Loss of ${F.whole(-at.profit)} a month at ${F.units(x.vol)} units`, `You need ${F.units(at.breakEvenUnitsRounded)} units to break even, ${F.units(be - x.vol)} more than expected.`];
  else bn = ['good', `Break-even at ${F.units(at.breakEvenUnitsRounded)} units a month`, 'Enter expected sales to see your projected profit.'];
  $('#beBanner').innerHTML = `<div class="banner ${bn[0]}"><span class="pill ${bn[0]}">${bn[0] === 'good' ? '↑' : '↓'}</span><div><strong>${esc(bn[1])}</strong>${esc(bn[2])}</div></div>`;
  const cell = (l, v, s, t) => `<div><span>${l} ${t ? tip(t) : ''}</span><b>${v}</b><small>${s}</small></div>`;
  $('#beStats').innerHTML = [
    cell('Fixed costs', F.money(x.fixed), 'per month', ''), cell('Variable cost', F.money(x.vc + at.fees), `per unit incl. ${F.money(at.fees)} fees`, ''),
    cell('Contribution per unit', `<span class="${at.contribution < 0 ? 'neg' : ''}">${F.money(at.contribution)}</span>`, `${F.pct(at.contributionMargin)} of price`, 'cm'),
    cell('Break-even units', at.breakEvenUnitsRounded === null ? '—' : F.units(at.breakEvenUnitsRounded), be === null ? 'not reachable' : `exactly ${PQ.r2(be)}, rounded up`, 'be'),
    cell('Break-even revenue', F.money(at.breakEvenRevenue), 'per month', '')
  ].join('');
  // chart
  const maxQ = Math.max((be || 0) * 1.8, x.vol * 1.3, 10), pts = 61, step = maxQ / (pts - 1);
  const ser = Array.from({ length: pts }, (_, i) => { const q = i * step; return { q, r: x.price * q, c: x.fixed + (x.vc + at.fees) * q }; });
  const sl = $('#beTest'); sl.max = Math.ceil(maxQ);
  if (state.be.test === null || state.be.test > maxQ) state.be.test = Math.round(x.vol || be || maxQ / 2);
  sl.value = state.be.test;
  const tq = Number(sl.value), tp = x.price * tq - (x.fixed + (x.vc + at.fees) * tq);
  $('#beTestOut').innerHTML = `${F.units(tq)} units → <b class="${tp < 0 ? 'neg' : 'pos'}">${tp < 0 ? 'loss' : 'profit'} ${F.money(Math.abs(tp))}</b>`;
  const ds = [
    { label: 'Revenue', data: ser.map((s) => ({ x: s.q, y: s.r })), borderColor: C.forest, borderWidth: 2.5, pointRadius: 0, fill: { target: 1, above: 'rgba(46,106,78,.14)', below: 'rgba(164,71,59,.12)' } },
    { label: 'Total cost', data: ser.map((s) => ({ x: s.q, y: s.c })), borderColor: C.ink, borderWidth: 2, pointRadius: 0 },
    { label: 'Fixed costs', data: ser.map((s) => ({ x: s.q, y: x.fixed })), borderColor: C.sage, borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0 }
  ];
  if (be !== null) ds.push({ type: 'scatter', label: 'Break-even', data: [{ x: be, y: at.breakEvenRevenue }], pointRadius: 8, backgroundColor: C.paper, borderColor: C.forest, borderWidth: 3 });
  ds.push({ type: 'scatter', label: 'Tested volume', data: [{ x: tq, y: x.price * tq }, { x: tq, y: x.fixed + (x.vc + at.fees) * tq }], showLine: true, borderColor: tp < 0 ? C.neg : C.forest2, borderDash: [3, 3], borderWidth: 2, pointRadius: 4, backgroundColor: tp < 0 ? C.neg : C.forest2 });
  chart('cBE', { type: 'line', data: { datasets: ds }, options: { animation: { duration: 0 }, interaction: { mode: 'nearest', axis: 'x', intersect: false }, scales: { x: { type: 'linear', min: 0, max: maxQ, title: { display: true, text: 'Units sold per month' }, ticks: { callback: (v) => F.units(v) }, grid: { display: false } }, y: yMoney({ min: 0 }) }, plugins: { legend, tooltip: { callbacks: { title: (i) => F.units(i[0].raw.x) + ' units', label: (c) => ` ${c.dataset.label}: ${F.money(c.raw.y)}` } } } } });
  // table
  const qs = new Set(); const ref = be || x.vol || 100;
  [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].forEach((f) => qs.add(f === 1 && be ? Math.ceil(be - 1e-9) : Math.round(ref * f)));
  if (x.vol > 0) qs.add(Math.round(x.vol));
  $('#beTable').innerHTML = `<table><thead><tr><th>Units</th><th>Revenue</th><th>Total costs</th><th>Profit / loss</th></tr></thead><tbody>${[...qs].sort((a, b) => a - b).map((q) => { const r = x.price * q, c = x.fixed + (x.vc + at.fees) * q, pr = r - c; const isBE = be && q === Math.ceil(be - 1e-9), isV = q === Math.round(x.vol) && x.vol > 0; const hl = isBE || isV ? ' class="hl"' : ''; return `<tr><td${hl}>${F.units(q)} ${isBE ? '<span class="pill good">Break-even</span>' : ''}${isV ? '<span class="pill info">Expected</span>' : ''}</td><td${hl}>${F.money(r)}</td><td${hl}>${F.money(c)}</td><td${hl}><b class="${pr < -0.004 ? 'neg' : pr > 0.004 ? 'pos' : ''}">${F.money(pr)}</b></td></tr>`; }).join('')}</tbody></table>`;
}
['price', 'fee', 'vc', 'fixed', 'vol'].forEach((k) => $('#be_' + k).addEventListener('input', () => {
  if (state.be.src !== 'manual') { state.be.src = 'manual'; $('#beSrc').value = 'manual'; }
  state.be.manual = { price: $('#be_price').value, fee: $('#be_fee').value, vc: $('#be_vc').value, fixed: $('#be_fixed').value, vol: $('#be_vol').value };
  state.be.test = null; saveSoon(); renderBEResults();
}));
$('#beSrc').addEventListener('change', (e) => { state.be.src = e.target.value; state.be.test = null; save(); renderBE(); });
$('#beTest').addEventListener('input', (e) => { state.be.test = Number(e.target.value); renderBEResults(); });

/* ---------------- insights ---------------- */
function renderInsights() {
  const opts = [['all', 'All saved products'], ['draft', 'Current analysis in the engine'], ...state.products.map((p) => [p.id, p.name])];
  if (!opts.some(([k]) => k === state.ins)) state.ins = 'all';
  $('#insSrc').innerHTML = opts.map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join(''); $('#insSrc').value = state.ins;
  let items = [];
  if (state.ins === 'all') state.products.forEach((p) => PQ.insights(p, F).forEach((i) => items.push({ ...i, who: p.name })));
  else if (state.ins === 'draft') items = PQ.insights(draftToProduct(d()), F).map((i) => ({ ...i, who: d().name || 'Current analysis' }));
  else { const p = state.products.find((x) => x.id === state.ins); items = PQ.insights(p, F).map((i) => ({ ...i, who: p.name })); }
  const order = { bad: 0, warn: 1, good: 2, info: 3 }, ic = { bad: '!', warn: '△', good: '↑', info: 'i' };
  $('#insList').innerHTML = items.length ? items.sort((a, b) => order[a.tone] - order[b.tone]).map((i) => `<article class="card ins ${i.tone}"><span class="ic">${ic[i.tone]}</span><div><div class="who">${esc(i.who).toUpperCase()}</div><h3>${esc(i.title)}</h3><p>${esc(i.body)}</p></div></article>`).join('')
    : `<div class="card empty" style="grid-column:1/-1"><svg><use href="#i-bulb"/></svg><h3>No insights yet</h3><p>Save a pricing analysis and PRETIQRA will explain what the numbers mean.</p><button class="btn primary" data-act="new">New analysis</button></div>`;
}
$('#insSrc').addEventListener('change', (e) => { state.ins = e.target.value; save(); renderInsights(); });

/* ---------------- exports & print ---------------- */
const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
function download(name, text) {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); toast('Downloaded ' + name); }
  catch (e) { toast('Your browser blocked the download.'); }
}
function csvProducts() {
  if (!state.products.length) { toast('No saved products to export yet'); return; }
  const head = ['Product', ...PQ.COSTS.map((k) => k.label + ' per unit'), 'Payment fee %', 'Commission %', 'Monthly fixed expenses', 'Expected monthly sales', 'Fixed share per unit', 'True cost per unit (before fees)', 'Target net margin %', 'Monthly income goal', 'Current price', 'Minimum viable price', 'Recommended price', 'Premium price', 'Price in use', 'All-in cost per unit', 'Profit per unit', 'Gross margin %', 'Contribution margin %', 'Net margin %', 'Markup %', 'Monthly revenue', 'Monthly total costs', 'Monthly profit', 'Break-even units', 'Break-even revenue', 'Competitor prices', `Currency`];
  const rows = state.products.map((p) => { const { use, rec, at } = analyse(p), b = rec.base; return [p.name, ...PQ.COSTS.map((k) => PQ.num(p.costs[k.key])), PQ.num(p.paymentFeePct), PQ.num(p.commissionPct), PQ.num(p.fixedMonthly), PQ.num(p.volume), b.a, b.a === null ? null : b.v + b.a, PQ.num(p.targetMargin), p.incomeGoal, p.currentPrice, rec.minimum?.price, rec.recommended?.price, rec.premium?.price, use.price, at?.unitCost, at?.net, at?.grossMargin, at?.contributionMargin, at?.netMargin, at?.markup, at?.revenue, at?.totalCosts, at?.profit, at?.breakEvenUnitsRounded, at?.breakEvenRevenue, (p.competitors || []).join(' | '), F.code]; });
  download(`pretiqra-products-${today()}.csv`, PQ.toCSV([head, ...rows]));
}
function csvLab() {
  if (!lastLab) { const { p } = labProduct(); const s = PQ.priceInUse(p).price; if (s === null) { toast('Open a product in the What-if Lab first'); return; } lastLab = { p, name: labProduct().name, start: s }; }
  const { p, name, start } = lastLab;
  const list = [['Original', {}], ['Current scenario', state.lab.sim], ...(state.lab.saved[labKey()] || []).map((s) => [s.name, s.sim])];
  const head = ['Scenario', 'Price change %', 'Material change %', 'Production change %', 'Marketing change %', 'Discount %', 'Fixed change %', 'Units sold', 'Price customers pay', 'Revenue', 'Total costs', 'Profit', 'Profit margin %', 'Break-even units'];
  const rows = list.map(([l, s]) => { const r = PQ.runScenario(p, start, s), m = scenarioMetrics(r), x = { ...PQ.SIM_DEFAULT, ...s }; return [l, PQ.num(x.pricePct), PQ.num(x.materialsPct), PQ.num(x.productionPct), PQ.num(x.marketingPct), PQ.num(x.discountPct), PQ.num(x.fixedPct), r.volume, r.price, m.revenue, m.totalCosts, m.profit, m.margin, m.be]; });
  download(`pretiqra-scenarios-${today()}.csv`, PQ.toCSV([[`Product: ${name}`, `Starting price: ${PQ.r2(start)} ${F.code}`], head, ...rows]));
}
function reportBlock(p, title) {
  const rec = PQ.recommend(p), b = rec.base;
  const row = (l, r) => `<tr><td>${l}</td><td>${F.money(r?.price, true)}</td><td>${F.money(r?.unitCost)}</td><td>${F.money(r?.net)}</td><td>${F.pct(r?.grossMargin)}</td><td>${F.pct(r?.netMargin)}</td><td>${F.whole(r?.revenue)}</td><td>${F.whole(r?.profit)}</td></tr>`;
  return `<div class="blk"><h2>${esc(title)}</h2>
    <p>Variable cost ${F.money(b.v)} per unit (${PQ.COSTS.filter((k) => PQ.num(p.costs[k.key]) > 0).map((k) => `${k.label} ${F.money(PQ.num(p.costs[k.key]))}`).join(', ') || 'none'}). Fees ${F.pct(b.f * 100, 2)} of price. Fixed ${F.money(b.F)}/month over ${F.units(b.Q)} units = ${F.money(b.a)} per unit. Target net margin ${F.pct(PQ.num(p.targetMargin), 1)}${PQ.num(p.incomeGoal) > 0 ? `; income goal ${F.money(PQ.num(p.incomeGoal))}/month` : ''}.</p>
    <table><thead><tr><th>Price</th><th>Selling price</th><th>Cost/unit</th><th>Profit/unit</th><th>Gross margin</th><th>Net margin</th><th>Monthly revenue</th><th>Monthly profit</th></tr></thead><tbody>${row('Minimum viable', rec.minimum)}${row('Recommended', rec.recommended)}${row('Premium scenario', rec.premium)}${rec.current ? row('Current price', { price: rec.current.price, ...rec.current }) : ''}</tbody></table>
    ${rec.recommended ? `<p>Recommended price = ${rec.basis === 'income' ? 'the price that reaches the monthly income goal' : `(variable cost + fixed share) ÷ (1 − target margin − fees) = ${F.money(b.v + b.a)} ÷ ${PQ.r2(1 - PQ.num(p.targetMargin) / 100 - b.f)}`}. Break-even at this price: ${F.units(rec.recommended.breakEvenUnitsRounded)} units a month.</p>` : ''}</div>`;
}
function printReport(list, heading) {
  $('#printArea').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #173F32;padding-bottom:10px"><div><h1>${esc(heading)}</h1><div style="color:#5F665F">Prepared with PRETIQRA · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })} · ${F.code}</div></div><div style="font:800 18px Manrope,sans-serif;letter-spacing:.14em;color:#173F32">PRETIQRA</div></div>${list.map(([p, t]) => reportBlock(p, t)).join('')}<p style="margin-top:24px;color:#5F665F;font-size:11px">Calculations on the figures entered. Monthly projections assume the expected sales volume; the premium scenario assumes the same volume. Not a forecast of demand or financial advice.</p>`;
  try { window.print(); } catch (e) { toast('Printing is blocked here. Open the site in its own browser tab.'); }
}

/* ---------------- actions ---------------- */
const actions = {
  'nav-open': () => document.body.classList.add('nav-open'),
  'nav-close': () => document.body.classList.remove('nav-open'),
  new: () => openDraft(null),
  open: (b) => openDraft(b.dataset.id),
  dup: (b) => {
    const p = state.products.find((x) => x.id === b.dataset.id); if (!p) return;
    let name = p.name + ' (copy)', i = 2; while (state.products.some((x) => x.name === name)) name = `${p.name} (copy ${i++})`;
    state.products.push({ ...clone(p), id: uid(), name, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), history: [] });
    save(); renderProducts(); toast('Product duplicated');
  },
  del: async (b) => {
    const p = state.products.find((x) => x.id === b.dataset.id); if (!p) return;
    if (!(await confirmDlg(`Delete ${p.name}?`, 'The analysis and its saved calculations will be removed from this browser. This cannot be undone.', 'Delete', true))) return;
    state.products = state.products.filter((x) => x.id !== p.id);
    if (state.draftOf === p.id) { state.draftOf = null; state.dirty = true; }
    delete state.lab.saved[p.id]; save(); renderProducts(); toast('Product deleted');
  },
  history: (b) => showHistory(b.dataset.id),
  'close-dlg': () => $('#histDlg').close(),
  compare: () => renderCompare(),
  'cmp-close': () => { state.selected = []; $('#cmpCard').hidden = true; save(); renderProducts(); },
  save: () => saveDraft(),
  'use-price': (b) => { d().currentPrice = String(b.dataset.price); $('#e_currentPrice').value = d().currentPrice; markDirty(); renderResult(); toast(`Current price set to ${F.money(Number(b.dataset.price), true)}`); },
  'print-draft': () => { const p = draftToProduct(d()); if (!PQ.recommend(p).recommended) { toast('Complete the analysis first'); return; } printReport([[p, p.name || 'Pricing analysis']], `Pricing analysis: ${p.name || 'Untitled product'}`); },
  'print-all': () => { if (!state.products.length) { toast('Save a product first'); return; } printReport(state.products.map((p) => [p, p.name]), 'Pricing report'); },
  'lab-draft': () => { state.lab.src = 'draft'; state.lab.sim = { ...PQ.SIM_DEFAULT }; save(); location.hash = '#lab'; },
  'lab-for': (b) => { state.lab.src = b.dataset.id; state.lab.sim = { ...PQ.SIM_DEFAULT }; save(); location.hash = '#lab'; },
  'lab-reset': () => { state.lab.sim = { ...PQ.SIM_DEFAULT }; save(); renderLab(); toast('Scenario reset'); },
  preset: (b) => preset(b.dataset.k),
  'apply-goal': () => {
    const { p, start } = lastLab; const a = PQ.applyScenario(p, start, state.lab.sim);
    const charged = PQ.priceForIncome(a.product, PQ.num(state.lab.goal)); if (charged === null) return;
    const list = charged / (1 - PQ.num(a.discountPct) / 100);
    setLever('pricePct', (list / start - 1) * 100); toast('Price set to reach your income goal');
  },
  'lab-save': () => {
    const k = labKey(); const list = state.lab.saved[k] || (state.lab.saved[k] = []);
    if (list.length >= 5) { toast('Up to 5 saved scenarios. Remove one first.'); return; }
    const letter = 'ABCDEFGH'.split('').find((L) => !list.some((s) => s.name === 'Scenario ' + L));
    list.push({ name: 'Scenario ' + letter, sim: clone(state.lab.sim) }); save(); renderSaved(); toast(`Saved as Scenario ${letter}`);
  },
  'lab-load': (b) => { state.lab.sim = clone((state.lab.saved[labKey()] || [])[+b.dataset.i].sim); save(); renderLab(); },
  'lab-del': (b) => { (state.lab.saved[labKey()] || []).splice(+b.dataset.i, 1); save(); renderSaved(); },
  'lab-csv': () => csvLab(),
  'csv-products': () => csvProducts(),
  'ins-for': (b) => { state.ins = b.dataset.id; save(); },
  sample: () => {
    let name = SAMPLE.name, i = 2; while (state.products.some((x) => x.name === name)) name = `${SAMPLE.name} ${i++}`;
    const p = { ...clone(SAMPLE), name, id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const rec = PQ.recommend(p), at = PQ.atPrice(p, p.currentPrice);
    p.history = [{ ts: Date.now(), priceInUse: p.currentPrice, source: 'current', minimum: rec.minimum.price, recommended: rec.recommended.price, premium: rec.premium.price, netMargin: at.netMargin, profit: at.profit, unitCost: rec.base.v + rec.base.a }];
    state.products.push(p); save(); toast('Sample product added. It is labelled “(sample)”.');
    if (route() === 'lab') { state.lab.src = p.id; save(); }
    render();
  },
  clear: async () => {
    if (!(await confirmDlg('Clear all PRETIQRA data?', 'Every saved product, scenario and unsaved analysis will be removed from this browser. Export a CSV first if you want a copy.', 'Clear everything', true))) return;
    const cur = state.currency; state = baseState(); state.currency = cur;
    try { localStorage.removeItem('marginmate_products'); } catch (e) { /* ignore */ }
    save(); location.hash = '#dashboard'; render(); toast('All data cleared');
  }
};
document.addEventListener('click', (e) => {
  const t = e.target.closest('.tip'); if (t) { e.preventDefault(); tipFor === t ? hideTip() : showTip(t); return; }
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  if (b.tagName === 'A' && b.dataset.act === 'open') { e.preventDefault(); }
  const fn = actions[b.dataset.act]; if (fn) { if (b.tagName !== 'A' || b.dataset.act !== 'ins-for') e.preventDefault(); fn(b); if (b.dataset.act === 'ins-for') location.hash = '#insights'; }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { hideTip(); document.body.classList.remove('nav-open'); }
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && route() === 'engine') { e.preventDefault(); saveDraft(); }
});
$('#histDlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#currency').addEventListener('change', (e) => { state.currency = e.target.value; F = PQ.fmt(state.currency); save(); render(); toast(`Showing amounts in ${state.currency}. Figures are not converted.`); });
addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); F = PQ.fmt(state.currency); render(); } });

render();
requestAnimationFrame(() => setTimeout(() => $('#splash').classList.add('done'), 250));
})();
