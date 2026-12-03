// App shell: file loading, tabs, and rendering of each tab.
// The workbook is read with FileReader in this tab only; nothing is sent over the network.
window.CC = window.CC || {};

(function () {
  const $ = (sel) => document.querySelector(sel);
  const { fmt } = CC;
  const state = { model: null, market: null, inputs: null, charts: {} };
  CC.state = state;

  const COLORS = { py: "#9db4cf", cy: "#0b5cab", accent: "#e07b00", good: "#1a7f37", bad: "#c62828", grid: "#e3e7ee" };

  // ---------- startup ----------
  document.addEventListener("DOMContentLoaded", async () => {
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    try {
      const [market, mcw, industry] = await Promise.all(["data/market-inputs.json", "data/mcw-benchmark.json", "data/industry-benchmarks.json"].map((u) => fetch(u).then((r) => r.json())));
      state.market = market;
      state.mcw = mcw;
      state.industry = industry;
    } catch (e) {
      setStatus("Could not load the built-in market and benchmark data (data/*.json). Open the app from its web address, not as a file.", true);
    }
    wireUpload();
    wireTabs();
  });

  function setStatus(msg, isError) {
    const el = $("#upload-status");
    el.textContent = msg;
    el.classList.toggle("error", !!isError);
  }

  function wireUpload() {
    const input = $("#file-input");
    const zone = $("#dropzone");
    input.addEventListener("change", () => input.files[0] && readFile(input.files[0]));
    ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("drag"); }));
    ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("drag"); }));
    zone.addEventListener("drop", (e) => e.dataTransfer.files[0] && readFile(e.dataTransfer.files[0]));
  }

  function readFile(file) {
    setStatus(`Reading ${file.name}…`);
    const reader = new FileReader();
    reader.onload = () => CC.loadWorkbook(reader.result, file.name);
    reader.onerror = () => setStatus("The file could not be read.", true);
    reader.readAsArrayBuffer(file);
  }

  // Public so the same path handles a dropped file or a file picked from disk.
  CC.loadWorkbook = function (arrayBuffer, fileName) {
    try {
      const model = CC.parser.parse(arrayBuffer, fileName);
      state.model = model;
      state.inputs = defaultInputs(model);
      state.credit = defaultCredit(model);
      state.apDays = null;   // adjusted-payables input starts empty for each workbook
      const failed = model.checks.filter((c) => !c.ok).length;
      setStatus(`Loaded ${fileName}: ${model.site}, ${model.fy[0]} vs ${model.fy[1]}.` +
        (failed ? ` ${failed} data check(s) need attention, see Data Checks.` : " All data checks pass."), failed > 0);
      $("#site-subtitle").textContent = `${model.site} · ${model.is.periods[0].label} vs ${model.is.periods[1].label}`;
      $("#tabs").hidden = false;
      $("#upload").classList.add("compact");
      renderAll();
      showTab("overview");
      return model;
    } catch (e) {
      console.error(e);
      // Clear any earlier workbook so its numbers can't be mistaken for this file's.
      state.model = null;
      $("#tabs").hidden = true;
      document.querySelectorAll(".tab").forEach((s) => { s.hidden = true; });
      $("#upload").classList.remove("compact");
      $("#site-subtitle").textContent = "Upload a site workbook to begin";
      setStatus(`Couldn't read ${fileName}: ${e.message}`, true);
      return null;
    }
  };

  function wireTabs() {
    $("#tabs").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-tab]");
      if (b) showTab(b.dataset.tab);
    });
  }
  function showTab(name) {
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    document.querySelectorAll(".tab").forEach((s) => (s.hidden = s.id !== `tab-${name}`));
    if (name === "benchmark" && state.model) CC.benchmark.render();   // picks up the latest forecast DCF
    if (name === "overview" && state.model) renderRecs();             // picks up assumption changes made in other tabs
  }

  function renderAll() {
    renderOverview();
    renderWacc();
    renderWc();
    CC.forecastView.reset();
    CC.forecastView.render();
    CC.benchmark.render();
    renderChecks();
    renderRecs();   // last: it draws on every other tab's results
  }

  // Current WACC and site tax rate from the Cost of Capital tab (used by other tabs).
  function currentWacc() {
    const x = state.inputs;
    const ready = x && Object.values(x).every((v) => v != null);
    return ready ? CC.wacc.compute(x).wacc : null;
  }

  // Shared helpers for tabs that live in their own files (forecastView.js).
  CC.ui = { state, chart: (id, cfg) => chart(id, cfg), kpi: (...a) => kpi(...a), currentWacc, COLORS };

  // ---------- shared bits ----------
  function chart(id, config) {
    if (state.charts[id]) state.charts[id].destroy();
    const ctx = document.getElementById(id);
    state.charts[id] = new Chart(ctx, config);
  }
  const kpi = (label, value, sub, tone) =>
    `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div>` +
    `<div class="kpi-sub ${tone || ""}">${sub || ""}</div></div>`;
  const tone = (prior, current, higherIsBetter = true) =>
    current == null || prior == null ? "" : (current >= prior) === higherIsBetter ? "up" : "down";

  // ---------- overview ----------
  function renderOverview() {
    const { is, fy, months } = state.model;
    const [p, c] = [0, 1];
    const rev = is.revenue.total, cars = is.carCount, mem = is.unlimitedPasses;
    const fourWallMargin = is.fourWall.map((v, i) => v / rev[i]);
    const ebitdaMargin = is.ebitda.map((v, i) => v / rev[i]);
    const memShare = is.membershipRevenue.map((v, i) => v / rev[i]);
    const revPerCar = rev.map((v, i) => v / cars[i]);
    const memRevPerMember = is.membershipRevenue.map((v, i) => v / mem[i] / 12);

    const rows = [
      ["Total revenue", rev],
      ["Membership revenue (monthly + annual unlimited)", is.membershipRevenue],
      ["Single washes", is.revenue.singleWashes],
      ["Cost of sales", is.cogs.total],
      ["Gross profit", is.grossProfit],
      ["Site operating expenses", is.operatingExpenses],
      ["4-wall operating income", is.fourWall],
      ["General & administrative (incl. allocated overhead)", is.ga],
      ["Rent expense", is.rentExpense],
      ["Interest expense", is.interestExpense],
      ["Depreciation", is.depreciation],
      ["Net income", is.netIncome],
      ["EBITDA", is.ebitda],
    ];

    $("#tab-overview").innerHTML = `
      <div class="card recs" id="recs"></div>
      <div class="kpis">
        ${kpi(`Revenue ${fy[c]}`, fmt.usdShort(rev[c]), `${fmt.change(rev[p], rev[c])} vs ${fy[p]}`, tone(rev[p], rev[c]))}
        ${kpi("Avg. unlimited members", fmt.num(mem[c]), `${fmt.change(mem[p], mem[c])} vs ${fy[p]}`, tone(mem[p], mem[c]))}
        ${kpi("Membership share of revenue", fmt.pct(memShare[c]), `${fmt.pct(memShare[p])} in ${fy[p]}`, tone(memShare[p], memShare[c]))}
        ${kpi("Membership revenue / member / month", fmt.usd(memRevPerMember[c], 2), `${fmt.usd(memRevPerMember[p], 2)} in ${fy[p]}`, tone(memRevPerMember[p], memRevPerMember[c]))}
        ${kpi("Cars washed", fmt.num(cars[c]), `${fmt.change(cars[p], cars[c])} vs ${fy[p]}`, tone(cars[p], cars[c]))}
        ${kpi("Revenue per car", fmt.usd(revPerCar[c], 2), `${fmt.usd(revPerCar[p], 2)} in ${fy[p]}`, tone(revPerCar[p], revPerCar[c]))}
        ${kpi("4-wall margin", fmt.pct(fourWallMargin[c]), `${fmt.pct(fourWallMargin[p])} in ${fy[p]}`, tone(fourWallMargin[p], fourWallMargin[c]))}
        ${kpi("EBITDA margin", fmt.pct(ebitdaMargin[c]), `${fmt.pct(ebitdaMargin[p])} in ${fy[p]}`, tone(ebitdaMargin[p], ebitdaMargin[c]))}
        ${kpi(`Net income ${fy[c]}`, fmt.usdShort(is.netIncome[c]), `${fmt.usdShort(is.netIncome[p])} in ${fy[p]}`, tone(is.netIncome[p], is.netIncome[c]))}
      </div>
      <div class="grid2">
        <div class="card"><h3>Cars washed by month</h3><div class="chart-box"><canvas id="ch-cars"></canvas></div></div>
        <div class="card"><h3>Unlimited members by month</h3><div class="chart-box"><canvas id="ch-members"></canvas></div></div>
      </div>
      <div class="card">
        <h3>Income statement summary</h3>
        <table class="fin">
          <thead><tr><th></th><th>${fy[p]}</th><th>${fy[c]}</th><th>Change</th></tr></thead>
          <tbody>${rows.map(([label, v]) => `
            <tr class="${/income|profit|EBITDA/.test(label) && !/expense/i.test(label) ? "subtotal" : ""}">
              <td>${label}</td><td>${fmt.usd(v[p])}</td><td>${fmt.usd(v[c])}</td><td>${fmt.change(v[p], v[c])}</td></tr>`).join("")}
          </tbody>
        </table>
        <p class="note">EBITDA = net income + interest (including any loss on early debt extinguishment) + depreciation + income tax.
        ${is.rentExpense[p] && !is.rentExpense[c] ? `Rent expense of ${fmt.usd(is.rentExpense[p])} in ${fy[p]} disappears in ${fy[c]} while depreciation and interest rise, which suggests the site moved from leasing to owning its property. Compare EBITDA across years with that in mind.` : ""}</p>
      </div>`;

    // Monthly charts: align the two years by month position (Oct..Sep).
    const py = months.filter((m) => m.period === 0), cy = months.filter((m) => m.period === 1);
    const labels = cy.map((m) => m.label.split(" ")[0]);
    const base = (yLabel) => ({
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" } },
      scales: { y: { beginAtZero: false, title: { display: true, text: yLabel }, grid: { color: COLORS.grid } }, x: { grid: { display: false } } },
    });
    chart("ch-cars", {
      type: "bar",
      data: { labels, datasets: [
        { label: fy[p], data: py.map((m) => m.siteCars), backgroundColor: COLORS.py },
        { label: fy[c], data: cy.map((m) => m.siteCars), backgroundColor: COLORS.cy },
      ] },
      options: base("Cars"),
    });
    chart("ch-members", {
      type: "line",
      data: { labels, datasets: [
        { label: fy[p], data: py.map((m) => m.sitePasses), borderColor: COLORS.py, backgroundColor: COLORS.py, tension: 0.25 },
        { label: fy[c], data: cy.map((m) => m.sitePasses), borderColor: COLORS.cy, backgroundColor: COLORS.cy, tension: 0.25 },
      ] },
      options: base("Members"),
    });
  }

  // ---------- cost of capital ----------
  // Field definitions: key, label, unit ("pct" shows as %), and which market-inputs.json entry sources it.
  const WACC_FIELDS = [
    { key: "rf", label: "Risk-free rate (10-year Treasury)", unit: "pct", src: "risk_free_rate" },
    { key: "mrp", label: "Market risk premium", unit: "pct", src: "market_risk_premium" },
    { key: "betaL", label: "Comparable levered beta (Mister Car Wash)", unit: "x", src: "comp_levered_beta" },
    { key: "compEquity", label: "Comparable market value of equity ($M)", unit: "musd", src: "comp_market_cap_musd" },
    { key: "compDebt", label: "Comparable debt incl. leases ($M)", unit: "musd", src: "comp_total_debt_musd" },
    { key: "compTax", label: "Comparable tax rate (for unlevering)", unit: "pct", src: "comp_tax_rate" },
    { key: "siteTax", label: "Site tax rate (for relevering and debt)", unit: "pct", src: "site_tax_rate" },
    { key: "kd", label: "Site pre-tax cost of debt", unit: "pct", src: "workbook" },
    { key: "debtWeight", label: "Target debt weight D/(D+E)", unit: "pct", src: "target_capital_structure" },
  ];

  function defaultInputs(model) {
    const I = (state.market && state.market.inputs) || {};
    const val = (k) => (I[k] ? I[k].value : null);
    const kd = CC.wacc.siteCostOfDebt(model);
    const ts = val("target_capital_structure");
    return {
      rf: val("risk_free_rate"), mrp: val("market_risk_premium"), betaL: val("comp_levered_beta"),
      compEquity: val("comp_market_cap_musd"), compDebt: val("comp_total_debt_musd"),
      compTax: val("comp_tax_rate"), siteTax: val("site_tax_rate"),
      kd: kd.value, debtWeight: ts ? ts.debt_weight : null,
    };
  }

  function sourceCell(f) {
    if (f.src === "workbook") {
      const kd = CC.wacc.siteCostOfDebt(state.model);
      const fy = state.model.fy;
      return `<span class="src-tag file">workbook</span> ${fy[1]} interest ${fmt.usd(kd.interest)} ÷ average of ${fy[0]} and ${fy[1]} debt ${fmt.usd(kd.avgDebt)}. No traded bond exists, so this effective rate stands in for yield to maturity.`;
    }
    const s = state.market && state.market.inputs[f.src];
    if (!s) return "";
    const link = s.url ? ` <a href="${fmt.esc(s.url)}" target="_blank" rel="noopener noreferrer">link</a>` : "";
    const date = s.observation_date ? ` (${fmt.esc(s.observation_date)})` : "";
    return `<span class="src-tag ${s.source_type}">${s.source_type}</span> ${fmt.esc(s.source)}${date}.${link}` +
      (s.note ? `<div class="src-note">${fmt.esc(s.note)}</div>` : "");
  }

  function renderWacc() {
    const x = state.inputs;
    const shown = (f) => (x[f.key] == null ? "" : f.unit === "pct" ? +(x[f.key] * 100).toFixed(3) : x[f.key]);
    $("#tab-wacc").innerHTML = `
      <div class="grid-wacc">
        <div class="card">
          <h3>Inputs</h3>
          <p class="note">Every input can be changed. The sources show where each default came from: <span class="src-tag file">file</span> = project files, <span class="src-tag web">web</span> = looked up online, <span class="src-tag file">workbook</span> = calculated from the uploaded workbook.</p>
          <table class="inputs">
            <tbody>${WACC_FIELDS.map((f) => `
              <tr>
                <td class="in-label">${f.label}</td>
                <td class="in-field"><input type="number" step="any" data-key="${f.key}" data-unit="${f.unit}" value="${shown(f)}">${f.unit === "pct" ? "<span>%</span>" : ""}</td>
                <td class="in-src">${sourceCell(f)}</td>
              </tr>`).join("")}
            </tbody>
          </table>
          <button class="btn-secondary" id="wacc-reset">Reset to sourced defaults</button>
        </div>
        <div>
          <div class="card wacc-result" id="wacc-result"></div>
          <div class="card" id="wacc-sens"></div>
        </div>
      </div>`;
    document.querySelectorAll("#tab-wacc input[data-key]").forEach((el) =>
      el.addEventListener("input", () => {
        const n = parseFloat(el.value);
        x[el.dataset.key] = isFinite(n) ? (el.dataset.unit === "pct" ? n / 100 : n) : null;
        updateWaccResult();
      }));
    $("#wacc-reset").addEventListener("click", () => { state.inputs = defaultInputs(state.model); renderWacc(); });
    updateWaccResult();
  }

  function updateWaccResult() {
    const x = state.inputs;
    const missing = WACC_FIELDS.filter((f) => x[f.key] == null).map((f) => f.label);
    if (missing.length) {
      $("#wacc-result").innerHTML = `<p class="error">Missing input(s): ${missing.join(", ")}.</p>`;
      $("#wacc-sens").innerHTML = "";
      updateCredit();
      return;
    }
    const r = CC.wacc.compute(x);
    const zeroTax = CC.wacc.compute({ ...x, siteTax: 0 });
    const { bs, fy } = state.model;
    const step = (label, formula, value) => `<tr><td>${label}</td><td class="formula">${formula}</td><td>${value}</td></tr>`;
    $("#wacc-result").innerHTML = `
      <div class="wacc-big"><span>WACC</span><strong>${fmt.pct(r.wacc, 2)}</strong></div>
      <table class="steps">
        <thead><tr><th>Step</th><th>Calculation</th><th>Result</th></tr></thead>
        <tbody>
          ${step("1. Comparable D/E", `${fmt.num(x.compDebt, 1)} ÷ ${fmt.num(x.compEquity, 1)}`, fmt.num(r.compDE, 3))}
          ${step("2. Unlevered beta (Hamada)", `${x.betaL} ÷ [1 + (1 − ${fmt.pct(x.compTax)}) × ${fmt.num(r.compDE, 3)}]`, fmt.num(r.betaU, 3))}
          ${step("3. Target D/E", `${fmt.pct(r.wd)} ÷ ${fmt.pct(r.we)}`, fmt.num(r.targetDE, 3))}
          ${step("4. Relevered beta", `${fmt.num(r.betaU, 3)} × [1 + (1 − ${fmt.pct(x.siteTax)}) × ${fmt.num(r.targetDE, 3)}]`, fmt.num(r.betaRelevered, 3))}
          ${step("5. Cost of equity (CAPM)", `${fmt.pct(x.rf, 2)} + ${fmt.num(r.betaRelevered, 3)} × ${fmt.pct(x.mrp, 2)}`, fmt.pct(r.ke, 2))}
          ${step("6. After-tax cost of debt", `${fmt.pct(x.kd, 2)} × (1 − ${fmt.pct(x.siteTax)})`, fmt.pct(r.kdAfterTax, 2))}
          ${step("7. WACC", `${fmt.pct(r.wd)} × ${fmt.pct(r.kdAfterTax, 2)} + ${fmt.pct(r.we)} × ${fmt.pct(r.ke, 2)}`, fmt.pct(r.wacc, 2))}
        </tbody>
      </table>
      <p class="note">Upper bound: if the interest tax deduction saves nothing (the site and company are currently losing money), WACC is <strong>${fmt.pct(zeroTax.wacc, 2)}</strong>.</p>
      <p class="note">Why market weights from the comparable: the site's book equity is ${fmt.usd(bs.totalEquity[1])} at ${bs.dates[1]} (${fmt.usd(bs.totalEquity[0])} at ${bs.dates[0]}), so book weights are not meaningful.</p>`;

    // Sensitivity: WACC across beta and market risk premium alternatives from the sources.
    const betas = [1.12, x.betaL, 1.47].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
    const mrps = [0.0397, x.mrp, 0.0608].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
    $("#wacc-sens").innerHTML = `
      <h3>Sensitivity: WACC by beta and market risk premium</h3>
      <table class="sens">
        <thead><tr><th>MRP ↓ / Beta →</th>${betas.map((b) => `<th>${b}</th>`).join("")}</tr></thead>
        <tbody>${mrps.map((m) => `<tr><th>${fmt.pct(m, 2)}</th>${betas.map((b) => {
          const w = CC.wacc.compute({ ...x, betaL: b, mrp: m }).wacc;
          const base = b === x.betaL && m === x.mrp;
          return `<td class="${base ? "base" : ""}">${fmt.pct(w, 2)}</td>`;
        }).join("")}</tr>`).join("")}</tbody>
      </table>
      <p class="note">Betas: 1.12 (TradingView 1-year), ${x.betaL} (base), 1.47 (Danelfin). MRPs: Damodaran's other Dec 1, 2026 measures (3.97% trailing cash yield, 6.08% 10-year average cash flow yield).</p>`;
    updateCredit();   // the credit-policy carrying cost uses WACC
    if (CC.forecastView) CC.forecastView.update();   // the forecast's DCF and interest use WACC inputs
  }

  // ---------- working capital ----------
  const CREDIT_PRESETS = {
    tighten: { label: "Tighten fleet terms to net 30 (card on file)", apply: (c) => ({ sales1: c.sales0, dso1: 30, bad1: c.bad0, disc: 0, discTaken: 0 }) },
    discount: { label: "Offer 2/10, net 30 to speed payment", apply: (c) => ({ sales1: c.sales0, dso1: 0.5 * 10 + 0.5 * 30, bad1: c.bad0, disc: 0.02, discTaken: 0.5 }) },
    grow: { label: "Win fleet accounts with net 45 terms", apply: (c) => ({ sales1: c.sales0 * 1.25, dso1: 45, bad1: 0.01, disc: 0, discTaken: 0 }) },
  };

  function defaultCredit(model) {
    const r = CC.wc.siteRatios(model, 1);
    const base = {
      preset: "tighten",
      sales0: r.creditSales,
      dso0: r.dsoCredit != null ? r.dsoCredit : 30,
      v: r.cogs / r.sales,
      bad0: 0,
    };
    return { ...base, ...CREDIT_PRESETS.tighten.apply(base) };
  }

  const CREDIT_FIELDS = [
    { key: "sales0", label: "Current credit (fleet) sales", unit: "usd", group: "now" },
    { key: "dso0", label: "Current days to collect", unit: "days", group: "now" },
    { key: "bad0", label: "Current bad debts (% of credit sales)", unit: "pct", group: "now" },
    { key: "sales1", label: "Proposed credit sales", unit: "usd", group: "new" },
    { key: "dso1", label: "Proposed days to collect", unit: "days", group: "new" },
    { key: "bad1", label: "Proposed bad debts (% of credit sales)", unit: "pct", group: "new" },
    { key: "disc", label: "Cash discount offered", unit: "pct", group: "new" },
    { key: "discTaken", label: "Share of customers taking it", unit: "pct", group: "new" },
    { key: "v", label: "Variable cost ratio", unit: "pct", group: "both" },
  ];

  function renderWc() {
    const model = state.model;
    const { fy } = model;
    if (!state.mcw) { $("#tab-wc").innerHTML = `<div class="card error">Benchmark data didn't load.</div>`; return; }
    const s = [CC.wc.siteRatios(model, 0), CC.wc.siteRatios(model, 1)];
    const m = CC.wc.mcwRatios(state.mcw);
    const gap = CC.wc.benchmarkGaps(s[1], m);
    const days = (v) => (v == null || !isFinite(v) ? "n/a" : fmt.num(v, 1));
    const cash = (v) => `<span class="${v > 0 ? "gap-frees" : "gap-uses"}">${v > 0 ? "frees " : "uses "}${fmt.usd(Math.abs(v))}</span>`;
    const row = (label, key, gapVal, help) => `
      <tr><td>${label}<div class="row-help">${help}</div></td>
      <td>${days(s[0][key])}</td><td>${days(s[1][key])}</td><td>${days(m[key])}</td>
      <td>${days(s[1][key] - m[key])}</td><td>${gapVal == null ? "" : cash(gapVal)}</td></tr>`;
    const totalGap = gap.dso + gap.dio + gap.dpo;
    const negAP = s.map((r, i) => (r.ap < 0 ? i : -1)).filter((i) => i >= 0);
    const v = s[1];

    $("#tab-wc").innerHTML = `
      <div class="kpis">
        ${kpi(`Cash conversion cycle ${fy[1]}`, `${days(v.ccc)} days`, `MCW ${m.year}: ${days(m.ccc)} days`, v.ccc <= m.ccc ? "up" : "down")}
        ${kpi("Days sales outstanding", `${days(v.dso)} days`, `MCW: ${days(m.dso)} days`, v.dso <= m.dso ? "up" : "down")}
        ${kpi("Days inventory outstanding", `${days(v.dio)} days`, `MCW: ${days(m.dio)} days`, v.dio <= m.dio ? "up" : "down")}
        ${kpi("Days payables outstanding", `${days(v.dpo)} days`, `MCW: ${days(m.dpo)} days`, v.dpo >= m.dpo ? "up" : "down")}
        ${kpi("Customer prepayments", `${days(v.deferredDays)} days`, `MCW: ${days(m.deferredDays)} days of revenue`, v.deferredDays >= m.deferredDays ? "up" : "down")}
      </div>

      <div class="card">
        <h3>Working capital days vs. Mister Car Wash</h3>
        <table class="fin wc">
          <thead><tr><th></th><th>${fy[0]}</th><th>${fy[1]}</th><th>MCW ${m.year}</th><th>Gap (days)</th><th>Cash impact of matching MCW</th></tr></thead>
          <tbody>
            ${row("Days sales outstanding (DSO)", "dso", gap.dso, "Receivables ÷ revenue × 365")}
            ${row("Days inventory outstanding (DIO)", "dio", gap.dio, "Inventory & site supplies ÷ cost of sales × 365")}
            ${row("Days payables outstanding (DPO)", "dpo", gap.dpo, "Accounts payable ÷ cost of sales × 365")}
            <tr class="subtotal"><td>Cash conversion cycle (DIO + DSO − DPO)</td><td>${days(s[0].ccc)}</td><td>${days(v.ccc)}</td><td>${days(m.ccc)}</td><td>${days(v.ccc - m.ccc)}</td><td>${cash(totalGap)}</td></tr>
            ${negAP.length ? `<tr><td>CCC with negative payables set to 0 days</td><td>${days(s[0].cccFloored)}</td><td>${days(v.cccFloored)}</td><td>${days(m.ccc)}</td><td>${days(v.cccFloored - m.ccc)}</td><td></td></tr>` : ""}
            <tr><td>Customer prepayments (deferred revenue days)<div class="row-help">Deferred revenue ÷ revenue × 365; prepaid memberships and washbooks fund the business</div></td>
              <td>${days(s[0].deferredDays)}</td><td>${days(v.deferredDays)}</td><td>${days(m.deferredDays)}</td><td>${days(v.deferredDays - m.deferredDays)}</td><td></td></tr>
          </tbody>
        </table>
        <p class="note">Year-end balances. MCW uses ${m.year}, its latest year that reports cost of revenue. "Cash impact" is the one-time change in cash if the site's ${fy[1]} days matched MCW's: positive frees cash, negative would use it.</p>
        <ul class="findings">
          ${negAP.length ? `<li><strong>Accounts payable is negative</strong> (${negAP.map((i) => `${fmt.usd(s[i].ap)} at ${model.bs.dates[i]}`).join("; ")}), so DPO is negative and inflates the cash conversion cycle. In the general ledger detail (hidden Data_BS tab), the site's own payables are a normal amount owed, but the allocated share of the overhead pool's payables is a larger debit, which suggests bills are recorded at the store and payments at the corporate location. Use "Adjusted payables" below to see the cycle with a realistic DPO.</li>` : ""}
          <li><strong>Receivables are small</strong> because wash customers pay at the time of sale. Measured against fleet sales only (the site's only credit sales, ${fmt.usd(v.creditSales)}), receivables equal <strong>${days(v.dsoCredit)} days</strong> of credit sales, versus ${days(s[0].dsoCredit)} days in ${fy[0]}.</li>
          <li><strong>Inventory is ${days(v.dio)} days of cost of sales vs. ${days(m.dio)} for MCW.</strong> Matching MCW would free about ${fmt.usd(Math.max(gap.dio, 0))} of cash. Inventory includes site supplies, not just chemicals.</li>
          <li><strong>Membership prepayments</strong> equal ${days(v.deferredDays)} days of revenue (${fmt.usd(v.deferred)}), a source of interest-free funding that grows with the member base.</li>
        </ul>
      </div>

      <div class="card" id="ap-adjust">
        <h3>Adjusted payables</h3>
        <p class="note">The reported payables balance depends on how corporate balances are allocated to the site. Enter a payables period you consider realistic (for example, the company-wide DPO from CleanCar's consolidated statements) to see the cycle on that basis. Nothing you type is saved or sent anywhere.</p>
        <table class="inputs"><tbody><tr>
          <td class="in-label">Days payables outstanding to use</td>
          <td class="in-field"><input type="number" step="any" min="0" id="ap-days" value="${state.apDays == null ? "" : state.apDays}" placeholder="e.g. 30"><span>days</span></td>
        </tr></tbody></table>
        <div id="ap-adjust-result"></div>
      </div>

      <div class="grid2">
        <div class="card"><h3>Days by component</h3><div class="chart-box"><canvas id="ch-wc"></canvas></div></div>
        <div class="card" id="credit-card"></div>
      </div>`;

    $("#ap-days").addEventListener("input", (e) => {
      const n = parseFloat(e.target.value);
      state.apDays = isFinite(n) ? n : null;
      updateApAdjust(v, m, gap);
    });
    updateApAdjust(v, m, gap);

    chart("ch-wc", {
      type: "bar",
      data: {
        labels: ["DSO", "DIO", "DPO", "CCC"],
        datasets: [
          { label: fy[0], data: [s[0].dso, s[0].dio, s[0].dpo, s[0].ccc], backgroundColor: COLORS.py },
          { label: fy[1], data: [v.dso, v.dio, v.dpo, v.ccc], backgroundColor: COLORS.cy },
          { label: `MCW ${m.year}`, data: [m.dso, m.dio, m.dpo, m.ccc], backgroundColor: COLORS.accent },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } },
        scales: { y: { title: { display: true, text: "Days" }, grid: { color: COLORS.grid } }, x: { grid: { display: false } } },
      },
    });
    renderCredit();
  }

  // Cash conversion cycle using a user-entered DPO instead of the reported payables.
  function updateApAdjust(v, m, gap) {
    const el = $("#ap-adjust-result");
    if (state.apDays == null) { el.innerHTML = `<p class="note">Enter a number of days to see the adjusted view.</p>`; return; }
    const fy = state.model.fy;
    const d = state.apDays;
    const apAdj = (d / 365) * v.cogs;
    const cccAdj = v.dio + v.dso - d;
    const dpoGapCash = ((m.dpo - d) / 365) * v.cogs;
    const total = gap.dso + gap.dio + dpoGapCash;
    const days = (x) => fmt.num(x, 1);
    el.innerHTML = `
      <table class="fin">
        <thead><tr><th></th><th>As reported</th><th>Adjusted</th><th>MCW ${m.year}</th></tr></thead>
        <tbody>
          <tr><td>Accounts payable (${fy[1]} year end)</td><td>${fmt.usd(v.ap)}</td><td>${fmt.usd(apAdj)}</td><td></td></tr>
          <tr><td>Days payables outstanding</td><td>${days(v.dpo)}</td><td>${days(d)}</td><td>${days(m.dpo)}</td></tr>
          <tr class="subtotal"><td>Cash conversion cycle</td><td>${days(v.ccc)}</td><td>${days(cccAdj)}</td><td>${days(m.ccc)}</td></tr>
          <tr><td>Cash freed by matching MCW's DPO</td><td>${fmt.usd(gap.dpo)}</td><td>${fmt.usd(dpoGapCash)}</td><td></td></tr>
          <tr><td>Cash freed by matching MCW on all three</td><td>${fmt.usd(gap.dso + gap.dio + gap.dpo)}</td><td>${fmt.usd(total)}</td><td></td></tr>
        </tbody>
      </table>
      <p class="note">Adjusted payables = ${days(d)} days × ${fy[1]} cost of sales ÷ 365. Receivables and inventory are unchanged.</p>`;
  }

  function renderCredit() {
    const c = state.credit;
    const shown = (f) => (c[f.key] == null ? "" : f.unit === "pct" ? +(c[f.key] * 100).toFixed(3) : +c[f.key].toFixed(f.unit === "usd" ? 0 : 1));
    const field = (f) => `
      <tr><td class="in-label">${f.label}</td>
      <td class="in-field">${f.unit === "usd" ? "<span>$</span>" : ""}<input type="number" step="any" data-ckey="${f.key}" data-unit="${f.unit}" value="${shown(f)}">${f.unit === "pct" ? "<span>%</span>" : f.unit === "days" ? "<span>days</span>" : ""}</td></tr>`;
    $("#credit-card").innerHTML = `
      <h3>Credit policy: fleet accounts</h3>
      <p class="note">Fleet accounts are the site's only sales on credit. Pick a scenario or edit the assumptions. Current sales, days to collect and the variable cost ratio come from the workbook; the scenario values are illustrative team assumptions.</p>
      <div class="presets">${Object.entries(CREDIT_PRESETS).map(([k, p]) =>
        `<button class="btn-secondary ${c.preset === k ? "active" : ""}" data-preset="${k}">${p.label}</button>`).join("")}</div>
      <table class="inputs credit-inputs"><tbody>
        <tr><th colspan="2">Now</th></tr>${CREDIT_FIELDS.filter((f) => f.group === "now").map(field).join("")}
        <tr><th colspan="2">Proposed</th></tr>${CREDIT_FIELDS.filter((f) => f.group === "new").map(field).join("")}
        <tr><th colspan="2">Both</th></tr>${CREDIT_FIELDS.filter((f) => f.group === "both").map(field).join("")}
      </tbody></table>
      <div id="credit-result"></div>`;
    document.querySelectorAll("#credit-card [data-preset]").forEach((b) => b.addEventListener("click", () => {
      Object.assign(c, CREDIT_PRESETS[b.dataset.preset].apply(c), { preset: b.dataset.preset });
      renderCredit();
    }));
    document.querySelectorAll("#credit-card input[data-ckey]").forEach((el) => el.addEventListener("input", () => {
      const n = parseFloat(el.value);
      c[el.dataset.ckey] = isFinite(n) ? (el.dataset.unit === "pct" ? n / 100 : n) : null;
      c.preset = null;
      document.querySelectorAll("#credit-card [data-preset]").forEach((b) => b.classList.remove("active"));
      updateCredit();
    }));
    updateCredit();
  }

  function updateCredit() {
    const el = $("#credit-result");
    if (!el) return;
    const c = state.credit;
    const k = currentWacc();
    const tax = state.inputs && state.inputs.siteTax;
    const missing = CREDIT_FIELDS.filter((f) => c[f.key] == null).map((f) => f.label);
    if (k == null || tax == null || missing.length) {
      el.innerHTML = `<p class="error">${missing.length ? `Missing: ${missing.join(", ")}.` : "Complete the Cost of Capital inputs first; the carrying cost uses WACC."}</p>`;
      return;
    }
    const r = CC.wc.creditPolicy({ ...c, k, tax });
    const line = (label, a, b, d, cls = "") => `<tr class="${cls}"><td>${label}</td><td>${fmt.usd(a)}</td><td>${fmt.usd(b)}</td><td>${fmt.usd(d)}</td></tr>`;
    el.innerHTML = `
      <table class="fin">
        <thead><tr><th></th><th>Now</th><th>Proposed</th><th>Change</th></tr></thead>
        <tbody>
          ${line("Credit sales", r.now.sales, r.prop.sales, r.delta.sales)}
          ${line("Receivables (sales × days ÷ 365)", r.now.ar, r.prop.ar, r.delta.ar)}
          ${line("Investment in receivables (at variable cost)", r.now.investment, r.prop.investment, r.delta.investment)}
          ${line("Contribution margin", r.now.contribution, r.prop.contribution, r.delta.contribution)}
          ${line(`− Carrying cost (at WACC ${fmt.pct(k, 2)})`, r.now.carrying, r.prop.carrying, r.delta.carrying)}
          ${line("− Bad debts", r.now.badDebts, r.prop.badDebts, r.delta.badDebts)}
          ${line("− Discounts", r.now.discounts, r.prop.discounts, r.delta.discounts)}
          <tr class="subtotal"><td>Change in pre-tax profit</td><td></td><td></td><td>${fmt.usd(r.pretax)}</td></tr>
          <tr class="subtotal"><td>Change in after-tax profit (tax ${fmt.pct(tax)})</td><td></td><td></td><td>${fmt.usd(r.aftertax)}</td></tr>
        </tbody>
      </table>
      <p class="verdict ${r.aftertax >= 0 ? "good" : "bad"}">${r.aftertax >= 0 ? "Adopt" : "Reject"}: the proposal ${r.aftertax >= 0 ? "adds" : "costs"} ${fmt.usd(Math.abs(r.aftertax))} a year after tax and ${r.delta.ar <= 0 ? "frees" : "ties up"} ${fmt.usd(Math.abs(r.delta.ar))} in receivables.</p>`;
  }

  // ---------- recommendations (Overview) ----------
  // Built live from the uploaded workbook and the current assumptions on the
  // other tabs, so the code holds no client figures and next year's file
  // produces its own recommendations. Each item appears only when the data supports it.
  function renderRecs() {
    const el = $("#recs");
    if (!el || !state.model) return;
    const model = state.model, { is, bs } = model;
    const fr = CC.forecastView && CC.forecastView.result;
    const x = state.inputs || {};
    const wacc = currentWacc();
    const nextFy = `FY${model.is.periods[1].fy + 1}`;
    const items = [];
    const see = (tab) => `<span class="rec-see">See ${tab}.</span>`;

    // 1. Debt
    if (fr && x.kd) {
      const y1 = fr.years[1];
      const debt = bs.debt[1];
      const perPoint = 0.01 * debt;
      if (y1.interest > y1.ebitda) {
        const gap = y1.interest - y1.ebitda;
        const breakEven = y1.ebitda / debt;
        const debtCut = debt - y1.ebitda / x.kd;
        items.push(`<strong>Refinance or restructure the site's debt first.</strong> Each percentage point off the ${fmt.pct(x.kd)} rate saves about ${fmt.usd(perPoint)} a year.
          In ${nextFy} interest (${fmt.usd(y1.interest)}) exceeds EBITDA (${fmt.usd(y1.ebitda)}) by ${fmt.usd(gap)}; a rate of ${fmt.pct(breakEven)}, or about ${fmt.usdShort(debtCut)} less debt, would let EBITDA cover it. ${see("Benchmark and 5-Year Forecast")}`);
      } else {
        items.push(`<strong>Keep the debt under review.</strong> EBITDA covers ${nextFy} interest ${fmt.num(y1.ebitda / y1.interest, 2)} times; each percentage point off the ${fmt.pct(x.kd)} rate would save about ${fmt.usd(perPoint)} a year. ${see("5-Year Forecast")}`);
      }
    }

    // 2. Members
    const I = state.industry && state.industry.items;
    if (fr && I) {
      const per100 = fr.memberEconomics.ebitdaPer100;
      const cy = model.months.filter((m) => m.period === 1);
      const exitMembers = cy.length ? cy[cy.length - 1].sitePasses : is.unlimitedPasses[1];
      const lostToCards = exitMembers * I.monthly_churn_card.value;
      const y1 = fr.years[1];
      const gap = y1.interest - y1.ebitda;
      const closeGap = gap > 0 ? ` Closing the ${nextFy} interest gap through growth alone would take about ${fmt.num(gap / (per100 / 100))} more members (${fmt.pct(gap / (per100 / 100) / y1.members, 0)} above forecast), which is why debt comes first.` : "";
      items.push(`<strong>Grow and keep members.</strong> Each 100 additional members adds about ${fmt.usd(per100)} of EBITDA a year.
        At the industry's ${fmt.pct(I.monthly_churn_card.value)} monthly loss to declined cards, about ${fmt.num(lostToCards)} members a month leave this site that way; automatic card updating and decline follow-up keep them.${closeGap} ${see("Benchmark")}`);
    }

    // 3. Inventory, 4. Payables, 5. Fleet credit terms
    if (state.mcw) {
      const r = CC.wc.siteRatios(model, 1);
      const m = CC.wc.mcwRatios(state.mcw);
      const gap = CC.wc.benchmarkGaps(r, m);
      if (gap.dio > 0) {
        items.push(`<strong>Cut inventory.</strong> The site holds ${fmt.num(r.dio, 1)} days of inventory against ${fmt.num(m.dio, 1)} at MCW; matching MCW would free up to ${fmt.usd(gap.dio)} of cash. ${see("Working Capital")}`);
      }
      if (bs.payables[1] < 0) {
        const adj = state.apDays != null
          ? `At ${fmt.num(state.apDays, 1)} days of payables the cycle is ${fmt.num(r.dio + r.dso - state.apDays, 1)} days.`
          : "Enter a realistic payables period under Adjusted payables to see the real cycle.";
        items.push(`<strong>Fix how payables are allocated.</strong> Reported payables are ${fmt.usd(bs.payables[1])} most likely because bills are recorded at the store and payments in the corporate pool. That makes the cash conversion cycle look like ${fmt.num(r.ccc, 1)} days. ${adj} Allocating payables by each site's bills would show the real figure. ${see("Working Capital")}`);
      }
      if (r.dsoCredit != null && r.dsoCredit > 30 && wacc != null && x.siteTax != null) {
        const c = CC.wc.creditPolicy({ sales0: r.creditSales, sales1: r.creditSales, dso0: r.dsoCredit, dso1: 30, v: r.cogs / r.sales,
          bad0: 0, bad1: 0, disc: 0, discTaken: 0, k: wacc, tax: x.siteTax });
        items.push(`<strong>Tighten fleet terms to net 30.</strong> Fleet customers take ${fmt.num(r.dsoCredit, 0)} days to pay; net 30 frees about ${fmt.usd(-c.delta.ar)} of receivables and adds about ${fmt.usd(c.aftertax)} a year after tax. Worth doing, but small. ${see("Working Capital")}`);
      }
    }

    el.innerHTML = `
      <h3>Recommendations</h3>
      <p class="note">Calculated from this workbook and the current assumptions on the other tabs, in priority order.</p>
      ${items.length ? `<ol class="recs-list">${items.map((t) => `<li>${t}</li>`).join("")}</ol>` : `<p class="note">Complete the Cost of Capital inputs to see recommendations.</p>`}`;
  }

  // ---------- data checks ----------
  function renderChecks() {
    const { checks, warnings } = state.model;
    const failed = checks.filter((c) => !c.ok).length;
    const pill = $("#checks-pill");
    pill.textContent = failed ? `${failed} ✗` : "✓";
    pill.className = `pill ${failed ? "bad" : "good"}`;
    const val = (c, v) => (c.unit === "$" ? fmt.usd(v, 2) : fmt.num(v, Number.isInteger(v) ? 0 : 2));
    $("#tab-checks").innerHTML = `
      <div class="card">
        <h3>Workbook tie-out checks</h3>
        <p class="note">These confirm the workbook was read correctly and that the statements add up. If next year's file has a different layout, a failure here will show where.</p>
        <table class="fin checks">
          <thead><tr><th></th><th>Check</th><th>Period</th><th>Calculated</th><th>Reported</th><th>Difference</th></tr></thead>
          <tbody>${checks.map((c) => `
            <tr class="${c.ok ? "" : "fail"}"><td>${c.ok ? "✓" : "✗"}</td><td>${c.name}</td><td>${fmt.esc(c.period)}</td>
            <td>${val(c, c.a)}</td><td>${val(c, c.b)}</td><td>${val(c, c.diff)}</td></tr>`).join("")}
          </tbody>
        </table>
        ${warnings.length ? `<h3>Warnings</h3><ul class="warnings">${warnings.map((w) => `<li>${fmt.esc(w)}</li>`).join("")}</ul>` : ""}
      </div>`;
  }
})();
