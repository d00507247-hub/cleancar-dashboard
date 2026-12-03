// 5-year integrated forecast: income statement, balance sheet and cash flow
// statement, driven by unlimited memberships, with an external-funds-needed
// (EFN) plug that balances the balance sheet each year.
//
// Base year = the workbook's current year. Interest is charged on beginning
// balances, so the model needs no circular reference.
window.CC = window.CC || {};

CC.forecast = (function () {
  const YEARS = 5, DAYS = 365;

  // Base-year figures from the workbook (current year, index 1).
  function baseYear(model) {
    const { is, bs, months } = model;
    const c = 1;
    const membership = is.membershipRevenue[c];
    const single = is.revenue.singleWashes[c];
    const revenue = is.revenue.total[c];
    const cy = months.filter((m) => m.period === 1);
    return {
      members: is.unlimitedPasses[c],
      exitMembers: cy.length ? cy[cy.length - 1].sitePasses : is.unlimitedPasses[c],
      pricePerMonth: membership / is.unlimitedPasses[c] / 12,
      membership, single, other: revenue - membership - single, revenue,
      priorSingle: is.revenue.singleWashes[0],
      labor: is.cogs.labor[c], otherCogs: is.cogs.total[c] - is.cogs.labor[c], cogs: is.cogs.total[c],
      opex: is.operatingExpenses[c], ga: is.ga[c], ebitda: is.ebitda[c],
      depreciation: is.depreciation[c], interest: is.interestExpense[c], netIncome: is.netIncome[c],
      cash: bs.cash[c], ar: bs.receivables[c], inventory: bs.inventory[c], prepaids: bs.prepaids[c],
      land: bs.land[c], grossDepreciable: bs.buildings[c] + bs.equipment[c], accumDep: -bs.accumDep[c],
      otherAssets: bs.totalOtherAssets[c],
      ap: bs.payables[c], creditCards: bs.creditCards[c], accrued: bs.accrued[c], deferred: bs.deferredRevenue[c],
      leases: bs.leaseLiabilities[c], debt: bs.debt[c], equity: bs.totalEquity[c],
      totalAssets: bs.totalAssets[c],
    };
  }

  // a: assumptions (see defaults in forecastView.js). Returns base + 5 projected years.
  function run(model, a) {
    const b = baseYear(model);
    const y0 = {
      members: b.members, price: b.pricePerMonth, membership: b.membership, single: b.single, other: b.other,
      revenue: b.revenue, labor: b.labor, otherCogs: b.otherCogs, cogs: b.cogs, opex: b.opex, ga: b.ga,
      ebitda: b.ebitda, depreciation: b.depreciation, interest: b.interest, netIncome: b.netIncome,
      minCash: b.cash, excessCash: 0, cash: b.cash, ar: b.ar, inventory: b.inventory, prepaids: b.prepaids,
      land: b.land, grossDep: b.grossDepreciable, accumDep: b.accumDep, otherAssets: b.otherAssets,
      ap: b.ap, creditCards: b.creditCards, accrued: b.accrued, deferred: b.deferred, leases: b.leases,
      debt: b.debt, efn: 0, equity: b.equity,
    };
    y0.grossProfit = y0.revenue - y0.cogs;
    y0.fourWall = y0.grossProfit - y0.opex;
    y0.ebit = y0.ebitda - y0.depreciation;
    y0.netPPE = y0.land + y0.grossDep - y0.accumDep;
    y0.totalAssets = b.totalAssets;
    y0.nowc = y0.cash + y0.ar + y0.inventory + y0.prepaids - (y0.ap + y0.creditCards + y0.accrued + y0.deferred);
    const years = [y0];

    for (let t = 1; t <= YEARS; t++) {
      const p = years[t - 1];
      const y = {};
      // ---- revenue: members x price, plus single washes and other revenue
      y.members = p.members * (1 + a.memberGrowth[t - 1]);
      y.price = p.price * (1 + a.priceGrowth);
      y.membership = y.members * y.price * 12;
      y.single = p.single * (1 + a.singleWashGrowth);
      y.other = p.other * (1 + a.otherRevGrowth);
      y.revenue = y.membership + y.single + y.other;
      // ---- costs
      y.labor = p.labor * (1 + a.wageGrowth);
      y.otherCogs = a.otherCogsPct * y.revenue;
      y.cogs = y.labor + y.otherCogs;
      y.grossProfit = y.revenue - y.cogs;
      y.opex = p.opex * (1 + a.costInflation);
      y.fourWall = y.grossProfit - y.opex;
      y.ga = p.ga * (1 + a.costInflation);
      y.ebitda = y.fourWall - y.ga;
      // ---- fixed assets: capex added at year end; depreciation on beginning gross cost
      y.capex = a.capexPct * y.revenue;
      y.depreciation = Math.max(0, Math.min(a.depRate * p.grossDep, p.grossDep - p.accumDep));
      y.grossDep = p.grossDep + y.capex;
      y.accumDep = p.accumDep + y.depreciation;
      y.land = p.land;
      y.netPPE = y.land + y.grossDep - y.accumDep;
      y.ebit = y.ebitda - y.depreciation;
      // ---- financing costs on beginning balances
      y.interest = a.kd * (p.debt + p.efn);
      y.ebt = y.ebit - y.interest;
      y.tax = Math.max(y.ebt, 0) * a.entityTax;
      y.netIncome = y.ebt - y.tax;
      y.distributions = a.distributions;
      // ---- operating assets and liabilities
      y.minCash = a.cashPct * y.revenue;
      y.ar = (a.dso / DAYS) * y.revenue;
      y.inventory = (a.dio / DAYS) * y.cogs;
      y.prepaids = a.prepaidPct * y.revenue;
      y.otherAssets = p.otherAssets;
      y.ap = p.ap;                                        // held at the base-year balance
      y.creditCards = a.creditCardPct * y.revenue;
      y.accrued = a.accruedPct * y.revenue;
      y.deferred = a.deferredPctOfMembership * y.membership;
      y.leases = p.leases;
      y.debt = Math.max(p.debt - a.principalRepayment, 0);
      y.equity = p.equity + y.netIncome - y.distributions;
      // ---- EFN plug: borrow if assets exceed funding; otherwise hold the surplus as excess cash
      const trialAssets = y.minCash + y.ar + y.inventory + y.prepaids + y.netPPE + y.otherAssets;
      const trialFunding = y.ap + y.creditCards + y.accrued + y.deferred + y.leases + y.debt + y.equity;
      const gap = trialAssets - trialFunding;
      y.efn = Math.max(gap, 0);
      y.excessCash = Math.max(-gap, 0);
      y.newEfn = y.efn - p.efn;
      y.cash = y.minCash + y.excessCash;
      y.totalCurrentAssets = y.cash + y.ar + y.inventory + y.prepaids;
      y.totalAssets = y.totalCurrentAssets + y.netPPE + y.otherAssets;
      y.totalLiabilities = y.ap + y.creditCards + y.accrued + y.deferred + y.leases + y.debt + y.efn;
      y.totalLiabEquity = y.totalLiabilities + y.equity;
      // ---- cash flow statement (indirect method)
      y.cfo = y.netIncome + y.depreciation
        - (y.ar - p.ar) - (y.inventory - p.inventory) - (y.prepaids - p.prepaids) - (y.otherAssets - p.otherAssets)
        + (y.ap - p.ap) + (y.creditCards - p.creditCards) + (y.accrued - p.accrued) + (y.deferred - p.deferred) + (y.leases - p.leases);
      y.cfi = -y.capex;
      y.cff = (y.debt - p.debt) + (y.efn - p.efn) - y.distributions;
      y.netCashChange = y.cfo + y.cfi + y.cff;
      y.cashCheck = y.netCashChange - (y.cash - p.cash);
      y.balanceCheck = y.totalAssets - y.totalLiabEquity;
      // ---- free cash flow (operating cash = minimum cash; excess cash is not operating)
      y.nowc = y.minCash + y.ar + y.inventory + y.prepaids - (y.ap + y.creditCards + y.accrued + y.deferred);
      y.nopat = y.ebit * (1 - a.nopatTax);
      y.fcf = y.nopat + y.depreciation - y.capex - (y.nowc - p.nowc);
      // ---- ratios
      y.ebitdaMargin = y.ebitda / y.revenue;
      y.membershipShare = y.membership / y.revenue;
      y.debtToEbitda = y.ebitda > 0 ? (y.debt + y.efn) / y.ebitda : null;
      y.interestCoverage = y.interest > 0 ? y.ebitda / y.interest : null;
      years.push(y);
    }

    // ---- DCF value of the site at the forecast WACC
    const proj = years.slice(1);
    const pvFcf = proj.map((y, i) => y.fcf / Math.pow(1 + a.wacc, i + 1));
    const last = proj[proj.length - 1];
    // Steady-state cash flow after year 5: capital spending equals depreciation
    // (the asset base is maintained, not run down) and working capital grows with sales.
    const terminalFcf = last.nopat * (1 + a.terminalGrowth) - last.nowc * a.terminalGrowth;
    const terminal = a.wacc > a.terminalGrowth ? terminalFcf / (a.wacc - a.terminalGrowth) : null;
    const pvTerminal = terminal != null ? terminal / Math.pow(1 + a.wacc, YEARS) : null;
    const ev = pvTerminal != null ? pvFcf.reduce((s, v) => s + v, 0) + pvTerminal : null;
    const netDebt = b.debt + b.leases - b.cash;
    const valuation = {
      pvFcf, terminalFcf, terminal, pvTerminal, ev, netDebt,
      equityValue: ev != null ? ev - netDebt : null,
      evToNextEbitda: ev != null && proj[0].ebitda > 0 ? ev / proj[0].ebitda : null,
      terminalShare: ev ? pvTerminal / ev : null,
    };

    // Value of 100 more members in year 1: revenue and EBITDA (variable costs only).
    const per100 = 100 * proj[0].price * 12;
    const memberEconomics = { revenuePer100: per100, ebitdaPer100: per100 * (1 - a.otherCogsPct) };

    return { base: b, years, valuation, memberEconomics };
  }

  return { run, baseYear, YEARS };
})();
