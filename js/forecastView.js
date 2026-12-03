// 5-Year Forecast tab: assumptions panel, projected statements, FCF and DCF.
window.CC = window.CC || {};

CC.forecastView = (function () {
  const $ = (sel) => document.querySelector(sel);
  const f = { a: null };   // current assumptions

  // Assumption definitions. src: where the default comes from.
  //   workbook = calculated from the uploaded file, file = project reference files,
  //   linked = taken live from the Cost of Capital tab, assumption = team judgment.
  const FIELDS = [
    { group: "Revenue drivers", key: "memberGrowth", label: "Unlimited member growth", unit: "pct", perYear: true,
      src: "mixed", note: (b) => `Year 1 = September exit members (${CC.fmt.num(b.exitMembers)}) vs. the year's average (${CC.fmt.num(b.members)}), i.e. holding the September level all year. Years 2–5 taper (team assumption).` },
    { group: "Revenue drivers", key: "priceGrowth", label: "Membership price growth (per member per month)", unit: "pct", src: "file", note: () => "CPI 2.7% (Raymond James, Dec 2025, p.10)." },
    { group: "Revenue drivers", key: "singleWashGrowth", label: "Single-wash revenue growth", unit: "pct", src: "assumption",
      note: (b) => `Team assumption: customers keep shifting to memberships, more slowly than last year (${CC.fmt.change(b.priorSingle, b.single)}).` },
    { group: "Revenue drivers", key: "otherRevGrowth", label: "Other revenue growth (washbooks, fleet, net of refunds)", unit: "pct", src: "file", note: () => "CPI 2.7% (Raymond James)." },
    { group: "Costs", key: "wageGrowth", label: "Site labor growth", unit: "pct", src: "file", note: () => "Hourly earnings growth 3.5% (Raymond James, Dec 2025, p.10). Labor is treated as fixed: it doesn't rise with members." },
    { group: "Costs", key: "otherCogsPct", label: "Chemicals & supplies (% of revenue)", unit: "pct", src: "workbook", note: () => "Base-year cost of sales other than labor ÷ revenue." },
    { group: "Costs", key: "costInflation", label: "Site operating expense and G&A growth", unit: "pct", src: "file", note: () => "CPI 2.7% (Raymond James)." },
    { group: "Capital & financing", key: "capexPct", label: "Capital spending (% of revenue)", unit: "pct", src: "assumption", note: () => "Team assumption for maintenance capex; the workbook has no capex plan." },
    { group: "Capital & financing", key: "depRate", label: "Depreciation rate (% of gross buildings & equipment)", unit: "pct", src: "workbook", note: () => "Base-year depreciation ÷ gross buildings and equipment." },
    { group: "Capital & financing", key: "principalRepayment", label: "Scheduled debt repayment per year", unit: "usd", src: "assumption", note: () => "The workbook has no repayment schedule, so existing debt is held flat." },
    { group: "Capital & financing", key: "distributions", label: "Owner distributions per year", unit: "usd", src: "assumption", note: () => "None assumed while the site loses money." },
    { group: "Capital & financing", key: "entityTax", label: "Entity income tax rate (statements)", unit: "pct", src: "workbook", note: () => "0%: CleanCar is a pass-through LLC and the books record essentially no income tax." },
    { group: "Working capital", key: "cashPct", label: "Minimum operating cash (% of revenue)", unit: "pct", src: "workbook", note: () => "Base-year cash ÷ revenue." },
    { group: "Working capital", key: "dso", label: "Days sales outstanding", unit: "days", src: "workbook", note: () => "Base year, from the Working Capital tab." },
    { group: "Working capital", key: "dio", label: "Days inventory outstanding", unit: "days", src: "workbook", note: () => "Base year, from the Working Capital tab." },
    { group: "Working capital", key: "prepaidPct", label: "Prepaid expenses (% of revenue)", unit: "pct", src: "workbook", note: () => "Base-year ratio." },
    { group: "Working capital", key: "creditCardPct", label: "Credit cards payable (% of revenue)", unit: "pct", src: "workbook", note: () => "Base-year ratio. Accounts payable is held at its base-year balance because it is negative." },
    { group: "Working capital", key: "accruedPct", label: "Accrued liabilities (% of revenue)", unit: "pct", src: "workbook", note: () => "Base-year ratio." },
    { group: "Working capital", key: "deferredPctOfMembership", label: "Deferred revenue (% of membership revenue)", unit: "pct", src: "workbook", note: () => "Prepaid memberships and washbooks grow with membership revenue." },
    { group: "Valuation", key: "terminalGrowth", label: "Terminal growth after year 5", unit: "pct", src: "file", note: () => "CPI 2.7% (Raymond James): long-run growth no faster than inflation." },
  ];
  const TAG = { workbook: "workbook", file: "file", assumption: "assumption", mixed: "workbook + assumption", linked: "linked" };

  function defaults() {
    const { model, market } = CC.ui.state;
    const b = CC.forecast.baseYear(model);
    const I = (market && market.inputs) || {};
    const cpi = I.cpi_inflation ? I.cpi_inflation.value : 0.027;
    const wage = I.wage_growth ? I.wage_growth.value : 0.035;
    return {
      memberGrowth: [b.exitMembers / b.members - 1, 0.08, 0.06, 0.04, 0.03],
      priceGrowth: cpi, singleWashGrowth: -0.10, otherRevGrowth: cpi,
      wageGrowth: wage, otherCogsPct: b.otherCogs / b.revenue, costInflation: cpi,
      capexPct: 0.03, depRate: b.depreciation / b.grossDepreciable,
      principalRepayment: 0, distributions: 0, entityTax: 0,
      cashPct: b.cash / b.revenue, dso: (b.ar / b.revenue) * 365, dio: (b.inventory / b.cogs) * 365,
      prepaidPct: b.prepaids / b.revenue, creditCardPct: b.creditCards / b.revenue, accruedPct: b.accrued / b.revenue,
      deferredPctOfMembership: b.deferred / b.membership,
      terminalGrowth: cpi,
    };
  }

  // Values linked live from the Cost of Capital tab.
  function linked() {
    const x = CC.ui.state.inputs || {};
    return { kd: x.kd, nopatTax: x.siteTax, wacc: CC.ui.currentWacc() };
  }

  function reset() { f.a = defaults(); }

  function fieldInput(fd, value, idx) {
    const v = value == null ? "" : fd.unit === "pct" ? +(value * 100).toFixed(2) : fd.unit === "usd" ? Math.round(value) : +value.toFixed(1);
    return `<input type="number" step="any" data-fkey="${fd.key}" ${idx != null ? `data-idx="${idx}"` : ""} data-unit="${fd.unit}" value="${v}">`;
  }

  function render() {
    const fmt = CC.fmt;
    const b = CC.forecast.baseYear(CC.ui.state.model);
    const fy0 = CC.ui.state.model.is.periods[1].fy;
    const groups = [...new Set(FIELDS.map((x) => x.group))];
    const unitLabel = (u) => (u === "pct" ? "%" : u === "days" ? "days" : u === "usd" ? "$" : "");
    $("#tab-forecast").innerHTML = `
      <div class="kpis" id="fc-kpis"></div>
      <div class="grid2">
        <div class="card"><h3>Revenue mix and EBITDA</h3><div class="chart-box"><canvas id="ch-fc-rev"></canvas></div></div>
        <div class="card"><h3>Unlimited members and funding need</h3><div class="chart-box"><canvas id="ch-fc-mem"></canvas></div></div>
      </div>
      <details class="card assumptions" open>
        <summary><h3>Assumptions</h3><span class="note">Every value can be changed. Tags show where each default came from.</span></summary>
        <div class="assume-grid">${groups.map((g) => `
          <div class="assume-group"><h4>${g}</h4>
            <table class="inputs"><tbody>${FIELDS.filter((x) => x.group === g).map((fd) => {
              const labelHtml = `${fd.label}<div class="src-note"><span class="src-tag ${fd.src === "mixed" ? "workbook" : fd.src}">${TAG[fd.src]}</span> ${fd.note(b)}</div>`;
              return fd.perYear
                ? `<tr><td class="in-label" colspan="2">${labelHtml}
                     <div class="per-year">${f.a[fd.key].map((v, i) => `<label>FY${fy0 + i + 1}<span>${fieldInput(fd, v, i)}%</span></label>`).join("")}</div></td></tr>`
                : `<tr><td class="in-label">${labelHtml}</td>
                     <td class="in-field">${fd.unit === "usd" ? "<span>$</span>" : ""}${fieldInput(fd, f.a[fd.key])}${fd.unit !== "usd" ? `<span>${unitLabel(fd.unit)}</span>` : ""}</td></tr>`;
            }).join("")}
            </tbody></table>
          </div>`).join("")}
          <div class="assume-group"><h4>Linked from Cost of Capital</h4>
            <table class="inputs"><tbody id="fc-linked"></tbody></table>
          </div>
        </div>
        <button class="btn-secondary" id="fc-reset">Reset forecast assumptions</button>
      </details>
      <div id="fc-tables"></div>`;

    document.querySelectorAll("#tab-forecast input[data-fkey]").forEach((el) => el.addEventListener("input", () => {
      const n = parseFloat(el.value);
      const val = isFinite(n) ? (el.dataset.unit === "pct" ? n / 100 : n) : null;
      if (el.dataset.idx != null) f.a[el.dataset.fkey][+el.dataset.idx] = val;
      else f.a[el.dataset.fkey] = val;
      update();
    }));
    $("#fc-reset").addEventListener("click", () => { reset(); render(); });
    update();
  }

  function update() {
    if (!f.a || !$("#fc-tables")) return;
    const fmt = CC.fmt;
    const L = linked();
    $("#fc-linked").innerHTML = `
      <tr><td class="in-label">Interest rate on debt and new funding</td><td>${fmt.pct(L.kd, 2)}</td></tr>
      <tr><td class="in-label">Tax rate for NOPAT / free cash flow</td><td>${fmt.pct(L.nopatTax, 1)}</td></tr>
      <tr><td class="in-label">Discount rate (WACC)</td><td>${fmt.pct(L.wacc, 2)}</td></tr>`;
    const a = { ...f.a, ...L };
    const missing = Object.entries(a).filter(([, v]) => v == null || (Array.isArray(v) && v.some((x) => x == null))).map(([k]) => k);
    if (missing.length) {
      $("#fc-tables").innerHTML = `<div class="card error">Missing input(s): ${missing.join(", ")}. Check this tab's assumptions and the Cost of Capital tab.</div>`;
      $("#fc-kpis").innerHTML = "";
      return;
    }
    const r = CC.forecast.run(CC.ui.state.model, a);
    f.result = r;
    renderOutputs(r, a);
  }

  function renderOutputs(r, a) {
    const fmt = CC.fmt;
    const { years, valuation: v, memberEconomics: me } = r;
    const fy0 = CC.ui.state.model.is.periods[1].fy;
    const labels = years.map((_, i) => (i === 0 ? `FY${fy0}A` : `FY${fy0 + i}E`));
    const last = years[years.length - 1], first = years[1];
    const cagr = Math.pow(last.revenue / years[0].revenue, 1 / (years.length - 1)) - 1;
    const maxEfn = Math.max(...years.map((y) => y.efn || 0));
    const balanceOk = years.slice(1).every((y) => Math.abs(y.balanceCheck) < 0.5);
    const cashOk = years.slice(1).every((y) => Math.abs(y.cashCheck) < 0.5);
    const { kpi } = CC.ui;

    $("#fc-kpis").innerHTML = `
      ${kpi(`Members ${labels[5]}`, fmt.num(last.members), `${fmt.num(years[0].members)} in ${labels[0]}`, "up")}
      ${kpi(`Revenue ${labels[5]}`, fmt.usdShort(last.revenue), `${fmt.pct(cagr)} a year`, cagr >= 0 ? "up" : "down")}
      ${kpi("Membership share of revenue", fmt.pct(last.membershipShare), `${fmt.pct(years[0].membership / years[0].revenue)} in ${labels[0]}`, "up")}
      ${kpi(`EBITDA margin ${labels[5]}`, fmt.pct(last.ebitdaMargin), `${fmt.pct(first.ebitdaMargin)} in ${labels[1]}`, last.ebitdaMargin >= first.ebitdaMargin ? "up" : "down")}
      ${kpi(`Net income ${labels[5]}`, fmt.usdShort(last.netIncome), `${fmt.usdShort(first.netIncome)} in ${labels[1]}`, last.netIncome >= 0 ? "up" : "down")}
      ${kpi("Peak external funds needed", fmt.usdShort(maxEfn), maxEfn > 0 ? "new borrowing over 5 years" : "no new funding needed", maxEfn > 0 ? "down" : "up")}
      ${kpi("Site value (DCF at WACC)", v.ev != null ? fmt.usdShort(v.ev) : "n/a", v.evToNextEbitda ? `${fmt.num(v.evToNextEbitda, 1)}× ${labels[1]} EBITDA` : "", "")}
      ${kpi("Model checks", balanceOk && cashOk ? "✓ Balanced" : "✗ Check", "balance sheet and cash flow tie", balanceOk && cashOk ? "up" : "down")}`;

    // ---- tables
    const head = `<thead><tr><th></th>${labels.map((l, i) => `<th class="${i === 0 ? "actual" : ""}">${l}</th>`).join("")}</tr></thead>`;
    const row = (label, key, opt = {}) => {
      const vals = years.map((y, i) => (opt.skipBase && i === 0 ? null : opt.fn ? opt.fn(y, i) : y[key]));
      const cell = (x, i) => (opt.skipBase && i === 0 ? "" : x == null || !isFinite(x) ? "n/a" :
        opt.pct ? fmt.pct(x) : opt.num ? fmt.num(x, opt.digits || 0) : opt.ratio ? `${fmt.num(x, 1)}×` : fmt.usd(x));
      return `<tr class="${opt.cls || ""}"><td>${label}</td>${vals.map((x, i) => `<td class="${i === 0 ? "actual" : ""}">${cell(x, i)}</td>`).join("")}</tr>`;
    };
    const sec = (t) => `<tr class="section"><td colspan="${labels.length + 1}">${t}</td></tr>`;
    const check = (label, key) => `<tr class="check-row"><td>${label}</td>${years.map((y, i) =>
      `<td class="${i === 0 ? "actual" : ""}">${i === 0 ? "" : Math.abs(y[key]) < 0.5 ? "✓ 0" : `✗ ${fmt.usd(y[key], 2)}`}</td>`).join("")}</tr>`;

    $("#fc-tables").innerHTML = `
      <div class="card">
        <h3>Forecast income statement</h3>
        <table class="fin fc">${head}<tbody>
          ${sec("Membership drivers")}
          ${row("Average unlimited members", "members", { num: true })}
          ${row("Membership revenue per member per month", "price", { fn: (y) => y.price, num: true, digits: 2 })}
          ${sec("Revenue")}
          ${row("Membership revenue", "membership")}
          ${row("Single washes", "single")}
          ${row("Other revenue (washbooks, fleet, net of refunds)", "other")}
          ${row("Total revenue", "revenue", { cls: "subtotal" })}
          ${row("Site labor", "labor")}
          ${row("Chemicals & supplies", "otherCogs")}
          ${row("Gross profit", "grossProfit", { cls: "subtotal" })}
          ${row("Site operating expenses", "opex")}
          ${row("4-wall operating income", "fourWall", { cls: "subtotal" })}
          ${row("General & administrative (incl. allocated overhead)", "ga")}
          ${row("EBITDA", "ebitda", { cls: "subtotal" })}
          ${row("Depreciation", "depreciation")}
          ${row("EBIT", "ebit", { cls: "subtotal" })}
          ${row("Interest expense", "interest")}
          ${row("Income tax (entity level)", "tax", { skipBase: true })}
          ${row("Net income", "netIncome", { cls: "subtotal" })}
          ${row("EBITDA margin", "ebitdaMargin", { pct: true, fn: (y) => y.ebitda / y.revenue })}
        </tbody></table>
        <p class="note">${labels[0]} is actual. Its EBITDA and net income include one-time items (gain on asset sale, implementation costs) that the forecast leaves out, so gross profit, 4-wall income and G&A are the cleaner comparisons. Interest is charged on each year's beginning debt and EFN balances.
        Each 100 additional members adds about <strong>${fmt.usd(me.revenuePer100)}</strong> of revenue and <strong>${fmt.usd(me.ebitdaPer100)}</strong> of EBITDA a year, because labor and most site costs are fixed.</p>
      </div>

      <div class="card">
        <h3>Forecast balance sheet</h3>
        <table class="fin fc">${head}<tbody>
          ${row("Cash (minimum operating cash + any surplus)", "cash")}
          ${row("Accounts receivable", "ar")}
          ${row("Inventory & site supplies", "inventory")}
          ${row("Prepaid expenses", "prepaids")}
          ${row("Net property & equipment", "netPPE")}
          ${row("Other assets", "otherAssets")}
          ${row("Total assets", "totalAssets", { cls: "subtotal" })}
          ${row("Accounts payable (held flat)", "ap")}
          ${row("Credit cards payable", "creditCards")}
          ${row("Accrued liabilities", "accrued")}
          ${row("Deferred revenue (prepaid memberships)", "deferred")}
          ${row("Operating lease liabilities", "leases")}
          ${row("Notes payable & long-term debt", "debt")}
          ${row("External funds needed (EFN plug)", "efn", { cls: "plug" })}
          ${row("Total equity", "equity")}
          ${row("Total liabilities & equity", "totalLiabEquity", { cls: "subtotal", fn: (y, i) => (i === 0 ? y.totalAssets : y.totalLiabEquity) })}
          ${check("Balance check (assets − liabilities − equity)", "balanceCheck")}
          ${row("New external funds needed this year", "newEfn", { skipBase: true })}
        </tbody></table>
        <p class="note">EFN plug: each year, if projected assets exceed liabilities plus equity, the gap is borrowed at the site's cost of debt; if there is a surplus, it is held as extra cash.</p>
      </div>

      <div class="card">
        <h3>Forecast cash flow statement</h3>
        <table class="fin fc">${head}<tbody>
          ${row("Net income", "netIncome", { skipBase: true })}
          ${row("+ Depreciation", "depreciation", { skipBase: true })}
          ${row("+/− Change in working capital and other", "", { skipBase: true, fn: (y) => y.cfo - y.netIncome - y.depreciation })}
          ${row("Cash flow from operations", "cfo", { skipBase: true, cls: "subtotal" })}
          ${row("− Capital spending", "cfi", { skipBase: true })}
          ${row("Cash flow from investing", "cfi", { skipBase: true, cls: "subtotal" })}
          ${row("+ Change in debt", "", { skipBase: true, fn: (y, i) => (i ? y.debt - years[i - 1].debt : 0) })}
          ${row("+ Change in EFN borrowing", "newEfn", { skipBase: true })}
          ${row("− Owner distributions", "", { skipBase: true, fn: (y) => -y.distributions })}
          ${row("Cash flow from financing", "cff", { skipBase: true, cls: "subtotal" })}
          ${row("Net change in cash", "netCashChange", { skipBase: true, cls: "subtotal" })}
          ${row("Ending cash", "cash")}
          ${check("Cash check (net change − change in balance sheet cash)", "cashCheck")}
        </tbody></table>
      </div>

      <div class="card">
        <h3>Free cash flow and site value</h3>
        <table class="fin fc">${head}<tbody>
          ${row("EBIT", "ebit", { skipBase: true })}
          ${row(`− Taxes on EBIT at ${fmt.pct(a.nopatTax, 1)}`, "", { skipBase: true, fn: (y) => y.nopat - y.ebit })}
          ${row("NOPAT", "nopat", { skipBase: true, cls: "subtotal" })}
          ${row("+ Depreciation", "depreciation", { skipBase: true })}
          ${row("− Capital spending", "capex", { skipBase: true, fn: (y) => -y.capex })}
          ${row("− Increase in net operating working capital", "", { skipBase: true, fn: (y, i) => -(y.nowc - years[i - 1].nowc) })}
          ${row("Free cash flow", "fcf", { skipBase: true, cls: "subtotal" })}
          ${row(`PV at WACC ${fmt.pct(a.wacc, 2)}`, "", { skipBase: true, fn: (y, i) => (i ? v.pvFcf[i - 1] : null) })}
          ${sec("Ratios")}
          ${row("Debt + EFN ÷ EBITDA", "debtToEbitda", { skipBase: true, ratio: true })}
          ${row("EBITDA ÷ interest", "interestCoverage", { skipBase: true, ratio: true })}
        </tbody></table>
        <table class="fin valuation">
          <tbody>
            <tr><td>PV of free cash flow, ${labels[1]}–${labels[5]}</td><td>${fmt.usd(v.pvFcf.reduce((s, x) => s + x, 0))}</td></tr>
            <tr><td>Steady-state free cash flow after ${labels[5]} (capital spending = depreciation)</td><td>${fmt.usd(v.terminalFcf)}</td></tr>
            <tr><td>Terminal value at ${labels[5]} (growth ${fmt.pct(a.terminalGrowth)})</td><td>${fmt.usd(v.terminal)}</td></tr>
            <tr><td>PV of terminal value (${v.terminalShare != null ? fmt.pct(v.terminalShare, 0) : "n/a"} of total)</td><td>${fmt.usd(v.pvTerminal)}</td></tr>
            <tr class="subtotal"><td>Enterprise value of the site</td><td>${fmt.usd(v.ev)}</td></tr>
            <tr><td>− Net debt at ${labels[0]} (debt + leases − cash)</td><td>${fmt.usd(-v.netDebt)}</td></tr>
            <tr class="subtotal"><td>Equity value</td><td>${fmt.usd(v.equityValue)}</td></tr>
          </tbody>
        </table>
        <p class="note">Free cash flow = EBIT × (1 − tax) + depreciation − capital spending − increase in net operating working capital (minimum cash + receivables + inventory + prepaids − payables, credit cards, accruals and deferred revenue). Taxes use the ${fmt.pct(a.nopatTax, 1)} rate from the Cost of Capital tab so the cash flows match the discount rate, even though the LLC itself pays no entity tax.
        The terminal value uses a steady-state cash flow in which capital spending equals depreciation. During the forecast, capital spending (${fmt.pct(a.capexPct)} of revenue) is below depreciation, which boosts years 1–5 cash flow but can't continue indefinitely.</p>
      </div>`;

    // ---- charts
    const { chart, COLORS } = CC.ui;
    chart("ch-fc-rev", {
      data: {
        labels,
        datasets: [
          { type: "bar", label: "Membership", data: years.map((y) => y.membership), backgroundColor: COLORS.cy, stack: "rev" },
          { type: "bar", label: "Single washes", data: years.map((y) => y.single), backgroundColor: COLORS.py, stack: "rev" },
          { type: "bar", label: "Other", data: years.map((y) => y.other), backgroundColor: "#c9d3df", stack: "rev" },
          { type: "line", label: "EBITDA", data: years.map((y) => y.ebitda), borderColor: COLORS.accent, backgroundColor: COLORS.accent, tension: 0.2 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } },
        scales: { y: { stacked: true, grid: { color: COLORS.grid }, ticks: { callback: (x) => fmt.usdShort(x) } }, x: { stacked: true, grid: { display: false } } },
      },
    });
    chart("ch-fc-mem", {
      data: {
        labels,
        datasets: [
          { type: "line", label: "Average members", data: years.map((y) => y.members), borderColor: COLORS.cy, backgroundColor: COLORS.cy, yAxisID: "m", tension: 0.2 },
          { type: "bar", label: "EFN balance", data: years.map((y) => y.efn), backgroundColor: "#f3c9a0", yAxisID: "d" },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } },
        scales: {
          m: { position: "left", title: { display: true, text: "Members" }, grid: { color: COLORS.grid } },
          d: { position: "right", title: { display: true, text: "EFN ($)" }, grid: { display: false }, ticks: { callback: (x) => fmt.usdShort(x) } },
          x: { grid: { display: false } },
        },
      },
    });
  }

  return { reset, render, update, get result() { return f.result; }, get assumptions() { return f.a; } };
})();
