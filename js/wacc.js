// Cost of capital: pure-play beta (Hamada unlever/relever), CAPM, WACC.
window.CC = window.CC || {};

CC.wacc = (function () {
  // Pre-tax cost of debt for the site: current-year interest / average debt.
  // Interest excludes the one-time loss on early debt extinguishment.
  function siteCostOfDebt(model) {
    const { is, bs } = model;
    const interest = is.interestExpense[1];
    const avgDebt = (bs.debt[0] + bs.debt[1]) / 2;
    return { value: avgDebt > 0 ? interest / avgDebt : null, interest, avgDebt };
  }

  // x: { rf, mrp, betaL, compDebt, compEquity, compTax, siteTax, kd, debtWeight }
  // debtWeight: target D/(D+E) for the site; defaults to the comp's market weights.
  function compute(x) {
    const compDE = x.compDebt / x.compEquity;
    const betaU = x.betaL / (1 + (1 - x.compTax) * compDE);
    const wd = x.debtWeight != null ? x.debtWeight : x.compDebt / (x.compDebt + x.compEquity);
    const we = 1 - wd;
    const targetDE = wd / we;
    const betaRelevered = betaU * (1 + (1 - x.siteTax) * targetDE);
    const ke = x.rf + betaRelevered * x.mrp;
    const kdAfterTax = x.kd * (1 - x.siteTax);
    const wacc = wd * kdAfterTax + we * ke;
    return { compDE, betaU, wd, we, targetDE, betaRelevered, ke, kdAfterTax, wacc };
  }

  return { siteCostOfDebt, compute };
})();
