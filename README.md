# CleanCar Site Financial Dashboard

A Progressive Web App that turns a CleanCar site workbook into a financial statement analysis dashboard. It covers cost of capital, a 5-year forecast with an external-funds-needed plug, and working capital.

## Privacy

The workbook is read by your browser and never leaves your device.

- No server code: the app is static files on GitHub Pages.
- The Content-Security-Policy in `index.html` sets `connect-src 'self'`, so the page cannot send data to any other site. The two libraries (SheetJS, Chart.js) are stored in `vendor/` and are not loaded from a CDN.
- The service worker (`sw.js`) caches only the app's own files so it works offline. The uploaded file never passes through it.
- `.gitignore` blocks `*.xlsx`, so a client workbook can't be committed by accident.

## Using it

1. Open the app's web address.
2. Drop the site workbook (`.xlsx`) on the page.
3. Check the **Data Checks** tab first. Every check should pass. If one fails, the workbook layout has changed.

### Next year's workbook

The parser (`js/parser.js`) finds rows by account number and label, not by cell address. A new workbook works as long as:

- the tabs are still named **Income Statement**, **Balance Sheet** and **Car Counts & Passes**;
- the income statement header row still says "Prior Year" and "Current Year";
- the balance sheet header row has two dates; and
- the car counts tab still has a "Month" header with "Fiscal year", "Site car count" and "Site unlimited passes" columns, and rows tagged PY and CY.

## Market inputs

`data/market-inputs.json` holds the default cost of capital inputs. Each input lists its source, link and date, and the app shows these next to the inputs. Every default can be changed on screen. The site's pre-tax cost of debt is calculated from the uploaded workbook (current-year interest ÷ average debt).

## Project layout

| Path | What it does |
|---|---|
| `index.html` | Page layout and privacy policy header |
| `js/parser.js` | Reads the workbook into a data model and runs the tie-out checks |
| `js/wacc.js` | Hamada unlever/relever, CAPM, WACC |
| `js/app.js` | File upload, tabs, charts and tables |
| `js/format.js` | Number formatting |
| `data/market-inputs.json` | Sourced market inputs |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and install as an app |
| `vendor/` | SheetJS 0.20.3 and Chart.js 4.6.2, with their licenses |

## Running locally

Service workers and `fetch` need a web server, so opening `index.html` directly won't work. From this folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Team

Aidan Kunert, Britten Hager, Johnny Holloway, Matt Anderson

FIN 4150 final project, Utah Tech University. The figures come from unaudited management information prepared for classroom analysis.
