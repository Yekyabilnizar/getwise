// Indikator teknikal. Semua fungsi menerima array angka dan mengembalikan array sepanjang input (null bila belum cukup data).
(function (root) {
  function sma(v, n) {
    const out = new Array(v.length).fill(null);
    let s = 0;
    for (let i = 0; i < v.length; i++) {
      s += v[i];
      if (i >= n) s -= v[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  }

  function ema(v, n) {
    const out = new Array(v.length).fill(null);
    if (v.length < n) return out;
    const k = 2 / (n + 1);
    let prev = v.slice(0, n).reduce((a, b) => a + b, 0) / n;
    out[n - 1] = prev;
    for (let i = n; i < v.length; i++) { prev = v[i] * k + prev * (1 - k); out[i] = prev; }
    return out;
  }

  // RSI Wilder
  function rsi(v, n = 14) {
    const out = new Array(v.length).fill(null);
    if (v.length <= n) return out;
    let g = 0, l = 0;
    for (let i = 1; i <= n; i++) { const d = v[i] - v[i - 1]; if (d > 0) g += d; else l -= d; }
    g /= n; l /= n;
    out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    for (let i = n + 1; i < v.length; i++) {
      const d = v[i] - v[i - 1];
      g = (g * (n - 1) + Math.max(d, 0)) / n;
      l = (l * (n - 1) + Math.max(-d, 0)) / n;
      out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
    return out;
  }

  function macd(v, f = 12, s = 26, sig = 9) {
    const ef = ema(v, f), es = ema(v, s);
    const line = v.map((_, i) => (ef[i] != null && es[i] != null ? ef[i] - es[i] : null));
    const start = line.findIndex(x => x != null);
    const signal = new Array(v.length).fill(null);
    if (start >= 0) {
      const e = ema(line.slice(start), sig);
      e.forEach((x, i) => (signal[start + i] = x));
    }
    const hist = line.map((x, i) => (x != null && signal[i] != null ? x - signal[i] : null));
    return { line, signal, hist };
  }

  function bollinger(v, n = 20, k = 2) {
    const mid = sma(v, n);
    const up = new Array(v.length).fill(null), lo = new Array(v.length).fill(null);
    for (let i = n - 1; i < v.length; i++) {
      let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += (v[j] - mid[i]) ** 2;
      const sd = Math.sqrt(s / n);
      up[i] = mid[i] + k * sd; lo[i] = mid[i] - k * sd;
    }
    return { mid, up, lo };
  }

  // Volatilitas tahunan dari return log harian (dalam %)
  function volatility(v, periodsPerYear = 252) {
    if (v.length < 3) return null;
    const r = [];
    for (let i = 1; i < v.length; i++) if (v[i - 1] > 0) r.push(Math.log(v[i] / v[i - 1]));
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    const varr = r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1);
    return Math.sqrt(varr * periodsPerYear) * 100;
  }

  const api = { sma, ema, rsi, macd, bollinger, volatility };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Ind = api;
})(this);
