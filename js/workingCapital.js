// Short-term asset management: DSO, DIO, DPO, cash conversion cycle,
// benchmark gaps against Mister Car Wash, and a credit-policy calculator.
// Ratios use year-end balances (the textbook definition), so both fiscal
// years are measured the same way.
window.CC = window.CC || {};

CC.wc = (function () {
  const DAYS = 365;

  // Site ratios for period p (0 = prior year, 1 = current year).
  function siteRatios(model, p) {
    const { is, bs } = model;
    const sales = is.revenue.total[p];
    const cogs = is.cogs.total[p];
    const creditSales = is.revenue.fleet[p];               // fleet accounts are the only sales on credit
    const r = {
      sales, cogs, creditSales,
      ar: bs.receivables[p], inventory: bs.inventory[p], ap: bs.payables[p], deferred: bs.deferredRevenue[p],
    };
    r.dso = (r.ar / sales) * DAYS;
    r.dsoCredit = creditSales > 0 ? (r.ar / creditSales) * DAYS : null;
    r.dio = (r.inventory / cogs) * DAYS;
    r.dpo = (r.ap / cogs) * DAYS;
    r.ccc = r.dio + r.dso - r.dpo;
    r.dpoFloored = Math.max(r.dpo, 0);
    r.cccFloored = r.dio + r.dso - r.dpoFloored;
    r.deferredDays = (r.deferred / sales) * DAYS;
    return r;
  }

  // MCW ratios for the benchmark year (latest year with cost of revenue).
  function mcwRatios(bench) {
    const i = bench.years.indexOf(bench.ratioYear);
    const d = bench.data;
    const r = {
      year: bench.ratioYear, sales: d.revenue[i], cogs: d.costOfRevenue[i],
      ar: d.accountsReceivable[i], inventory: d.inventory[i], ap: d.accountsPayable[i], deferred: d.deferredRevenue[i],
    };
    r.dso = (r.ar / r.sales) * DAYS;
    r.dio = (r.inventory / r.cogs) * DAYS;
    r.dpo = (r.ap / r.cogs) * DAYS;
    r.ccc = r.dio + r.dso - r.dpo;
    r.deferredDays = (r.deferred / r.sales) * DAYS;
    return r;
  }

  // Cash that would be released if the site matched MCW's days (positive = cash freed).
  function benchmarkGaps(site, mcw) {
    return {
      dso: ((site.dso - mcw.dso) / DAYS) * site.sales,
      dio: ((site.dio - mcw.dio) / DAYS) * site.cogs,
      dpo: ((mcw.dpo - site.dpo) / DAYS) * site.cogs,
    };
  }

  // Credit-policy change (incremental analysis).
  // x: { sales0, sales1, dso0, dso1, v, k, bad0, bad1, disc, discTaken, tax }
  //   v = variable cost ratio, k = cost of capital, bad = bad-debt % of credit sales,
  //   disc = cash discount %, discTaken = share of new-policy customers taking it.
  function creditPolicy(x) {
    const side = (sales, dso, bad, disc, taken) => {
      const ar = (sales * dso) / DAYS;
      const investment = ar * x.v;                       // receivables are carried at variable cost
      return {
        sales, ar, investment,
        contribution: sales * (1 - x.v),
        carrying: investment * x.k,
        badDebts: sales * bad,
        discounts: sales * disc * taken,
      };
    };
    const now = side(x.sales0, x.dso0, x.bad0, 0, 0);
    const prop = side(x.sales1, x.dso1, x.bad1, x.disc, x.discTaken);
    const delta = {};
    for (const k of Object.keys(now)) delta[k] = prop[k] - now[k];
    const pretax = delta.contribution - delta.carrying - delta.badDebts - delta.discounts;
    return { now, prop, delta, pretax, aftertax: pretax * (1 - x.tax) };
  }

  return { siteRatios, mcwRatios, benchmarkGaps, creditPolicy };
})();
