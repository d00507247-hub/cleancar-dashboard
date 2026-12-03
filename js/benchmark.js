// Benchmark vs. Mister Car Wash: financial ratios, membership metrics and valuation context.
window.CC = window.CC || {};

CC.benchmark = (function () {
  const $ = (sel) => document.querySelector(sel);

  // ---------- ratio calculations ----------
  // Site ratios for period p. Current liabilities = operating liabilities only,
  // because the site balance sheet doesn't split out the current portion of debt.
  function siteRatios(model, p) {
    const { is, bs } = model;
    const sales = is.revenue.total[p];
    const ebit = is.netIncome[p] + is.interestExpense[p] + is.lossOnExtinguishment[p] + is.incomeTax[p];
    const curLiab = bs.payables[p] + bs.creditCards[p] + bs.accrued[p] + bs.deferredRevenue[p];
    return {
      currentRatio: bs.totalCurrentAssets[p] / curLiab,
      quickRatio: (bs.totalCurrentAssets[p] - bs.inventory[p]) / curLiab,
      inventoryTurnover: is.cogs.total[p] / bs.inventory[p],
      fixedAssetTurnover: sales / bs.netPPE[p],
      totalAssetTurnover: sales / bs.totalAssets[p],
      debtToAssets: bs.totalLiabilities[p] / bs.totalAssets[p],
      debtToEquity: bs.totalEquity[p] > 0 ? bs.totalLiabilities[p] / bs.totalEquity[p] : null,
      timesInterestEarned: ebit / (is.interestExpense[p] + is.lossOnExtinguishment[p]),
      grossMargin: is.grossProfit[p] / sales,
      operatingMargin: ebit / sales,
      netMargin: is.netIncome[p] / sales,
      roa: is.netIncome[p] / bs.totalAssets[p],
      roe: bs.totalEquity[p] > 0 ? is.netIncome[p] / bs.totalEquity[p] : null,
      ebitdaMargin: is.ebitda[p] / sales,
    };
  }

  // MCW ratios: latest year (FY2025) except where cost of revenue is needed (ratioYear, FY2024).
  function mcwRatios(bench) {
    const d = bench.data;
    const i = 0;                                         // FY2025
    const j = bench.years.indexOf(bench.ratioYear);      // FY2024
    return {
      currentRatio: d.currentAssets[i] / d.currentLiabilities[i],
      quickRatio: (d.currentAssets[i] - d.inventory[i]) / d.currentLiabilities[i],
      inventoryTurnover: d.costOfRevenue[j] / d.inventory[j],
      fixedAssetTurnover: d.revenue[i] / d.netPPE[i],
      totalAssetTurnover: d.revenue[i] / d.totalAssets[i],
      debtToAssets: d.totalLiabilities[i] / d.totalAssets[i],
      debtToEquity: d.totalLiabilities[i] / d.equity[i],
      timesInterestEarned: d.operatingIncome[i] / d.interestExpense[i],
      grossMargin: (d.revenue[j] - d.costOfRevenue[j]) / d.revenue[j],
      operatingMargin: d.operatingIncome[i] / d.revenue[i],
      netMargin: d.netIncome[i] / d.revenue[i],
      roa: d.netIncome[i] / d.totalAssets[i],
      roe: d.netIncome[i] / d.equity[i],
      ebitdaMargin: null,                               // the MCW file has no depreciation line
    };
  }

  // key, label, how to show it, whether higher is better, and which MCW year it uses.
  const RATIOS = [
    { group: "Liquidity", key: "currentRatio", label: "Current ratio", fmt: "x", better: "high", note: "Site current liabilities exclude debt (no current portion is shown)." },
    { group: "Liquidity", key: "quickRatio", label: "Quick ratio", fmt: "x", better: "high" },
    { group: "Asset management", key: "inventoryTurnover", label: "Inventory turnover", fmt: "x", better: "high", mcwYear: "ratio" },
    { group: "Asset management", key: "fixedAssetTurnover", label: "Fixed asset turnover", fmt: "x", better: "high" },
    { group: "Asset management", key: "totalAssetTurnover", label: "Total asset turnover", fmt: "x", better: "high" },
    { group: "Debt management", key: "debtToAssets", label: "Total liabilities ÷ assets", fmt: "pct", better: "low" },
    { group: "Debt management", key: "debtToEquity", label: "Total liabilities ÷ equity", fmt: "x", better: "low", note: "n/a when equity is negative." },
    { group: "Debt management", key: "timesInterestEarned", label: "Times interest earned (EBIT ÷ interest)", fmt: "x", better: "high" },
    { group: "Profitability", key: "grossMargin", label: "Gross margin", fmt: "pct", better: "high", mcwYear: "ratio" },
    { group: "Profitability", key: "operatingMargin", label: "Operating (EBIT) margin", fmt: "pct", better: "high" },
    { group: "Profitability", key: "netMargin", label: "Net margin", fmt: "pct", better: "high" },
    { group: "Profitability", key: "roa", label: "Return on assets", fmt: "pct", better: "high" },
    { group: "Profitability", key: "roe", label: "Return on equity", fmt: "pct", better: "high", note: "n/a when equity is negative." },
  ];

  // ---------- view ----------
  function render() {
    const ui = CC.ui, fmt = CC.fmt, st = ui.state;
    if (!st.model || !st.mcw || !st.industry) {
      $("#tab-benchmark").innerHTML = `<div class="card error">Benchmark data didn't load.</div>`;
      return;
    }
    const { model, mcw, industry } = st;
    const I = industry.items;
    const fy = model.fy;
    const s = [siteRatios(model, 0), siteRatios(model, 1)];
    const m = mcwRatios(mcw);
    const show = (v, f) => (v == null || !isFinite(v) ? "n/a" : f === "pct" ? fmt.pct(v) : `${fmt.num(v, 2)}×`);
    const verdict = (r) => {
      const a = s[1][r.key], b = m[r.key];
      if (a == null || b == null || !isFinite(a) || !isFinite(b)) return "";
      const better = r.better === "high" ? a >= b : a <= b;
      return `<span class="${better ? "gap-frees" : "gap-uses"}">${better ? "Better" : "Worse"}</span>`;
    };
    const groups = [...new Set(RATIOS.map((r) => r.group))];

    // Membership and unit metrics
    const is = model.is;
    const cy = model.months.filter((x) => x.period === 1);
    const exitMembers = cy.length ? cy[cy.length - 1].sitePasses : is.unlimitedPasses[1];
    const mcwRevPerSite = (mcw.data.revenue[0] * 1e6) / I.mcw_locations.value;
    const mcwMembersPerSite = I.mcw_members.value / I.mcw_locations.value;
    const mcwMemberGrowth = I.mcw_net_new_members.value / (I.mcw_members.value - I.mcw_net_new_members.value);
    const siteMemberGrowth = is.unlimitedPasses[1] / is.unlimitedPasses[0] - 1;
    const memRevGrowth = is.membershipRevenue[1] / is.membershipRevenue[0] - 1;
    const singleGrowth = is.revenue.singleWashes[1] / is.revenue.singleWashes[0] - 1;
    const band = I.conversion_by_members.value.find((b) => b.max == null || exitMembers < b.max);
    const churn = I.monthly_churn_voluntary.value + I.monthly_churn_card.value;
    const replace = exitMembers * churn;

    // Valuation context
    const ebitda = is.ebitda[1];
    const debt = model.bs.debt[1] + model.bs.leaseLiabilities[1] - model.bs.cash[1];
    const fr = CC.forecastView && CC.forecastView.result;
    const vals = [
      { label: "DCF (forecast tab)", ev: fr && fr.valuation.ev, mult: fr && fr.valuation.ev / ebitda },
      { label: `MCW ${I.mcw_ev_ebitda_2025e.value}× (2025E)`, ev: ebitda * I.mcw_ev_ebitda_2025e.value, mult: I.mcw_ev_ebitda_2025e.value },
      { label: `Historical high ${I.historical_ev_ebitda_high.value}×`, ev: ebitda * I.historical_ev_ebitda_high.value, mult: I.historical_ev_ebitda_high.value },
      { label: `Historical low ${I.historical_ev_ebitda_low.value}×`, ev: ebitda * I.historical_ev_ebitda_low.value, mult: I.historical_ev_ebitda_low.value },
    ].filter((v) => v.ev != null && isFinite(v.ev));
    const src = (it) => `<span class="src-tag ${it.source_type}">${it.source_type}</span> ${fmt.esc(it.source)}`;

    $("#tab-benchmark").innerHTML = `
      <div class="kpis">
        ${ui.kpi("Revenue per site", fmt.usdShort(is.revenue.total[1]), `MCW: ${fmt.usdShort(mcwRevPerSite)} per location`, is.revenue.total[1] >= mcwRevPerSite ? "up" : "down")}
        ${ui.kpi("Members per site", `${fmt.num(exitMembers)}`, `MCW: ${fmt.num(mcwMembersPerSite)} per location (Sept. exit vs. MCW average)`, exitMembers >= mcwMembersPerSite ? "up" : "down")}
        ${ui.kpi("Member growth (year over year)", fmt.pct(siteMemberGrowth), `MCW: ${fmt.pct(mcwMemberGrowth)}`, siteMemberGrowth >= mcwMemberGrowth ? "up" : "down")}
        ${ui.kpi("Times interest earned", show(s[1].timesInterestEarned, "x"), `MCW: ${show(m.timesInterestEarned, "x")}`, s[1].timesInterestEarned >= m.timesInterestEarned ? "up" : "down")}
        ${ui.kpi("Operating margin", fmt.pct(s[1].operatingMargin), `MCW: ${fmt.pct(m.operatingMargin)}`, s[1].operatingMargin >= m.operatingMargin ? "up" : "down")}
      </div>

      <div class="card">
        <h3>Financial ratios: site vs. Mister Car Wash</h3>
        <table class="fin bench">
          <thead><tr><th></th><th>Site ${fy[0]}</th><th>Site ${fy[1]}</th><th>MCW</th><th>Site ${fy[1]} vs. MCW</th></tr></thead>
          <tbody>${groups.map((g) => `
            <tr class="section"><td colspan="5">${g}</td></tr>
            ${RATIOS.filter((r) => r.group === g).map((r) => `
              <tr><td>${r.label}${r.note ? `<div class="row-help">${r.note}</div>` : ""}</td>
                <td>${show(s[0][r.key], r.fmt)}</td><td>${show(s[1][r.key], r.fmt)}</td>
                <td>${show(m[r.key], r.fmt)}<span class="mcw-yr">${r.mcwYear === "ratio" ? mcw.ratioYear : mcw.years[0]}</span></td>
                <td>${verdict(r)}</td></tr>`).join("")}`).join("")}
          </tbody>
        </table>
        <p class="note">MCW figures are from ${mcw.years[0]} (its last full year as a public company) except inventory turnover and gross margin, which use ${mcw.ratioYear} because ${mcw.years[0]} cost of revenue is blank in the source file. Site EBIT = net income + interest (including any loss on early debt extinguishment) + income tax. The site is one location with allocated overhead and debt; MCW is a ${I.mcw_locations.value}-location company, so compare ratios, not dollar amounts.</p>
      </div>

      <div class="grid2">
        <div class="card">
          <h3>Membership benchmarks</h3>
          <table class="fin bench-mem">
            <thead><tr><th></th><th>Site</th><th>Benchmark</th></tr></thead>
            <tbody>
              <tr><td>Membership revenue growth vs. single-wash growth (${fy[1]})</td><td>${fmt.pct(memRevGrowth)} / ${fmt.pct(singleGrowth)}</td>
                <td>Industry same-store: member ${fmt.pct(I.industry_member_sss_growth.value)}, retail ${fmt.pct(I.industry_retail_sss_growth.value)}</td></tr>
              <tr><td>Members per site</td><td>${fmt.num(exitMembers)} (Sept. exit)</td><td>MCW ${fmt.num(mcwMembersPerSite)}</td></tr>
              <tr><td>Expected retail-to-member conversion for this size of site</td><td>${band ? band.band : "n/a"}</td><td>${band ? fmt.pct(band.rate) : "n/a"} (industry)</td></tr>
              <tr><td>Members lost per month at industry churn (${fmt.pct(churn)})</td><td>≈ ${fmt.num(replace)} to replace</td><td>Voluntary ${fmt.pct(I.monthly_churn_voluntary.value)} + card declines ${fmt.pct(I.monthly_churn_card.value)}</td></tr>
              <tr><td>36-month customer lifetime value</td><td colspan="2">Member $${I.member_ltv_36m.value} vs. repeat retail $${I.retail_ltv_36m.value} (industry)</td></tr>
            </tbody>
          </table>
          <p class="note">At industry churn, holding the member base flat means signing up about ${fmt.num(replace)} new members every month; growth requires more. Card-decline churn (${fmt.pct(I.monthly_churn_card.value)} a month) is the cheapest to reduce: automatic card updating and decline follow-up keep members who meant to stay.</p>
        </div>
        <div class="card">
          <h3>What the site is worth vs. what it owes</h3>
          <div class="chart-box"><canvas id="ch-bench-val"></canvas></div>
          <p class="note">Enterprise value = ${fy[1]} EBITDA (${fmt.usd(ebitda)}) × multiple, or the DCF from the forecast tab. Net debt = debt + lease liabilities − cash (${fmt.usd(debt)}). ${vals.every((v) => v.ev < debt)
              ? "Every method values the site below its net debt, so the owners' equity has no value at today's debt level."
              : vals.every((v) => v.ev >= debt) ? "Every method values the site above its net debt."
              : `${vals.filter((v) => v.ev < debt).length} of ${vals.length} methods value the site below its net debt.`} Multiples are not lease-adjusted.</p>
        </div>
      </div>

      <div class="card">
        <h3>Sources</h3>
        <ul class="sources">
          ${["mcw_locations", "mcw_members", "mcw_net_new_members", "mcw_ev_ebitda_2025e", "historical_ev_ebitda_low", "mcw_take_private", "industry_member_sss_growth", "member_ltv_36m", "conversion_by_members", "monthly_churn_voluntary"]
            .map((k) => `<li>${src(I[k])}${I[k].url ? ` <a href="${fmt.esc(I[k].url)}" target="_blank" rel="noopener noreferrer">link</a>` : ""}</li>`).join("")}
          <li><span class="src-tag file">file</span> ${fmt.esc(mcw.source)}. ${mcw.notes.map(fmt.esc).join(" ")}</li>
        </ul>
      </div>`;

    ui.chart("ch-bench-val", {
      type: "bar",
      data: {
        labels: [...vals.map((v) => v.label), "Net debt"],
        datasets: [{
          label: "Value",
          data: [...vals.map((v) => v.ev), debt],
          backgroundColor: [...vals.map(() => ui.COLORS.cy), ui.COLORS.bad],
        }],
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmt.usd(c.parsed.x) } } },
        scales: { x: { grid: { color: ui.COLORS.grid }, ticks: { callback: (x) => fmt.usdShort(x) } }, y: { grid: { display: false } } },
      },
    });
  }

  return { render, siteRatios, mcwRatios };
})();
