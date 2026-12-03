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
      const res = await fetch("data/market-inputs.json");
      state.market = await res.json();
    } catch (e) {
      setStatus("Could not load the built-in market inputs (data/market-inputs.json). Open the app from its web address, not as a file.", true);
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
      setStatus(`Couldn't read this workbook: ${e.message}`, true);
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
  }

  function renderAll() {
    renderOverview();
    renderWacc();
    renderChecks();
  }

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
  }

  // ---------- data checks ----------
  function renderChecks() {
    const { checks, warnings } = state.model;
    const failed = checks.filter((c) => !c.ok).length;
    const pill = $("#checks-pill");
    pill.textContent = failed ? `${failed} ✗` : "✓";
    pill.className = `pill ${failed ? "bad" : "good"}`;
    const val = (c, v) => (c.unit === "$" ? fmt.usd(v, 2) : fmt.num(v, 2));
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
