// Reads a CleanCar site workbook into a plain data model.
//
// Rows are found by account number or label text, never by fixed cell
// address, so next year's workbook works as long as the tab names and
// line labels stay the same. Each statement has two periods: index 0 is
// the prior year, index 1 the current year.
window.CC = window.CC || {};

CC.parser = (function () {
  const PY = 0, CY = 1;

  // ---------- helpers ----------
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().toLowerCase();
  const isNum = (v) => typeof v === "number" && isFinite(v);

  function findSheet(wb, ...names) {
    for (const want of names) {
      const hit = wb.SheetNames.find((n) => norm(n) === norm(want)) ||
                  wb.SheetNames.find((n) => norm(n).includes(norm(want)));
      if (hit) return { name: hit, rows: XLSX.utils.sheet_to_json(wb.Sheets[hit], { header: 1, raw: true, defval: null }) };
    }
    return null;
  }

  // "Oct 2024 - Sep 2025" -> { label, fy: 2025 }
  function periodFromHeader(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    const m = t.match(/([A-Za-z]{3,9}\.? \d{4})\s*[-–]\s*([A-Za-z]{3,9}\.? \d{4})/);
    const years = t.match(/\d{4}/g);
    const fy = years ? Number(years[years.length - 1]) : null;
    return { label: m ? `${m[1]} - ${m[2]}` : t, fy };
  }

  function dateLabel(v) {
    if (v instanceof Date) return `${v.getMonth() + 1}/${v.getDate()}/${v.getFullYear()}`;
    if (isNum(v) && v > 20000 && v < 80000) {             // Excel serial date
      const d = XLSX.SSF.parse_date_code(v);
      return `${d.m}/${d.d}/${d.y}`;
    }
    return String(v == null ? "" : v).trim();
  }
  const looksLikeDate = (v) => v instanceof Date || (isNum(v) && v > 20000 && v < 80000) ||
    /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(String(v || "").trim());

  // ---------- income statement ----------
  // Each line: { label, code, name, isTotal, values: [py, cy] }
  function parseIncomeStatement(sheet, warn) {
    const rows = sheet.rows;
    const h = rows.findIndex((r) => r && r.some((c) => /prior year/i.test(String(c || ""))) &&
                                         r.some((c) => /current year/i.test(String(c || ""))));
    if (h < 0) throw new Error(`"${sheet.name}": can't find the header row with "Prior Year" and "Current Year".`);
    const hdr = rows[h];
    const pyCol = hdr.findIndex((c) => /prior year/i.test(String(c || "")));
    const cyCol = hdr.findIndex((c) => /current year/i.test(String(c || "")));
    const periods = [periodFromHeader(String(hdr[pyCol]).replace(/prior year/i, "")),
                     periodFromHeader(String(hdr[cyCol]).replace(/current year/i, ""))];

    const lines = [];
    const byCode = {};      // account lines that carry values
    const totals = {};      // "Total - 41000" -> line
    const named = {};       // "gross profit", "net income", ...
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const label = typeof r[0] === "string" ? r[0].replace(/\s+/g, " ").trim() : null;
      if (!label) continue;
      if (/^notes:?$/i.test(label)) break;
      const values = [r[pyCol], r[cyCol]].map((v) => (isNum(v) ? v : null));
      const m = label.match(/^(Total - )?([0-9x]+) - (.+)$/i);
      const line = { label, code: m ? m[2] : null, name: m ? m[3] : label, isTotal: !!(m && m[1]), values, row: i + 1 };
      lines.push(line);
      const hasValues = values.some((v) => v != null);
      if (m && m[1]) totals[m[2]] = line;
      else if (m && hasValues) {
        // The same code can appear as a group header (no values) and an account line.
        if (byCode[m[2]] && byCode[m[2]] !== line) warn(`Income statement: account ${m[2]} appears more than once; using the first.`);
        else byCode[m[2]] = line;
      } else if (!m && hasValues) named[norm(label)] = line;
    }

    const v = (line) => (line ? line.values.map((x) => x || 0) : [0, 0]);
    const acct = (code) => v(byCode[code]);
    const total = (code) => v(totals[code]);
    const req = (key) => {
      const line = named[norm(key)] || totals[key];
      if (!line) { warn(`Income statement: line "${key}" not found.`); return [null, null]; }
      return line.values;
    };
    const add = (...arrs) => [PY, CY].map((p) => arrs.reduce((s, a) => s + (a[p] || 0), 0));

    const is = {
      periods,
      lines,
      carCount: acct("xx100000"),
      unlimitedPasses: acct("xx200000"),
      revenue: {
        singleWashes: acct("41011"),
        monthlyUnlimited: acct("41012"),
        annualUnlimited: acct("42001"),
        washbooks: acct("42002"),
        giftCards: add(acct("42003"), acct("42004")),
        fleet: total("43000"),
        allowances: total("45000"),
        carWashTotal: total("41000"),
        deferredTotal: total("42000"),
        total: req("Total - Income"),
      },
      cogs: {
        labor: total("51000"),
        chemicals: total("55100"),
        total: req("Total - Cost Of Sales"),
      },
      grossProfit: req("Gross Profit"),
      operatingExpenses: req("Total - Operating Expenses"),
      fourWall: req("4 Wall Operating Income"),
      ga: req("Total - General and Administrative"),
      netOrdinary: req("Net Ordinary Income"),
      otherIncome: req("Total - Other Income"),
      otherExpense: req("Total - Other Expense"),
      rentExpense: acct("80201"),
      interestExpense: add(acct("80300"), acct("80302")),     // excludes loss on early extinguishment
      lossOnExtinguishment: acct("80304"),
      depreciation: add(acct("80400"), acct("55050")),
      nonCashLease: acct("812002"),
      incomeTax: acct("80600"),
      netIncome: req("Net Income"),
      byCode, totals,
    };
    // EBITDA = net income + interest (incl. extinguishment loss) + depreciation + income tax
    is.ebitda = add(is.netIncome, is.interestExpense, is.lossOnExtinguishment, is.depreciation, is.incomeTax);
    is.membershipRevenue = add(is.revenue.monthlyUnlimited, is.revenue.annualUnlimited);
    return is;
  }

  // ---------- balance sheet ----------
  const BS_LINES = {
    cash: "Cash & deposits in transit",
    receivables: "Accounts receivable",
    inventory: "Inventory & site supplies",
    prepaids: "Prepaid expenses & deposits",
    totalCurrentAssets: "Total current assets",
    land: "Land",
    buildings: "Buildings & improvements",
    equipment: "Equipment, signs, vehicles & other",
    accumDep: "Less: accumulated depreciation",
    netPPE: "Net property & equipment",
    rouAssets: "Right-of-use lease assets",
    otherDeposits: "Deposits & other assets",
    totalOtherAssets: "Total other assets",
    totalAssets: "TOTAL ASSETS",
    payables: "Accounts payable",
    creditCards: "Credit cards payable",
    accrued: "Accrued liabilities & taxes",
    deferredRevenue: "Deferred revenue",
    leaseLiabilities: "Operating lease liabilities",
    debt: "Notes payable & long-term debt",
    totalLiabilities: "Total liabilities",
    ownersCapital: "Owners' capital",
    retainedEarnings: "Retained earnings",
    homeOffice: "Home office / intercompany funding",
    totalEquity: "Total equity",
    totalLiabEquity: "TOTAL LIABILITIES & EQUITY",
  };

  function parseBalanceSheet(sheet, warn) {
    const rows = sheet.rows;
    const h = rows.findIndex((r) => r && r.filter(looksLikeDate).length >= 2);
    if (h < 0) throw new Error(`"${sheet.name}": can't find the header row with two balance sheet dates.`);
    const dateCols = rows[h].map((c, i) => (looksLikeDate(c) ? i : -1)).filter((i) => i >= 0).slice(0, 2);
    const dates = dateCols.map((i) => dateLabel(rows[h][i]));

    const found = {};
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      if (typeof r[0] !== "string") continue;
      const label = norm(r[0]);
      if (/^notes:?$/.test(label)) break;
      for (const [key, want] of Object.entries(BS_LINES)) {
        if (found[key]) continue;
        const w = norm(want);
        // "Total liabilities" must not match "Total liabilities & equity".
        if (label === w || (label.startsWith(w) && !(key === "totalLiabilities" && label.includes("equity")))) {
          found[key] = dateCols.map((c) => (isNum(r[c]) ? r[c] : 0));
          break;
        }
      }
    }
    const bs = { dates };
    for (const key of Object.keys(BS_LINES)) {
      if (!found[key]) warn(`Balance sheet: line "${BS_LINES[key]}" not found; treated as $0.`);
      bs[key] = found[key] || [0, 0];
    }
    return bs;
  }

  // ---------- monthly car counts & passes ----------
  function parseMonthly(sheet, warn) {
    const rows = sheet.rows;
    const h = rows.findIndex((r) => r && norm(r[0]) === "month");
    if (h < 0) throw new Error(`"${sheet.name}": can't find the header row starting with "Month".`);
    const hdr = rows[h].map(norm);
    const col = (want) => {
      const i = hdr.findIndex((c) => c.startsWith(norm(want)));
      if (i < 0) warn(`Car counts: column "${want}" not found.`);
      return i;
    };
    const c = {
      fy: col("Fiscal year"), siteCars: col("Site car count"), companyCars: col("Company car count"),
      sitePasses: col("Site unlimited passes"), companyPasses: col("Company unlimited passes"),
    };
    const months = [];
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const fy = String(r[c.fy] || "").trim().toUpperCase();
      if (fy !== "PY" && fy !== "CY") continue;
      const label = r[0] instanceof Date ? r[0].toLocaleString("en-US", { month: "short", year: "numeric" }) : String(r[0]).trim();
      months.push({
        label, period: fy === "PY" ? PY : CY,
        siteCars: r[c.siteCars], companyCars: r[c.companyCars],
        sitePasses: r[c.sitePasses], companyPasses: r[c.companyPasses],
      });
    }
    if (months.length !== 24) warn(`Car counts: expected 24 monthly rows (12 per year), found ${months.length}.`);
    return months;
  }

  // ---------- subtotal checks ----------
  // Walks the income statement like an outline: a label with no amounts opens a
  // group, account lines add to the open group, and "Total - <label>" closes it.
  // Each closed total must equal the sum of its lines (including nested totals).
  // Computed lines without an account number (Gross Profit, Net Income...) are
  // checked separately in runChecks, so they are skipped here.
  function subtotalChecks(is) {
    const results = [];                    // { label, period, sum, reported }
    const stack = [];                      // open groups: { key, sum: [py, cy] }
    const addTo = (node, vals) => vals.forEach((v, p) => { node.sum[p] += v || 0; });
    for (const line of is.lines) {
      const hasVals = line.values.some((v) => v != null);
      if (/^total - /i.test(line.label)) {
        const key = norm(line.label.slice(8));
        const at = stack.map((n) => n.key).lastIndexOf(key);
        if (at < 0) continue;
        while (stack.length - 1 > at) {     // groups that never got a total roll into their parent
          const open = stack.pop();
          addTo(stack[stack.length - 1], open.sum);
        }
        const node = stack.pop();
        [0, 1].forEach((p) => results.push({ label: line.label, period: p, sum: node.sum[p], reported: line.values[p] || 0 }));
        if (stack.length) addTo(stack[stack.length - 1], line.values);
      } else if (!hasVals) {
        stack.push({ key: norm(line.label), sum: [0, 0] });
      } else if (line.code && stack.length) {
        addTo(stack[stack.length - 1], line.values);
      }
    }
    return results;
  }

  // ---------- tie-out checks ----------
  function runChecks(is, bs, months) {
    const checks = [];
    const subs = subtotalChecks(is);
    for (const p of [PY, CY]) {
      const mine = subs.filter((s) => s.period === p);
      const bad = mine.filter((s) => Math.abs(s.sum - s.reported) > 1.0);
      checks.push({ name: `Every income statement subtotal equals the sum of its lines (${mine.length} subtotals)`,
        period: is.periods[p].label, ok: bad.length === 0, a: mine.length - bad.length, b: mine.length, diff: bad.length ? -bad.length : 0, unit: "count" });
      bad.forEach((s) => checks.push({ name: `${s.label}: lines add up to the subtotal`, period: is.periods[p].label,
        ok: false, a: s.sum, b: s.reported, diff: s.sum - s.reported, unit: "$" }));
    }
    const tol = 1.0;   // dollars
    const add = (name, a, b, period, unit = "$") => {
      const ok = a != null && b != null && Math.abs(a - b) <= (unit === "$" ? tol : 0.5);
      checks.push({ name, period, ok, a, b, diff: a != null && b != null ? a - b : null, unit });
    };
    const P = [is.periods[0].label, is.periods[1].label];
    const D = bs.dates;
    for (const p of [PY, CY]) {
      add("Revenue lines add up to total revenue",
        is.revenue.carWashTotal[p] + is.revenue.deferredTotal[p] + is.revenue.fleet[p] + is.revenue.allowances[p], is.revenue.total[p], P[p]);
      add("Revenue − cost of sales = gross profit", is.revenue.total[p] - is.cogs.total[p], is.grossProfit[p], P[p]);
      add("Gross profit − operating expenses = 4-wall income", is.grossProfit[p] - is.operatingExpenses[p], is.fourWall[p], P[p]);
      add("4-wall income − G&A = net ordinary income", is.fourWall[p] - is.ga[p], is.netOrdinary[p], P[p]);
      add("Net ordinary + other income − other expense = net income",
        is.netOrdinary[p] + is.otherIncome[p] - is.otherExpense[p], is.netIncome[p], P[p]);
      add("Total assets = total liabilities + equity", bs.totalAssets[p], bs.totalLiabEquity[p], D[p]);
      add("Current asset lines add up", bs.cash[p] + bs.receivables[p] + bs.inventory[p] + bs.prepaids[p], bs.totalCurrentAssets[p], D[p]);
      add("Property & equipment lines add up", bs.land[p] + bs.buildings[p] + bs.equipment[p] + bs.accumDep[p], bs.netPPE[p], D[p]);
      add("Liability lines add up",
        bs.payables[p] + bs.creditCards[p] + bs.accrued[p] + bs.deferredRevenue[p] + bs.leaseLiabilities[p] + bs.debt[p], bs.totalLiabilities[p], D[p]);
      add("Equity lines add up", bs.ownersCapital[p] + bs.retainedEarnings[p] + bs.homeOffice[p], bs.totalEquity[p], D[p]);
      const ms = months.filter((m) => m.period === p);
      if (ms.length) {
        add("Monthly car counts add up to the annual count", ms.reduce((s, m) => s + (m.siteCars || 0), 0), is.carCount[p], P[p], "count");
        add("Monthly unlimited passes average to the annual figure",
          ms.reduce((s, m) => s + (m.sitePasses || 0), 0) / ms.length, is.unlimitedPasses[p], P[p], "count");
      }
    }
    return checks;
  }

  // ---------- entry point ----------
  // A workbook written by a script (not saved in Excel) can contain formulas with
  // no calculated results. Those cells would read as blank, so stop with a clear message.
  function assertFormulaResults(wb, sheetName) {
    const ws = wb.Sheets[sheetName];
    let formulas = 0, missing = 0;
    for (const [addr, c] of Object.entries(ws)) {
      if (addr[0] === "!" || !c.f) continue;
      formulas++;
      if (c.t === "z" || c.v == null) missing++;
    }
    if (formulas > 0 && missing / formulas > 0.5) {
      throw new Error(`the "${sheetName}" tab has ${missing} formulas with no saved results, so its numbers would read as blank. ` +
        "Open the workbook in Excel or Google Sheets, save it, and upload it again.");
    }
  }

  function parse(arrayBuffer, fileName) {
    const wb = XLSX.read(arrayBuffer, { type: "array", cellDates: true, sheetStubs: true });
    const warnings = [];
    const warn = (m) => warnings.push(m);
    const isSheet = findSheet(wb, "Income Statement");
    const bsSheet = findSheet(wb, "Balance Sheet");
    const mSheet = findSheet(wb, "Car Counts & Passes", "Car Counts");
    const missing = [!isSheet && "Income Statement", !bsSheet && "Balance Sheet", !mSheet && "Car Counts & Passes"].filter(Boolean);
    if (missing.length) throw new Error(`This workbook is missing the tab(s): ${missing.join(", ")}. Found: ${wb.SheetNames.join(", ")}.`);
    [isSheet, bsSheet, mSheet].forEach((s) => assertFormulaResults(wb, s.name));

    const is = parseIncomeStatement(isSheet, warn);
    const bs = parseBalanceSheet(bsSheet, warn);
    const months = parseMonthly(mSheet, warn);
    const title = String((isSheet.rows[0] || [])[0] || "").replace(/\s*-\s*Income Statement\s*$/i, "").trim();
    return {
      fileName,
      site: title || "CleanCar site",
      fy: is.periods.map((p) => (p.fy ? `FY${p.fy}` : p.label)),
      is, bs, months,
      checks: runChecks(is, bs, months),
      warnings,
    };
  }

  return { parse, PY, CY };
})();
