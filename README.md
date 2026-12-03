# CleanCar Site Financial Dashboard

A Progressive Web App that turns a CleanCar site workbook into a financial statement analysis dashboard: recommendations, cost of capital, a 5-year forecast with an external-funds-needed plug, working capital management, and a benchmark against Mister Car Wash.

**Live app:** https://d00507247-hub.github.io/cleancar-dashboard/

FIN 4150 final project, Utah Tech University, by Aidan Kunert, Britten Hager, Johnny Holloway and Matt Anderson.

## Privacy: the workbook never leaves the device

Client financial statements are confidential, so the app is built to process them only in the browser.

- **No server code.** The app is static files on GitHub Pages. The workbook is read with the browser's `FileReader` and parsed in memory.
- **No outbound connections.** The Content-Security-Policy in `index.html` sets `connect-src 'self'`, so the page can't send data to any other site, including AI services. SheetJS and Chart.js are stored in `vendor/` rather than loaded from a CDN.
- **No client data in the repo.** `.gitignore` blocks `*.xlsx`, `*.xls` and `*.csv`, and the code and data files contain no figures from the client workbook. Site-specific numbers, such as the cost of debt, are calculated in the browser from the uploaded file.
- **Offline cache holds only the app.** The service worker (`sw.js`) caches the app's own files so it installs and runs offline. The uploaded file never passes through it.
- **Nothing is stored.** Closing the tab clears the data. Inputs typed on screen aren't saved.

## Using it

