# MarginMate

A responsive product-costing and financial analysis web app. Built with vanilla HTML, CSS and JavaScript; Chart.js is loaded from jsDelivr for charts.

## Run locally

Open `index.html` in a modern browser. For a local development server on macOS:

```bash
cd marginmate
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Publish free with GitHub Pages

1. Download/unzip this project.
2. Open https://github.com/samairra1234/MarginMate.
3. Choose **Add file → Upload files** and upload `index.html`, `styles.css`, `app.js`, `README.md`, `robots.txt`, and `sitemap.xml` (keep them in the repository root).
4. Commit to the `main` branch.
5. Open **Settings → Pages**. Under Build and deployment, choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.
6. GitHub will show the public URL, expected to be `https://samairra1234.github.io/MarginMate/` after deployment completes.

## Data and assumptions

- All product data is stored in this browser's localStorage. It is not uploaded, synced, or shared. Clearing browser storage can delete it; export CSV backups.
- Currency selection changes display formatting; it does not convert exchange rates or convert previously entered amounts.
- Product costs are treated as the total cost of the entered production batch. Unit cost = total entered costs / units produced.
- Product operating profit = selling price × units sold − unit cost × units sold − allocated fixed costs.
- Break-even analysis uses a single-product, constant-price/constant-variable-cost model. Break-even units are rounded up to the next whole unit.
- What-if analysis applies percentage changes to baseline portfolio inputs and is an estimate. Cost categories are grouped by their labels for raw materials/components/manufacturing, packaging, labour/assembly/finishing, and other variable costs.
- Margin = profit / selling price; markup = profit / cost. For target-margin pricing, price = fully loaded unit cost / (1 − target margin).

## SEO

The page includes a descriptive title and meta description. `sitemap.xml` and `robots.txt` are included. After deployment, add the site in Google Search Console, verify using the HTML tag or DNS method, submit the sitemap URL, and request indexing. Search indexing and ranking are not guaranteed or immediate.
