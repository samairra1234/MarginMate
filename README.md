# PRETIQRA

**Price with intelligence.**

PRETIQRA is a product pricing intelligence and business analysis web app for entrepreneurs, small businesses, independent sellers and startups. It previously ran here as MarginMate. The repository and URL keep that name, so links and Search Console verification keep working.

**Live site:** https://samairra1234.github.io/MarginMate/

It is a static site (HTML, CSS and JavaScript). There is no backend, no API keys and no paid services, and it runs on GitHub Pages.

## Features

- **Price Intelligence Engine:** you enter per-unit costs (materials, manufacturing, labour, packaging, shipping, marketing, other), payment and commission percentages, monthly fixed expenses, expected monthly sales, an optional current price, a target margin, an optional monthly income goal and optional real competitor prices. It returns three prices (minimum viable, recommended and premium), each showing cost per unit, profit per unit, gross margin, net margin, monthly revenue and monthly profit, with a step-by-step explanation.
- **What-if Lab:** levers for price, raw materials, production cost, marketing, discount, fixed expenses and volume. It includes one-click scenarios, an income-goal solver, saved scenarios compared against the original, a chart, a "what changed and why" breakdown and a CSV export.
- **Products:** save, edit, duplicate, delete and compare products, with a history of saved calculations for each one.
- **Dashboard:** products analysed, average margin, monthly projected revenue and profit, the best-performing product, low-margin products and products that need repricing.
- **Break-even:** an interactive chart with profit and loss regions, a volume tester and a profit table.
- **Insights:** plain-language findings calculated from your figures.
- **Reports:** product and scenario CSV files, plus a printable report (save it as a PDF from the print dialog).
- **Currencies:** INR, USD, GBP and EUR. Data persists in localStorage, and products saved by the old MarginMate site are imported automatically.

## Formulas

| Measure | Formula |
|---|---|
| Variable cost per unit (v) | sum of per-unit costs |
| Percentage fees (f) | (payment % + commission %) of the price actually charged |
| Fixed share per unit (a) | monthly fixed expenses ÷ expected monthly units |
| Recommended price (target net margin m) | (v + a) ÷ (1 − m − f) |
| Minimum viable price | (v + a) ÷ (1 − f), which gives zero profit at the expected volume |
| Income-goal price | (v + (fixed + income) ÷ units) ÷ (1 − f) |
| Contribution per unit | price × (1 − f) − v |
| Break-even units | fixed ÷ (price × (1 − f) − v), rounded up; none if contribution ≤ 0 |
| Gross margin | (price − production cost) ÷ price |
| Net margin | (contribution − a) ÷ price |
| Markup | net profit ÷ all-in unit cost |

The recommended price is the higher of the target-margin price and the income-goal price. Fixed costs are counted once per product and never added into the variable cost. Example: a ₹500 unit cost with a 40% margin and no fees gives **₹833.33**.

Run the tests (72 checks): `node tests/pricing.test.js`

## Files

```
index.html          App shell, SEO metadata and Google verification tag
styles.css          PRETIQRA design system
pricing.js          Pricing engine (pure functions)
app.js              Interface, storage, charts and exports
vendor/chart.umd.js Chart.js 4.4.1 (MIT), hosted locally
favicon.svg, og-image.png
tests/pricing.test.js
sitemap.xml, robots.txt, google35351417ab6d6a18.html (Search Console verification: keep it)
```

## Preview locally

```bash
cd MarginMate
python3 -m http.server 8000
# open http://localhost:8000
```

## Privacy

All data stays in the visitor's browser (localStorage). Nothing is uploaded and nothing syncs between devices. Clearing browser data deletes it, so export a CSV to keep a copy.