1. Open the live app (or install it from the browser's address bar as an app).
2. Drop the site workbook (`.xlsx`) on the page, or click to choose it.
3. Open **Data Checks** first. Every check should pass. A failure means the workbook didn't read as expected, and the check says where.

## The tabs

| Tab | What it shows | Method |
|---|---|---|
| **Overview** | Recommendations summary; revenue, members, membership share, revenue per car, margins, net income; monthly cars and members for both years; income statement summary | EBITDA = net income + interest + depreciation + income tax |
| **Recommendations** | Five recommendations in priority order (debt, members, inventory, payables allocation, fleet terms), each with its dollar impact, supporting figures and the tab that backs it up; a short version with a button sits at the top of Overview | Calculated live from the uploaded workbook and the current assumptions on the other tabs; an item appears only when the data supports it, so next year's file produces its own list |
| **Cost of Capital** | WACC with every step shown, editable inputs with sources, and a beta × market risk premium sensitivity table | Pure-play beta from Mister Car Wash: Hamada unlever at MCW's tax rate and market D/E, relever at the target structure and the site tax rate; CAPM cost of equity; site cost of debt = current-year interest ÷ average debt (no traded bond exists, so it stands in for yield to maturity) |
| **5-Year Forecast** | Income statement, balance sheet and cash flow statement for five years beside base-year actuals; free cash flow; DCF value; debt ÷ EBITDA and interest coverage | Membership revenue = members × price per member × 12. Labor grows with wages; chemicals with revenue; site expenses and G&A with CPI. External funds needed (EFN) is the balancing plug, borrowed at the site cost of debt (a surplus is held as cash). Interest is on beginning balances, so there's no circular reference. FCF = EBIT(1 − T) + depreciation − capex − ΔNOWC. The terminal value uses steady-state FCF (capex = depreciation) and Gordon growth at CPI. |
| **Working Capital** | DSO, DIO, DPO and cash conversion cycle for both years vs. MCW, cash freed by matching MCW, adjusted payables view, fleet credit-policy calculator | Year-end balances. Credit policy: change in contribution − carrying cost of receivables (at variable cost × WACC) − bad debts − discounts, after tax |
| **Benchmark vs. MCW** | 13 ratios (liquidity, asset management, debt management, profitability) marked better/worse; membership benchmarks; site value vs. net debt | MCW ratios use FY2025, except inventory turnover and gross margin (FY2024, the latest year with cost of revenue) |
| **Data Checks** | Tie-out checks on the uploaded workbook | Every income statement subtotal equals the sum of its lines; the statements flow to net income; the balance sheet balances and its sections add up; monthly car and member counts match the annual figures |

Every forecast and cost of capital assumption can be edited on screen, and each one is tagged with its source: **workbook** (calculated from the uploaded file), **file** (project reference files), **web** (looked up online), **linked** (from another tab) or **assumption** (team judgment).

## Market and benchmark sources

The defaults are in `data/` and are shown in the app next to each input.

| Input | Default | Source |
|---|---|---|
| Risk-free rate | 5.06% | FRED DGS10, 10-year Treasury, 2026-12-01 |
| Market risk premium | 4.62% | Damodaran (NYU Stern) implied ERP, 2026-12-01 |
| Comparable beta | 1.29 | StockAnalysis.com, MCW 5-year beta (last trade 2026-05-18; MCW was taken private by Leonard Green on 2026-05-19) |
| MCW market cap / EV | $1.8B / $3.6B | Raymond James, *Car Wash Insight*, Dec 2025, p.5 |
| MCW debt incl. leases, tax rate | from file | `MCW Financials and Ratios.xlsx` (FY2025) |
| Site tax rate | 24.5% | 21% federal + Utah 4.45% (2026, S.B. 60) × (1 − 21%), C-corporation equivalent for a pass-through LLC |
| CPI / wage growth | 2.7% / 3.5% | Raymond James, Dec 2025, p.10 (BLS data) |
| MCW EV/EBITDA | 9.7× 2024A, 7.7× 2025E | Raymond James, Dec 2025, p.5 (not lease-adjusted) |
| Historical car wash multiples | 4–6× EV/EBITDA | Car Wash Advisory, *2024 Carwash M&A Report*, p.20 |
| Membership benchmarks | growth, conversion, churn, lifetime value | Raymond James, Dec 2025, pp.7–8 (Rinsed data, 3,000+ private sites) |

## Next year's workbook

The parser (`js/parser.js`) finds rows by account number and label, not by cell address, so added rows, shifted rows and reordered tabs are handled. A new workbook works as long as:

- the tabs are still named **Income Statement**, **Balance Sheet** and **Car Counts & Passes**;
- the income statement header row says "Prior Year" and "Current Year", and the main subtotal labels (e.g. "Total - Income", "Gross Profit", "Net Income") are unchanged;
- the balance sheet header row has two dates; and
- the car counts tab has a "Month" header with "Fiscal year", "Site car count" and "Site unlimited passes" columns, and rows tagged PY and CY.

If a tab or label is missing, the app stops with a message naming it, or shows a warning on Data Checks. If the workbook was written by a script and its formulas have no saved results, the app asks for it to be opened and saved in Excel first.

### Testing

`tests/make_test_workbooks.py` builds four copies of a site workbook. Each one should produce the result shown:

| File | Expected result |
|---|---|
| `next_year.xlsx` (following year, new figures, a new account, shifted rows, reordered tabs) | Loads as the next fiscal year; all checks pass |
| `broken_tie.xlsx` (one line changed without updating its total) | Data Checks flags the subtotal that's off |
| `renamed_tab.xlsx` | Clear error naming the missing tab |
| `no_cached_values.xlsx` | Clear error asking to re-save the file in Excel |

```bash
python3 tests/make_test_workbooks.py "<site workbook>.xlsx" <output folder outside this repo>
```

Requires Python 3 with `openpyxl`. The generated files contain client figures, so keep them out of the repo; `.gitignore` blocks them anyway.

## Project layout

| Path | What it does |
|---|---|
| `index.html` | Page layout and the privacy policy header |
| `js/parser.js` | Reads the workbook into a data model and runs the tie-out checks |
| `js/wacc.js` | Hamada unlever/relever, CAPM, WACC |
| `js/workingCapital.js` | DSO, DIO, DPO, cash conversion cycle, benchmark gaps, credit policy |
| `js/forecast.js` | 5-year three-statement model with EFN plug, FCF and DCF |
| `js/forecastView.js` | Forecast tab: assumptions, statements and charts |
| `js/benchmark.js` | Benchmark tab: ratios, membership metrics, valuation |
| `js/recommendations.js` | Recommendations tab and the Overview summary |
| `js/app.js` | File upload, tabs, Overview, Cost of Capital, Working Capital and Data Checks |
| `js/format.js` | Number formatting |
| `data/market-inputs.json` | Sourced cost of capital and inflation inputs |
| `data/mcw-benchmark.json` | Mister Car Wash financials, FY2021–FY2025 |
| `data/industry-benchmarks.json` | Sourced industry and MCW benchmark facts |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and install as an app |
| `vendor/` | SheetJS 0.20.3 and Chart.js 4.6.2, with their licenses |
| `tests/make_test_workbooks.py` | Builds next-year and edge-case test workbooks |

## Running locally

Service workers and `fetch` need a web server, so opening `index.html` directly won't work. From this folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Notes

The figures come from unaudited management information prepared for classroom analysis, with company names changed. The site's results include allocated corporate overhead and debt.
