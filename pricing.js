/*
 * PRETIQRA — pricing engine.
 * Pure functions, no DOM. Used by app.js in the browser (window.PQ) and by
 * tests/pricing.test.js in Node.
 *
 * Definitions (per unit, P = selling price actually charged):
 *   variable cost v      = materials + manufacturing + labour + packaging + shipping + marketing + other
 *   production cost      = materials + manufacturing + labour + packaging   (used for gross margin)
 *   percentage fees f    = payment processing % + platform commission %   (charged on the selling price)
 *   allocated fixed a    = monthly fixed expenses ÷ expected monthly units
 *   contribution         = P × (1 − f) − v
 *   net profit per unit  = contribution − a
 *   gross margin         = (P − production cost) ÷ P
 *   contribution margin  = contribution ÷ P
 *   net margin           = net profit per unit ÷ P
 *   markup               = net profit per unit ÷ all-in unit cost  (all-in = v + a + P × f)
 *   price for net margin m = (v + a) ÷ (1 − m − f)
 *   break-even units     = fixed ÷ (P × (1 − f) − v)
 * Fixed costs are counted once per month: they are never added to v.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PQ = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const num = (v) => {
    if (v === null || v === undefined || v === '') return 0;
    const n = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const has = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v));
  const r2 = (n) => (n === null || !Number.isFinite(n) ? n : Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100);
  const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);

  const COSTS = [
    { key: 'materials', label: 'Raw materials', production: true },
    { key: 'manufacturing', label: 'Manufacturing', production: true },
    { key: 'labour', label: 'Labour', production: true },
    { key: 'packaging', label: 'Packaging', production: true },
    { key: 'shipping', label: 'Shipping', production: false },
    { key: 'marketing', label: 'Marketing', production: false },
    { key: 'other', label: 'Other variable costs', production: false }
  ];
  const DEFAULTS = { targetMargin: 30, premiumUplift: 25, paymentFeePct: 0, commissionPct: 0, fixedMonthly: 0, volume: '', currentPrice: '', incomeGoal: '', competitors: [] };

  /** Cost structure of a product, independent of price. */
  function base(p) {
    const c = p.costs || {};
    const v = sum(COSTS, (k) => num(c[k.key]));
    const production = sum(COSTS.filter((k) => k.production), (k) => num(c[k.key]));
    const f = (num(p.paymentFeePct) + num(p.commissionPct)) / 100;
    const Q = Math.max(0, num(p.volume));
    const F = Math.max(0, num(p.fixedMonthly));
    const a = Q > 0 ? F / Q : (F > 0 ? null : 0);
    return { v, production, f, Q, F, a };
  }

  /** Everything about selling at price P (optionally after a discount). */
  function atPrice(p, price, opts) {
    const b = opts && opts.base ? opts.base : base(p);
    const disc = Math.min(100, Math.max(0, num(opts && opts.discountPct))) / 100;
    const list = num(price);
    const P = list * (1 - disc); // price actually charged
    const fees = P * b.f;
    const contribution = P - fees - b.v;
    const a = b.a === null ? 0 : b.a;
    const net = contribution - a;
    const allIn = b.v + a + fees;
    const revenue = P * b.Q;
    const totalCosts = (b.v + fees) * b.Q + b.F;
    const profit = revenue - totalCosts;
    const beUnits = contribution > 0 ? b.F / contribution : null;
    return {
      listPrice: list, price: P, discountPct: disc * 100, fees, feePct: b.f * 100,
      variableCost: b.v, productionCost: b.production, allocatedFixed: b.a, unitCost: allIn,
      contribution, net,
      grossMargin: P > 0 ? ((P - b.production) / P) * 100 : null,
      contributionMargin: P > 0 ? (contribution / P) * 100 : null,
      netMargin: P > 0 ? (net / P) * 100 : null,
      markup: allIn > 0 ? (net / allIn) * 100 : null,
      volume: b.Q, fixedMonthly: b.F,
      revenue, totalCosts, profit, // monthly; profit = monthly income before tax
      breakEvenUnits: beUnits, breakEvenUnitsRounded: beUnits === null ? null : Math.ceil(beUnits - 1e-9),
      breakEvenRevenue: beUnits === null ? null : beUnits * P
    };
  }

  /** Price that earns net margin m (%) after fees and allocated fixed costs. */
  function priceForMargin(p, marginPct, b0) {
    const b = b0 || base(p);
    if (b.a === null) return null;
    const d = 1 - num(marginPct) / 100 - b.f;
    if (d <= 1e-9) return null; // guards float error, e.g. 1 − 0.7 − 0.3
    const P = (b.v + b.a) / d;
    return P > 0 ? P : null;
  }
  /** Price that earns `income` per month at the expected volume. */
  function priceForIncome(p, income, b0) {
    const b = b0 || base(p);
    if (!(b.Q > 0) || b.f >= 1 - 1e-9) return null;
    const P = (b.v + (b.F + num(income)) / b.Q) / (1 - b.f);
    return P > 0 ? P : null;
  }
  /** Units needed to earn `income` per month at price P. */
  function unitsForIncome(p, price, income, opts) {
    const r = atPrice(p, price, opts);
    if (r.contribution <= 0) return null;
    return Math.ceil((r.fixedMonthly + num(income)) / r.contribution - 1e-9);
  }

  /**
   * Three recommendations:
   *  minimum     — lowest price that covers all costs at the expected volume (net profit 0)
   *  recommended — the higher of: target-margin price, income-goal price
   *  premium     — recommended × (1 + premium uplift); same volume assumed
   */
  function recommend(p) {
    const b = base(p);
    const issues = [];
    if (!(b.Q > 0)) issues.push('volume');
    if (b.f >= 1 - 1e-9) issues.push('fees');
    const minimum = priceForMargin(p, 0, b);
    const marginPrice = priceForMargin(p, p.targetMargin, b);
    if (marginPrice === null && b.Q > 0 && b.f < 1 - 1e-9) issues.push('margin');
    const incomePrice = has(p.incomeGoal) && num(p.incomeGoal) > 0 ? priceForIncome(p, p.incomeGoal, b) : null;
    let recommended = marginPrice, basis = 'margin';
    if (incomePrice !== null && (recommended === null || incomePrice > recommended)) { recommended = incomePrice; basis = 'income'; }
    const premium = recommended === null ? null : recommended * (1 + Math.max(0, num(p.premiumUplift)) / 100);
    const out = { base: b, issues, basis, marginPrice, incomePrice };
    out.minimum = minimum === null ? null : { price: r2(minimum), ...atPrice(p, r2(minimum), { base: b }) };
    out.recommended = recommended === null ? null : { price: r2(recommended), ...atPrice(p, r2(recommended), { base: b }) };
    out.premium = premium === null ? null : { price: r2(premium), ...atPrice(p, r2(premium), { base: b }) };
    out.current = has(p.currentPrice) && num(p.currentPrice) > 0 ? atPrice(p, num(p.currentPrice), { base: b }) : null;
    return out;
  }

  /** The price a saved product is "using": its current price, else the recommendation. */
  function priceInUse(p) {
    if (has(p.currentPrice) && num(p.currentPrice) > 0) return { price: num(p.currentPrice), source: 'current' };
    const r = recommend(p);
    return r.recommended ? { price: r.recommended.price, source: 'recommended' } : { price: null, source: 'none' };
  }

  /** Where a price sits against competitor prices the user entered. Nothing is invented. */
  function competitorPosition(price, competitors) {
    const list = (competitors || []).map(num).filter((x) => x > 0).sort((a, b) => a - b);
    if (!list.length || !(price > 0)) return null;
    const avg = sum(list) / list.length;
    const below = list.filter((x) => x < price - 1e-9).length;
    return {
      count: list.length, min: list[0], max: list[list.length - 1], avg,
      vsAvgPct: ((price - avg) / avg) * 100,
      cheaperThan: list.filter((x) => x > price + 1e-9).length,
      position: price < list[0] - 1e-9 ? 'below' : price > list[list.length - 1] + 1e-9 ? 'above' : 'within',
      rank: below + 1
    };
  }

  /* ---------------- What-if scenarios ---------------- */
  const SIM_DEFAULT = { pricePct: 0, materialsPct: 0, productionPct: 0, marketingPct: 0, fixedPct: 0, volume: null, discountPct: 0 };

  /** Applies scenario levers to a product and its starting price. */
  function applyScenario(p, startPrice, s) {
    const x = { ...SIM_DEFAULT, ...(s || {}) };
    const k = (pct) => Math.max(0, 1 + num(pct) / 100);
    const c = { ...(p.costs || {}) };
    c.materials = num(c.materials) * k(x.materialsPct);
    c.manufacturing = num(c.manufacturing) * k(x.productionPct);
    c.labour = num(c.labour) * k(x.productionPct);
    c.marketing = num(c.marketing) * k(x.marketingPct);
    const q = x.volume === null || x.volume === '' || x.volume === undefined ? num(p.volume) : Math.max(0, num(x.volume));
    const sp = { ...p, costs: c, fixedMonthly: num(p.fixedMonthly) * k(x.fixedPct), volume: q };
    return { product: sp, price: num(startPrice) * k(x.pricePct), discountPct: num(x.discountPct) };
  }
  function runScenario(p, startPrice, s) {
    const a = applyScenario(p, startPrice, s);
    return atPrice(a.product, a.price, { discountPct: a.discountPct });
  }
  /** Exact split of a profit change: margin effect + volume effect − fixed-cost effect. */
  function explainChange(o, n) {
    const marginEffect = (n.contribution - o.contribution) * o.volume;
    const volumeEffect = n.contribution * (n.volume - o.volume);
    const fixedEffect = -(n.fixedMonthly - o.fixedMonthly);
    return { marginEffect, volumeEffect, fixedEffect, total: n.profit - o.profit };
  }

  /* ---------------- Validation ---------------- */
  function check(raw, label, { min = 0, max = 1e12, required = false, integer = false, positive = false, below } = {}) {
    if (raw === '' || raw === null || raw === undefined) return required ? `${label} is required.` : null;
    const n = Number(String(raw).trim());
    if (!Number.isFinite(n)) return `${label} must be a number.`;
    if (n < min) return min === 0 ? `${label} cannot be negative.` : `${label} must be at least ${min}.`;
    if (positive && n <= 0) return `${label} must be more than 0.`;
    if (below !== undefined && n >= below) return `${label} must be below ${below}.`;
    if (n > max) return `${label} is too large.`;
    if (integer && !Number.isInteger(n)) return `${label} must be a whole number.`;
    return null;
  }
  function validate(p) {
    const e = {};
    if (!p.name || !String(p.name).trim()) e.name = 'Give the product a name.';
    COSTS.forEach((k) => { const m = check((p.costs || {})[k.key], k.label); if (m) e['cost_' + k.key] = m; });
    const fp = check(p.paymentFeePct, 'Payment fee', { max: 100 }); if (fp) e.paymentFeePct = fp;
    const cp = check(p.commissionPct, 'Commission', { max: 100 }); if (cp) e.commissionPct = cp;
    if (!e.paymentFeePct && !e.commissionPct && num(p.paymentFeePct) + num(p.commissionPct) >= 100) e.commissionPct = 'Fees together must be below 100%.';
    const fx = check(p.fixedMonthly, 'Monthly fixed expenses'); if (fx) e.fixedMonthly = fx;
    const v = check(p.volume, 'Expected monthly sales', { required: true, integer: true, positive: true }); if (v) e.volume = v;
    const cu = check(p.currentPrice, 'Current price', { positive: true }); if (cu) e.currentPrice = cu;
    const tm = check(p.targetMargin, 'Target margin', { required: true, below: 100 }); if (tm) e.targetMargin = tm;
    const ig = check(p.incomeGoal, 'Monthly income goal'); if (ig) e.incomeGoal = ig;
    const pu = check(p.premiumUplift, 'Premium uplift', { max: 500 }); if (pu) e.premiumUplift = pu;
    if (!e.targetMargin && !e.paymentFeePct && !e.commissionPct && num(p.targetMargin) + num(p.paymentFeePct) + num(p.commissionPct) >= 100) e.targetMargin = 'Target margin plus fees must be below 100%, or no price can reach it.';
    if (!sum(COSTS, (k) => num((p.costs || {})[k.key])) && !num(p.fixedMonthly)) e.cost_materials = e.cost_materials || 'Enter at least one cost.';
    return e;
  }

  /* ---------------- Formatting ---------------- */
  const CURRENCIES = { INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'en-IE' };
  function fmt(code) {
    const c = CURRENCIES[code] ? code : 'INR', loc = CURRENCIES[c];
    const F0 = new Intl.NumberFormat(loc, { style: 'currency', currency: c, maximumFractionDigits: 0, minimumFractionDigits: 0 });
    const F2 = new Intl.NumberFormat(loc, { style: 'currency', currency: c, maximumFractionDigits: 2, minimumFractionDigits: 2 });
    const N0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
    const symbol = F0.formatToParts(1).find((x) => x.type === 'currency').value;
    const fix = (s) => s.replace('-', '−');
    const money = (n, force) => {
      if (n === null || n === undefined || !Number.isFinite(n)) return '—';
      const v = Math.round(n * 100) / 100;
      if (Math.abs(v) < 0.005) return F0.format(0);
      return fix((force || Math.abs(v - Math.round(v)) > 1e-9 ? F2 : F0).format(v));
    };
    const compact = (n) => {
      if (n === null || !Number.isFinite(n)) return '—';
      const a = Math.abs(n), s = n < 0 ? '−' : '', t = (x) => x.toFixed(2).replace(/\.?0+$/, '');
      if (c === 'INR') { if (a >= 1e7) return s + symbol + t(a / 1e7) + ' Cr'; if (a >= 1e5) return s + symbol + t(a / 1e5) + ' L'; }
      else { if (a >= 1e9) return s + symbol + t(a / 1e9) + 'B'; if (a >= 1e6) return s + symbol + t(a / 1e6) + 'M'; }
      if (a >= 1e3) return s + symbol + t(a / 1e3) + 'K';
      return s + symbol + N0.format(Math.round(a));
    };
    /** Monthly totals: whole currency units (prices keep paise). */
    const whole = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : fix(F0.format(Math.round(n) === 0 ? 0 : Math.round(n))));
    const units = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : fix(N0.format(Math.round(n))));
    const pct = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : fix(n.toFixed(d)) + '%');
    return { code: c, symbol, money, whole, compact, units, pct };
  }

  function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(r2(v)) : '';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

  /* ---------------- Insights (all derived from calculations) ---------------- */
  function insights(p, F) {
    const out = [];
    const rec = recommend(p);
    const use = priceInUse(p);
    if (use.price === null) { out.push({ tone: 'info', title: 'Complete the inputs to see insights', body: 'Enter costs, expected monthly sales and a target margin.' }); return out; }
    const r = atPrice(p, use.price);
    const label = use.source === 'current' ? 'your current price' : 'the recommended price';
    const tm = num(p.targetMargin);
    if (r.net < 0) out.push({ tone: 'bad', title: `Loss of ${F.whole(-r.profit)} a month at ${label}`, body: `At ${F.money(r.price)} each unit loses ${F.money(-r.net)} once fees and its share of fixed costs are included. The minimum viable price at ${F.units(r.volume)} units is ${F.money(rec.minimum && rec.minimum.price)}.` });
    else if (use.source === 'current' && r.netMargin < tm - 1e-6) out.push({ tone: 'warn', title: `Your current margin is below your ${F.pct(tm, 0)} target`, body: `At ${F.money(r.price)} your net margin is ${F.pct(r.netMargin)}. Charging ${F.money(rec.marginPrice)} would reach the target, assuming the same sales volume.` });
    else if (use.source === 'current') out.push({ tone: 'good', title: `Your price meets your ${F.pct(tm, 0)} target margin`, body: `Net margin is ${F.pct(r.netMargin)} at ${F.money(r.price)}, earning ${F.money(r.net)} per unit after all costs and fees.` });
    if (r.contribution > 0 && r.fixedMonthly > 0) {
      const share = (r.fixedMonthly / (r.contribution * r.volume)) * 100;
      if (share > 60 && r.net > 0) out.push({ tone: 'warn', title: 'Profitable, but fixed costs are high', body: `Fixed expenses of ${F.whole(r.fixedMonthly)} use up ${F.pct(share)} of the contribution your sales generate. You need ${F.units(r.breakEvenUnitsRounded)} sales just to break even, out of ${F.units(r.volume)} expected.` });
      else out.push({ tone: 'info', title: `Break-even at ${F.units(r.breakEvenUnitsRounded)} units a month`, body: `Each sale contributes ${F.money(r.contribution)} after variable costs and fees. ${F.money(r.fixedMonthly)} of fixed expenses ÷ ${F.money(r.contribution)} = ${F.units(r.breakEvenUnitsRounded)} units (revenue ${F.money(r.breakEvenRevenue)}).` });
    }
    const up = atPrice(p, use.price * 1.1);
    out.push({ tone: 'info', title: `A 10% price increase could add ${F.whole(up.profit - r.profit)} a month`, body: `At ${F.money(up.price)} and the same ${F.units(r.volume)} units, profit would be ${F.whole(up.profit)} instead of ${F.whole(r.profit)}. That only holds if sales do not fall; PRETIQRA cannot predict how customers will react.` });
    const d10 = atPrice(p, use.price, { discountPct: 10 });
    out.push({ tone: d10.contribution <= 0 ? 'bad' : 'warn', title: `A 10% discount cuts contribution per unit to ${F.money(d10.contribution)}`, body: `It falls from ${F.money(r.contribution)}, which is ${F.pct(r.contribution > 0 ? ((r.contribution - d10.contribution) / r.contribution) * 100 : null)} less per sale. ` + (d10.contribution > 0 ? `To earn the same profit you would need about ${F.units(unitsForIncome(p, use.price, r.profit, { discountPct: 10 }))} units instead of ${F.units(r.volume)}.` : 'Every discounted sale would lose money.') });
    if (has(p.incomeGoal) && num(p.incomeGoal) > 0) {
      const need = unitsForIncome(p, use.price, p.incomeGoal);
      if (r.profit >= num(p.incomeGoal)) out.push({ tone: 'good', title: `You reach your ${F.money(num(p.incomeGoal))} monthly income goal`, body: `Projected profit is ${F.whole(r.profit)} at ${F.units(r.volume)} units.` });
      else out.push({ tone: 'warn', title: `${need === null ? 'The income goal is out of reach at this price' : `You need ${F.units(need - r.volume)} more sales a month for your income goal`}`, body: need === null ? 'Each sale does not cover its own variable costs and fees.' : `At ${F.money(r.price)}, earning ${F.money(num(p.incomeGoal))} needs ${F.units(need)} units a month (you expect ${F.units(r.volume)}). Alternatively, ${F.money(rec.incomePrice)} at your expected volume would reach it.` });
    }
    if (r.feePct > 0) out.push({ tone: 'info', title: `Fees take ${F.money(r.fees)} of every sale`, body: `Payment processing and platform commission total ${F.pct(r.feePct)} of the price, so they rise when the price rises. They are included in every PRETIQRA price.` });
    const pos = competitorPosition(r.price, p.competitors);
    if (pos) out.push({ tone: 'info', title: `${F.pct(Math.abs(pos.vsAvgPct))} ${pos.vsAvgPct >= 0 ? 'above' : 'below'} the competitor prices you entered`, body: `You entered ${pos.count} competitor price${pos.count > 1 ? 's' : ''} from ${F.money(pos.min)} to ${F.money(pos.max)} (average ${F.money(pos.avg)}). ${F.money(r.price)} is ${pos.position === 'within' ? 'inside that range' : pos.position + ' that range'}.` });
    return out;
  }

  return { num, has, r2, sum, COSTS, DEFAULTS, SIM_DEFAULT, CURRENCIES, base, atPrice, priceForMargin, priceForIncome, unitsForIncome, recommend, priceInUse, competitorPosition, applyScenario, runScenario, explainChange, validate, check, fmt, toCSV, insights };
});
