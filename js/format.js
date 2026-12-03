// Number formatting helpers shared by every tab.
window.CC = window.CC || {};

CC.fmt = {
  usd(v, digits = 0) {
    if (v == null || !isFinite(v)) return "n/a";
    const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return (v < 0 ? "-$" : "$") + s;
  },
  // Compact dollars, e.g. $2.40M or $830K
  usdShort(v) {
    if (v == null || !isFinite(v)) return "n/a";
    const a = Math.abs(v), sign = v < 0 ? "-" : "";
    if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
    if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(0)}K`;
    return `${sign}$${a.toFixed(0)}`;
  },
  num(v, digits = 0) {
    if (v == null || !isFinite(v)) return "n/a";
    return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  },
  pct(v, digits = 1) {
    if (v == null || !isFinite(v)) return "n/a";
    return (v * 100).toFixed(digits) + "%";
  },
  // Percent change between two values, with the sign shown.
  change(prior, current) {
    if (prior == null || current == null || prior === 0) return "n/a";
    const c = (current - prior) / Math.abs(prior);
    return (c >= 0 ? "+" : "") + (c * 100).toFixed(1) + "%";
  },
  esc(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  },
};
