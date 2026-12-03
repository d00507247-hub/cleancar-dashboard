// Recommendations: a full tab with supporting metrics, plus a short summary on Overview.
//
// Everything is calculated live from the uploaded workbook and the current
// assumptions on the other tabs, so the code holds no client figures and next
// year's workbook produces its own recommendations. Each item appears only when
// the data supports it.
window.CC = window.CC || {};

CC.recs = (function () {
  const $ = (sel) => document.querySelector(sel);

  // ---------- calculations ----------
  function compute() {
    const ui = CC.ui, fmt = CC.fmt, st = ui.state;
    const model = st.model, { is, bs } = model;
    const fr = CC.forecastView && CC.forecastView.result;
    const x = st.inputs || {};
    const wacc = ui.currentWacc();
    const fy0 = model.is.periods[1].fy;
    const nextFy = `FY${fy0 + 1}`;
    const I = st.industry && st.industry.items;
    const items = [];

    const y1 = fr ? fr.years[1] : null;
    const debt = bs.debt[1];

    // 1. Debt
    if (y1 && x.kd) {
      const gap = y1.interest - y1.ebitda;
      const perPoint = 0.01 * debt;
      const covered = gap <= 0;
      const breakEven = y1.ebitda / debt;
      const debtCut = debt - y1.ebitda / x.kd;
      const mcwTie = st.mcw ? CC.benchmark.mcwRatios(st.mcw).timesInterestEarned : null;
      const siteTie = CC.benchmark.siteRatios(model, 1).timesInterestEarned;
      // Interest on the base-year debt at alternative rates (EFN starts at zero, so this is year-1 interest).
      // Exact rates (no rounding), so the "now" row matches the forecast; drop near-duplicates.
      const rates = [x.kd, 0.11, 0.10, breakEven, 0.08]
        .filter((r) => r > 0 && r <= x.kd).sort((a, b) => b - a)
        .filter((r, i, arr) => i === 0 || Math.abs(arr[i - 1] - r) > 0.0005);
      const scenarios = rates.map((r) => {
        const interest = r * debt;
        return { rate: r, interest, coverage: y1.ebitda / interest, saving: y1.interest - interest, netIncome: y1.netIncome + (y1.interest - interest) };
      });
      items.push({
        key: "debt", priority: covered ? "Monitor" : "First",
        title: covered ? "Keep the debt under review" : "Refinance or restructure the site's debt",
        impact: `≈ ${fmt.usd(perPoint)} a year per point of rate`,
        text: covered
          ? `EBITDA covers ${nextFy} interest ${fmt.num(y1.ebitda / y1.interest, 2)} times. Each percentage point off the ${fmt.pct(x.kd)} rate would still save about ${fmt.usd(perPoint)} a year.`
          : `In ${nextFy} interest (${fmt.usd(y1.interest)}) exceeds EBITDA (${fmt.usd(y1.ebitda)}) by ${fmt.usd(gap)}. Each percentage point off the ${fmt.pct(x.kd)} rate saves about ${fmt.usd(perPoint)} a year; a rate of ${fmt.pct(breakEven)}, or about ${fmt.usdShort(debtCut)} less debt, would let EBITDA cover interest.`,
        see: "Benchmark and 5-Year Forecast",
        metrics: [
          { label: `${nextFy} interest vs. EBITDA`, value: fmt.usdShort(y1.interest), sub: `EBITDA ${fmt.usdShort(y1.ebitda)}`, tone: covered ? "up" : "down" },
          { label: "Times interest earned", value: `${fmt.num(siteTie, 2)}×`, sub: mcwTie ? `MCW ${fmt.num(mcwTie, 2)}×` : "", tone: mcwTie && siteTie >= mcwTie ? "up" : "down" },
          { label: "Rate at which EBITDA covers interest", value: fmt.pct(breakEven), sub: `now ${fmt.pct(x.kd)}`, tone: "" },
          { label: "Or debt reduction needed", value: covered ? "none" : fmt.usdShort(debtCut), sub: `of ${fmt.usdShort(debt)} allocated debt`, tone: "" },
          { label: "New funding needed over 5 years", value: fmt.usdShort(Math.max(...fr.years.map((y) => y.efn || 0))), sub: "EFN plug, current assumptions", tone: "" },
        ],
        scenarios, chartYears: fr.years.slice(1), fy0,
      });
    }

    // 2. Members
    if (y1 && I) {
      const perMember = fr.memberEconomics.ebitdaPer100 / 100;
      const cy = model.months.filter((m) => m.period === 1);
      const exitMembers = cy.length ? cy[cy.length - 1].sitePasses : is.unlimitedPasses[1];
      const cardRate = I.monthly_churn_card.value;
      const lostToCards = exitMembers * cardRate;
      const totalChurn = I.monthly_churn_voluntary.value + cardRate;
      const growth = is.unlimitedPasses[1] / is.unlimitedPasses[0] - 1;
      const gap = y1.interest - y1.ebitda;
      const membersToClose = gap > 0 ? gap / perMember : 0;
      // Illustrative: members kept per month if card-decline losses are partly recovered, valued after 12 months.
      const recovery = [0.1, 0.25, 0.5].map((share) => {
        const kept = lostToCards * share;
        return { share, perMonth: kept, afterYear: kept * 12, ebitda: kept * 12 * perMember };
      });
      items.push({
        key: "members", priority: "Ongoing",
        title: "Grow and keep members",
        impact: `≈ ${fmt.usd(perMember * 100)} of EBITDA a year per 100 members`,
        text: `Labor and most site costs are fixed, so each additional member adds about ${fmt.usd(perMember)} of EBITDA a year. At the industry's ${fmt.pct(cardRate)} monthly loss to declined cards, about ${fmt.num(lostToCards)} members a month leave this site that way; automatic card updating and decline follow-up keep members who meant to stay.` +
          (gap > 0 ? ` Closing the ${nextFy} interest gap through growth alone would take about ${fmt.num(membersToClose)} more members (${fmt.pct(membersToClose / y1.members, 0)} above forecast), which is why debt comes first.` : ""),
        see: "Benchmark",
        metrics: [
          { label: "Member growth last year", value: fmt.pct(growth), sub: `${fmt.num(is.unlimitedPasses[0])} → ${fmt.num(is.unlimitedPasses[1])} average`, tone: growth >= 0 ? "up" : "down" },
          { label: "EBITDA per member per year", value: fmt.usd(perMember), sub: "membership price less chemicals", tone: "" },
          { label: "Members lost each month (industry rates)", value: fmt.num(exitMembers * totalChurn), sub: `${fmt.num(lostToCards)} to declined cards`, tone: "down" },
          { label: `Members to close the ${nextFy} gap`, value: gap > 0 ? fmt.num(membersToClose) : "none", sub: gap > 0 ? `${fmt.pct(membersToClose / y1.members, 0)} above forecast` : "EBITDA covers interest", tone: "" },
          { label: "36-month value: member vs. retail", value: `$${I.member_ltv_36m.value} vs. $${I.retail_ltv_36m.value}`, sub: "industry (Rinsed)", tone: "" },
        ],
        recovery,
      });
    }

    // 3–5. Working capital items
    if (st.mcw) {
      const r = CC.wc.siteRatios(model, 1);
      const m = CC.wc.mcwRatios(st.mcw);
      const gaps = CC.wc.benchmarkGaps(r, m);

      if (gaps.dio > 0) {
        const targets = [
          { label: `Match MCW (${fmt.num(m.dio, 1)} days)`, days: m.dio },
          { label: `Halve it (${fmt.num(r.dio / 2, 1)} days)`, days: r.dio / 2 },
          { label: "Cut by 10 days", days: Math.max(r.dio - 10, 0) },
        ].map((t) => ({ ...t, freed: ((r.dio - t.days) / 365) * r.cogs })).map((t) => ({ ...t, yearly: wacc != null ? t.freed * wacc : null }));
        items.push({
          key: "inventory", priority: "Quick win",
          title: "Cut inventory",
          impact: `up to ${fmt.usd(gaps.dio)} of cash`,
          text: `The site holds ${fmt.num(r.dio, 1)} days of inventory and site supplies against ${fmt.num(m.dio, 1)} at MCW. Freed cash can pay down debt that costs ${x.kd != null ? fmt.pct(x.kd) : "the site's borrowing rate"}, so each dollar freed is worth at least the cost of capital every year.`,
          see: "Working Capital",
          metrics: [
            { label: "Days inventory outstanding", value: fmt.num(r.dio, 1), sub: `MCW ${fmt.num(m.dio, 1)}`, tone: "down" },
            { label: "Inventory at year end", value: fmt.usd(r.inventory), sub: `${fmt.usd(r.cogs)} cost of sales`, tone: "" },
            { label: "Cash freed by matching MCW", value: fmt.usd(gaps.dio), sub: wacc != null ? `worth ${fmt.usd(gaps.dio * wacc)} a year at WACC` : "", tone: "up" },
          ],
          targets,
        });
      }

      if (bs.payables[1] < 0) {
        const adjusted = st.apDays != null;
        items.push({
          key: "payables", priority: "Accounting fix",
          title: "Fix how payables are allocated",
          impact: adjusted ? `cash cycle ${fmt.num(r.dio + r.dso - st.apDays, 1)} days, not ${fmt.num(r.ccc, 1)}` : "shows the real cash cycle",
          text: `Reported payables are ${fmt.usd(bs.payables[1])}, most likely because bills are recorded at the store and payments in the corporate pool, which is then allocated by share of fixed assets. That makes the cash conversion cycle look like ${fmt.num(r.ccc, 1)} days. Allocating payables by each site's bills, or recording payments at the bill's location, would show real supplier credit.`,
          see: "Working Capital (Adjusted payables)",
          metrics: [
            { label: "Reported payables", value: fmt.usd(r.ap), sub: `${fmt.num(r.dpo, 1)} days`, tone: "down" },
            { label: "Reported cash conversion cycle", value: `${fmt.num(r.ccc, 1)} days`, sub: `MCW ${fmt.num(m.ccc, 1)}`, tone: "down" },
            { label: "Adjusted cycle", value: adjusted ? `${fmt.num(r.dio + r.dso - st.apDays, 1)} days` : "enter days", sub: adjusted ? `at ${fmt.num(st.apDays, 1)} days of payables` : "on the Working Capital tab", tone: adjusted ? "up" : "" },
          ],
          linkTab: adjusted ? null : "wc",
        });
      }

      if (r.dsoCredit != null && r.dsoCredit > 30 && wacc != null && x.siteTax != null) {
        const c = CC.wc.creditPolicy({ sales0: r.creditSales, sales1: r.creditSales, dso0: r.dsoCredit, dso1: 30, v: r.cogs / r.sales,
          bad0: 0, bad1: 0, disc: 0, discTaken: 0, k: wacc, tax: x.siteTax });
        items.push({
          key: "fleet", priority: "Small",
          title: "Tighten fleet terms to net 30",
          impact: `frees ${fmt.usd(-c.delta.ar)}; +${fmt.usd(c.aftertax)} a year`,
          text: `Fleet accounts are the site's only credit sales. They take ${fmt.num(r.dsoCredit, 0)} days to pay; requiring payment in 30 days, or a card on file, frees receivables and lowers carrying cost. Worth doing, but small.`,
          see: "Working Capital (credit policy)",
          metrics: [
            { label: "Fleet (credit) sales", value: fmt.usd(r.creditSales), sub: `${fmt.pct(r.creditSales / r.sales)} of revenue`, tone: "" },
            { label: "Days to collect", value: fmt.num(r.dsoCredit, 0), sub: "target 30", tone: "down" },
            { label: "Receivables freed", value: fmt.usd(-c.delta.ar), sub: `after-tax gain ${fmt.usd(c.aftertax)} a year`, tone: "up" },
          ],
        });
      }
    }

    // One-line thesis for the top of both views.
    const growth = is.unlimitedPasses[1] / is.unlimitedPasses[0] - 1;
    const thesis = y1
      ? `Members ${growth >= 0 ? "grew" : "fell"} ${fmt.pct(Math.abs(growth))} last year, and ${nextFy} EBITDA is forecast at ${fmt.usdShort(y1.ebitda)}, ` +
        (y1.interest > y1.ebitda ? `but interest of ${fmt.usdShort(y1.interest)} is larger. Fix the debt first, then keep building memberships.` : `which covers interest of ${fmt.usdShort(y1.interest)}.`)
      : "Complete the Cost of Capital inputs to see recommendations.";
    return { items, thesis, nextFy };
  }

  // ---------- views ----------
  function render() {
    if (!CC.ui.state.model) return;
    const r = compute();
    renderSummary(r);
    renderTab(r);
  }

  // Overview: thesis, the list of titles, and a button to the full tab.
  function renderSummary(r) {
    const el = $("#recs");
    if (!el) return;
    el.innerHTML = `
      <div class="recs-head">
        <div><h3>Recommendations</h3><p class="recs-thesis">${r.thesis}</p></div>
        <button class="btn-primary" id="recs-open">See recommendations and supporting figures →</button>
      </div>
      ${r.items.length ? `<ol class="recs-short">${r.items.map((it) => `<li><strong>${it.title}</strong> <span class="recs-impact">${it.impact}</span></li>`).join("")}</ol>` : ""}`;
    $("#recs-open").addEventListener("click", () => CC.ui.showTab("recs"));
  }

  function renderTab(r) {
    const el = $("#tab-recs");
    if (!el) return;
    const fmt = CC.fmt, ui = CC.ui;
    const metric = (m) => ui.kpi(m.label, m.value, m.sub, m.tone);

    const extra = (it) => {
      if (it.key === "debt") return `
        <div class="grid2">
          <div><h4>Interest vs. EBITDA, forecast</h4><div class="chart-box"><canvas id="ch-recs-debt"></canvas></div></div>
          <div><h4>${r.nextFy} at lower interest rates</h4>
            <table class="fin"><thead><tr><th>Rate</th><th>Interest</th><th>EBITDA ÷ interest</th><th>Saving</th><th>Net income</th></tr></thead>
            <tbody>${it.scenarios.map((s, i) => `<tr class="${i === 0 ? "base-row" : ""}"><td>${fmt.pct(s.rate)}${i === 0 ? " (now)" : ""}</td><td>${fmt.usd(s.interest)}</td><td>${fmt.num(s.coverage, 2)}×</td><td>${i === 0 ? "" : fmt.usd(s.saving)}</td><td>${fmt.usd(s.netIncome)}</td></tr>`).join("")}</tbody></table>
            <p class="note">Interest on the base-year debt; EBITDA and other figures from the 5-Year Forecast.</p></div>
        </div>`;
      if (it.key === "members") return `
        <h4>Illustrative: recovering card-decline losses</h4>
        <table class="fin"><thead><tr><th>Share of card-decline losses kept</th><th>Members kept per month</th><th>Members after 12 months</th><th>EBITDA a year at that level</th></tr></thead>
        <tbody>${it.recovery.map((v) => `<tr><td>${fmt.pct(v.share, 0)}</td><td>${fmt.num(v.perMonth)}</td><td>${fmt.num(v.afterYear)}</td><td>${fmt.usd(v.ebitda)}</td></tr>`).join("")}</tbody></table>
        <p class="note">Assumes kept members stay for the year; the recovery shares are illustrative, not forecasts.</p>`;
      if (it.key === "inventory") return `
        <h4>Inventory targets</h4>
        <table class="fin"><thead><tr><th>Target</th><th>Cash freed once</th><th>Worth each year at WACC</th></tr></thead>
        <tbody>${it.targets.map((t) => `<tr><td>${t.label}</td><td>${fmt.usd(t.freed)}</td><td>${t.yearly == null ? "n/a" : fmt.usd(t.yearly)}</td></tr>`).join("")}</tbody></table>`;
      if (it.linkTab) return `<button class="btn-secondary" data-goto="${it.linkTab}">Open Working Capital to enter a payables period</button>`;
      return "";
    };

    el.innerHTML = `
      <div class="card recs">
        <h3>Recommendations</h3>
        <p class="recs-thesis">${r.thesis}</p>
        <table class="fin recs-table">
          <thead><tr><th>#</th><th>Recommendation</th><th>Dollar impact</th><th>Priority</th><th>Supporting tab</th></tr></thead>
          <tbody>${r.items.map((it, i) => `<tr><td>${i + 1}</td><td><a href="#rec-${it.key}" class="rec-link">${it.title}</a></td><td>${it.impact}</td><td><span class="prio prio-${it.priority.toLowerCase().replace(/\s+/g, "-")}">${it.priority}</span></td><td>${it.see}</td></tr>`).join("")}</tbody>
        </table>
        <p class="note">Calculated from the uploaded workbook and the current assumptions on the other tabs. Change an assumption elsewhere and this tab updates when you return.</p>
      </div>
      ${r.items.map((it, i) => `
        <div class="card rec-detail" id="rec-${it.key}">
          <h3>${i + 1}. ${it.title} <span class="prio prio-${it.priority.toLowerCase().replace(/\s+/g, "-")}">${it.priority}</span></h3>
          <p>${it.text}</p>
          <div class="kpis">${it.metrics.map(metric).join("")}</div>
          ${extra(it)}
          <p class="rec-see">Supporting detail: ${it.see} tab.</p>
        </div>`).join("")}`;

    el.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => ui.showTab(b.dataset.goto)));
    el.querySelectorAll(".rec-link").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      document.querySelector(a.getAttribute("href")).scrollIntoView({ behavior: "smooth", block: "start" });
    }));

    const debt = r.items.find((it) => it.key === "debt");
    if (debt) {
      ui.chart("ch-recs-debt", {
        type: "line",
        data: {
          labels: debt.chartYears.map((_, i) => `FY${debt.fy0 + i + 1}E`),
          datasets: [
            { label: "EBITDA", data: debt.chartYears.map((y) => y.ebitda), borderColor: ui.COLORS.cy, backgroundColor: ui.COLORS.cy, tension: 0.2 },
            { label: "Interest", data: debt.chartYears.map((y) => y.interest), borderColor: ui.COLORS.bad, backgroundColor: ui.COLORS.bad, tension: 0.2 },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } },
          scales: { y: { grid: { color: ui.COLORS.grid }, ticks: { callback: (v) => fmt.usdShort(v) } }, x: { grid: { display: false } } },
        },
      });
    }
  }

  return { render, compute };
})();
