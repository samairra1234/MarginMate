/* Run: node tests/pricing.test.js */
const assert = require('assert');
const Q = require('../pricing.js');
let n = 0;
const close = (a, b, m, e = 1e-6) => { assert.ok(a !== null && Math.abs(a - b) < e, `${m}: expected ${b}, got ${a}`); n++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const P = (o) => ({ name: 'T', costs: {}, paymentFeePct: 0, commissionPct: 0, fixedMonthly: 0, volume: 100, targetMargin: 40, premiumUplift: 25, ...o });

/* Brief sample: cost 500, margin 40%, no fees → 833.33 */
let p = P({ costs: { materials: 500 } });
let r = Q.recommend(p);
eq(r.recommended.price, 833.33, '₹500 at 40% margin = ₹833.33');
ok(r.recommended.price !== 700, 'not ₹700');
close(r.recommended.netMargin, 40, 'net margin ≈ 40%', 1e-3);
close(r.recommended.markup, 66.666, 'markup 66.7%', 1e-2);
eq(r.minimum.price, 500, 'minimum viable = cost with no fixed/fees');
eq(r.premium.price, 1041.67, 'premium = 833.333… × 1.25');

/* Percentage fees on the selling price */
p = P({ costs: { materials: 500 }, paymentFeePct: 2, commissionPct: 8 });
r = Q.recommend(p);
close(r.recommended.price, 500 / (1 - 0.4 - 0.1), 'price = v/(1 − m − f)', 0.006);
close(r.recommended.netMargin, 40, 'margin after 10% fees still 40%', 1e-2);
close(r.recommended.fees, r.recommended.price * 0.1, 'fees are 10% of price');
close(r.minimum.price, 500 / 0.9, 'minimum covers fees', 0.006);
close(Q.atPrice(p, r.minimum.price).net, 0, 'zero profit at minimum', 0.01);

/* Allocated fixed costs — counted once */
p = P({ costs: { materials: 300, packaging: 50, shipping: 100, marketing: 50 }, fixedMonthly: 20000, volume: 200, paymentFeePct: 2, commissionPct: 0 });
const b = Q.base(p);
close(b.v, 500, 'variable cost');
close(b.production, 350, 'production cost excludes shipping/marketing');
close(b.a, 100, 'fixed allocation 20000/200');
r = Q.recommend(p);
close(r.recommended.price, 600 / (1 - 0.4 - 0.02), 'price = (v + a)/(1 − m − f)', 0.006);
let at = Q.atPrice(p, 1000);
close(at.fees, 20, 'fees');
close(at.contribution, 1000 - 20 - 500, 'contribution');
close(at.net, 380, 'net profit per unit');
close(at.unitCost, 620, 'all-in unit cost');
close(at.grossMargin, 65, 'gross margin on production cost');
close(at.contributionMargin, 48, 'contribution margin');
close(at.netMargin, 38, 'net margin');
close(at.markup, (380 / 620) * 100, 'markup on all-in cost');
close(at.revenue, 200000, 'monthly revenue');
close(at.totalCosts, 520 * 200 + 20000, 'monthly total costs');
close(at.profit, 380 * 200, 'monthly profit = net × units (fixed not double counted)');
close(at.breakEvenUnits, 20000 / 480, 'BE = F/(P(1−f) − v)');
eq(at.breakEvenUnitsRounded, 42, 'BE rounded up');
close(at.breakEvenRevenue, (20000 / 480) * 1000, 'BE revenue');
close(Q.atPrice(p, r.minimum.price).profit, 0, 'minimum price → zero monthly profit', 1);

/* Income goal */
p = P({ costs: { materials: 200 }, fixedMonthly: 30000, volume: 200, targetMargin: 20, incomeGoal: 100000 });
r = Q.recommend(p);
eq(r.basis, 'income', 'income goal binds');
close(r.incomePrice, 200 + 130000 / 200, 'income price');
close(Q.atPrice(p, r.recommended.price).profit, 100000, 'income price earns ₹1 lakh', 1);
eq(Q.unitsForIncome(p, 1000, 100000), Math.ceil(130000 / 800), 'units for income');
p.incomeGoal = 1000; eq(Q.recommend(p).basis, 'margin', 'margin binds when higher');

/* Discounts */
p = P({ costs: { materials: 400 }, paymentFeePct: 5 });
at = Q.atPrice(p, 1000, { discountPct: 20 });
close(at.price, 800, 'discounted price');
close(at.fees, 40, 'fees on discounted price');
close(at.contribution, 360, 'contribution after discount');
eq(Q.atPrice(p, 1000, { discountPct: 150 }).price, 0, 'discount capped at 100%');

/* Unsafe cases */
p = P({ costs: { materials: 100 }, targetMargin: 70, commissionPct: 30 });
r = Q.recommend(p);
eq(r.recommended, null, 'margin + fees ≥ 100% → no price');
ok(r.issues.includes('margin'), 'flagged');
p = P({ costs: { materials: 100 }, fixedMonthly: 1000, volume: 0 });
r = Q.recommend(p);
eq([r.minimum, r.recommended], [null, null], 'no volume with fixed costs → no price');
at = Q.atPrice(P({ costs: { materials: 100 }, fixedMonthly: 5000 }), 90);
eq([at.breakEvenUnits, at.breakEvenRevenue], [null, null], 'negative contribution → no break-even');
eq(Q.atPrice(P({}), 0).netMargin, null, 'zero price margin is null');
eq(Q.atPrice(P({ costs: {} }), 0).markup, null, 'zero cost markup is null');

/* Competitors — positions only from user data */
const pos = Q.competitorPosition(900, [800, 1000, '1200', 0, 'x']);
eq([pos.count, pos.min, pos.max, pos.position, pos.rank], [3, 800, 1200, 'within', 2], 'competitor position');
close(pos.vsAvgPct, ((900 - 1000) / 1000) * 100, 'vs average');
eq(Q.competitorPosition(900, []), null, 'no competitors → nothing');

/* Scenarios */
p = P({ costs: { materials: 300, manufacturing: 100, labour: 50, marketing: 50 }, fixedMonthly: 20000, volume: 200 });
const o = Q.runScenario(p, 1000, {});
close(o.profit, Q.atPrice(p, 1000).profit, 'no-op scenario');
let s = Q.runScenario(p, 1000, { materialsPct: 15 });
close(s.profit - o.profit, -45 * 200, 'materials +15%');
s = Q.runScenario(p, 1000, { pricePct: 10 });
close(s.profit - o.profit, 100 * 200, 'price +10%');
s = Q.runScenario(p, 1000, { volume: 500 });
close(s.profit - o.profit, 500 * 300, 'sell 500 instead of 200 (contribution 500)');
s = Q.runScenario(p, 1000, { discountPct: 20 });
close(s.price, 800, '20% discount'); close(s.profit - o.profit, -200 * 200, 'discount effect');
s = Q.runScenario(p, 1000, { productionPct: 10, marketingPct: 100, fixedPct: 10 });
close(s.profit - o.profit, -(15 + 50) * 200 - 2000, 'production, marketing, fixed');
const ex = Q.explainChange(o, Q.runScenario(p, 1000, { pricePct: 10, volume: 300, fixedPct: 5 }));
close(ex.marginEffect + ex.volumeEffect + ex.fixedEffect, ex.total, 'explanation adds up exactly');
eq(p.costs.materials, 300, 'scenarios never mutate the product');

/* Validation */
eq(Q.validate(P({ costs: { materials: 10 } })), {}, 'valid');
const e = Q.validate({ name: '', costs: { materials: -1 }, volume: 2.5, targetMargin: 100, paymentFeePct: 60, commissionPct: 50, currentPrice: 0 });
eq(Object.keys(e).sort(), ['commissionPct', 'cost_materials', 'currentPrice', 'name', 'targetMargin', 'volume'], 'errors caught');
ok(Q.validate(P({ costs: {} })).cost_materials, 'needs a cost');

/* Formatting & CSV */
const F = Q.fmt('INR');
eq(F.money(833.333), '₹833.33', 'paise'); eq(F.money(150000), '₹1,50,000', 'lakh grouping'); eq(F.compact(150000), '₹1.5 L', 'compact');
eq(Q.fmt('USD').money(-1234.5), '−$1,234.50', 'USD'); eq(Q.fmt('GBP').symbol, '£', 'GBP'); eq(Q.fmt('EUR').money(10), '€10', 'EUR');
eq(Q.toCSV([['a,b', '=1+1', 2.345]]), '"a,b",\'=1+1,2.35', 'CSV escaping');

/* Insights never contain broken numbers */
const ins = Q.insights(P({ name: 'Lamp', costs: { materials: 300, shipping: 80 }, fixedMonthly: 40000, volume: 150, currentPrice: 700, incomeGoal: 100000, paymentFeePct: 2, competitors: [650, 900] }), F);
ok(ins.length >= 5 && ins.every((i) => !/NaN|Infinity|undefined|null/.test(i.title + i.body)), 'insights clean');
ok(ins.some((i) => /below your 40% target/.test(i.title)), 'target check');
ok(ins.some((i) => /income goal/.test(i.title)), 'income insight');
ok(ins.some((i) => /discount/.test(i.title)), 'discount insight');
ok(ins.some((i) => /competitor/.test(i.title)), 'competitor insight');

console.log(`All ${n} checks passed.`);
