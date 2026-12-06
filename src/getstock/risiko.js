/* GetStock – mesin analisis risiko & kekuatan relatif (fungsi murni, bisa diuji di Node).
   Dipakai oleh risiko-ui.js: risiko portofolio (volatilitas, drawdown, Sharpe, beta, korelasi, alokasi
   min-varians/maks-Sharpe), peringkat kekuatan relatif vs indeks, dan pola musiman bulanan. */
(function (root) {
  const DAY = 86400;
  const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) : NaN; };
  const cov = (a, b) => { const ma = mean(a), mb = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return a.length > 1 ? s / (a.length - 1) : NaN; };
  const corr = (a, b) => { const d = sd(a) * sd(b); return d ? cov(a, b) / d : null; };

  /* Return harian sederhana yang disejajarkan per tanggal untuk semua seri ({t, c}).
     Hanya tanggal yang ada di semua seri yang dipakai, supaya return dibandingkan pada hari yang sama. */
  function align(series) {
    const maps = series.map(s => { const m = new Map(); s.t.forEach((t, i) => { if (s.c[i] > 0) m.set(Math.floor(t / DAY), s.c[i]); }); return m; });
    const days = [...maps[0].keys()].filter(d => maps.every(m => m.has(d))).sort((a, b) => a - b);
    const R = series.map(() => []);
    for (let k = 1; k < days.length; k++) maps.forEach((m, i) => R[i].push(m.get(days[k]) / m.get(days[k - 1]) - 1));
    return { days: days.slice(1), R };
  }

  function maxDD(rets) { // dari deret return → drawdown terdalam (negatif, dalam pecahan)
    let v = 1, peak = 1, dd = 0, from = 0, pk = 0, to = 0;
    rets.forEach((r, i) => { v *= 1 + r; if (v > peak) { peak = v; pk = i + 1; } const d = v / peak - 1; if (d < dd) { dd = d; to = i + 1; from = pk; } });
    return { dd, from, to };
  }

  /* Statistik satu deret return. ppy = periode per tahun (252 harian), rf = suku bunga bebas risiko per tahun (pecahan). */
  function stats(r, { ppy = 252, rf = 0, bench } = {}) {
    const m = mean(r), s = sd(r), vol = s * Math.sqrt(ppy);
    const growth = r.reduce((v, x) => v * (1 + x), 1), years = r.length / ppy;
    const cagr = years > 0 ? growth ** (1 / years) - 1 : NaN;
    const annRet = m * ppy;
    const down = r.filter(x => x < 0), dsd = down.length > 1 ? Math.sqrt(down.reduce((a, x) => a + x * x, 0) / down.length) * Math.sqrt(ppy) : NaN;
    const sorted = r.slice().sort((a, b) => a - b), var95 = sorted.length >= 20 ? -sorted[Math.floor(sorted.length * 0.05)] : null;
    const out = { n: r.length, annRet, cagr, totalRet: growth - 1, vol, sharpe: vol ? (annRet - rf) / vol : null, sortino: dsd ? (annRet - rf) / dsd : null, maxDD: maxDD(r).dd, var95 };
    if (bench) {
      const vb = cov(bench, bench); out.beta = vb ? cov(r, bench) / vb : null; out.corr = corr(r, bench);
      out.alpha = out.beta != null ? annRet - (rf + out.beta * (mean(bench) * ppy - rf)) : null;
    }
    return out;
  }

  function covMatrix(R, ppy = 252) { return R.map(a => R.map(b => cov(a, b) * ppy)); }
  const mulV = (M, w) => M.map(row => row.reduce((s, x, j) => s + x * w[j], 0));
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  function portRet(R, w) { return R[0].map((_, k) => R.reduce((s, r, i) => s + w[i] * r[k], 0)); }

  /* Proyeksi ke {w ≥ 0, w ≤ cap, Σw = 1} dengan bisection pada tau. */
  function project(v, cap) {
    const n = v.length; cap = Math.max(cap, 1 / n);
    let lo = Math.min(...v) - cap, hi = Math.max(...v);
    for (let it = 0; it < 100; it++) { const tau = (lo + hi) / 2, s = v.reduce((a, x) => a + Math.min(cap, Math.max(0, x - tau)), 0); if (s > 1) lo = tau; else hi = tau; }
    const tau = (lo + hi) / 2; return v.map(x => Math.min(cap, Math.max(0, x - tau)));
  }
  /* Optimasi long-only dengan batas porsi per saham: 'minvar' (varians terkecil) atau 'sharpe' (rasio Sharpe terbesar). */
  function optimize(mu, S, { kind = 'minvar', rf = 0, cap = 0.4, iters = 3000 } = {}) {
    const n = mu.length; if (!n) return [];
    let w = project(Array(n).fill(1 / n), cap);
    const scale = Math.max(...S.map((r, i) => r[i]), 1e-9);
    for (let it = 0; it < iters; it++) {
      const Sw = mulV(S, w), v = dot(w, Sw), lr = 0.5 / scale / (1 + it / 500);
      let g;
      if (kind === 'minvar') g = Sw.map(x => -2 * x);
      else { const sdv = Math.sqrt(Math.max(v, 1e-12)), ex = dot(w, mu) - rf; g = mu.map((m, i) => (m * sdv - ex * Sw[i] / sdv) / v); }
      const nw = project(w.map((x, i) => x + lr * g[i] * (kind === 'minvar' ? 1 : scale)), cap);
      if (nw.every((x, i) => Math.abs(x - w[i]) < 1e-9)) { w = nw; break; }
      w = nw;
    }
    return w;
  }
  function portStats(w, mu, S, rf = 0) { const r = dot(w, mu), vol = Math.sqrt(Math.max(0, dot(w, mulV(S, w)))); return { ret: r, vol, sharpe: vol ? (r - rf) / vol : null }; }
  function riskContrib(w, S) { const Sw = mulV(S, w), v = dot(w, Sw); return w.map((x, i) => (v ? x * Sw[i] / v : 0)); }
  /* Return harapan yang disusutkan ke rata-rata kelompok: return historis sangat berisik, jadi alokasi tidak terlalu ekstrem. */
  function shrinkMu(mu, k = 0.5) { const m = mean(mu); return mu.map(x => k * m + (1 - k) * x); }

  /* Kekuatan relatif: return saham dikurangi return indeks untuk tiap periode (jumlah hari bursa). */
  const RS_PER = [[21, '1 bln'], [63, '3 bln'], [126, '6 bln'], [250, '1 thn']];
  // data "1 tahun" berisi ±240–250 hari bursa, jadi periode yang sedikit lebih panjang dari data (≤10%) memakai titik pertama
  function periodRet(c, n) { const L = c.length; if (L <= n && L - 1 >= n * 0.9) n = L - 1; return L > n && c[L - 1 - n] > 0 ? c[L - 1] / c[L - 1 - n] - 1 : null; }
  function relStrength(items, idx) {
    const ix = Object.fromEntries(RS_PER.map(([n]) => [n, periodRet(idx.c, n)]));
    const rows = items.map(it => {
      const r = Object.fromEntries(RS_PER.map(([n]) => [n, periodRet(it.c, n)]));
      const ex = Object.fromEntries(RS_PER.map(([n]) => [n, r[n] != null && ix[n] != null ? r[n] - ix[n] : null]));
      // skor gaya IBD: kuartal terakhir berbobot 40%, tiga kuartal sebelumnya masing-masing 20%
      const q = k => { const a = periodRet(it.c, 63 * k), b = k > 1 ? periodRet(it.c, 63 * (k - 1)) : 0; return a != null && b != null ? (1 + a) / (1 + b) - 1 : null; };
      const qs = [1, 2, 3, 4].map(q), raw = qs[0] == null ? null : 0.4 * qs[0] + 0.2 * (qs[1] ?? 0) + 0.2 * (qs[2] ?? 0) + 0.2 * (qs[3] ?? 0);
      // garis RS (harga saham / indeks) di atas rata-rata 50 harinya = sedang menguat dibanding indeks
      const ratio = alignRatio(it, idx), L = ratio.length, ma = L >= 50 ? mean(ratio.slice(-50)) : null;
      const trend = ma ? (ratio[L - 1] / ma - 1) : null;
      return { symbol: it.symbol, name: it.name, r, ex, raw, trend, line: ratio.slice(-126) };
    });
    const ranked = rows.filter(r => r.raw != null).sort((a, b) => a.raw - b.raw);
    ranked.forEach((r, i) => { r.rating = ranked.length > 1 ? Math.max(1, Math.round(1 + (i / (ranked.length - 1)) * 98)) : 50; });
    return { rows, ix };
  }
  function alignRatio(it, idx) {
    const m = new Map(); idx.t.forEach((t, i) => { if (idx.c[i] > 0) m.set(Math.floor(t / DAY), idx.c[i]); });
    const out = []; it.t.forEach((t, i) => { const b = m.get(Math.floor(t / DAY)); if (b && it.c[i] > 0) out.push(it.c[i] / b); });
    return out;
  }

  /* Musiman: dari candle bulanan ({time, close}) → return tiap bulan kalender (Jan–Des).
     Bulan berjalan yang belum selesai diabaikan (now = detik unix saat ini). */
  function seasonality(candles, now = Date.now() / 1000) {
    const cur = new Date(now * 1000), curKey = cur.getUTCFullYear() * 12 + cur.getUTCMonth();
    const byM = new Map();
    candles.forEach(c => { if (!(c.close > 0)) return; const d = new Date((c.time + 3 * DAY) * 1000), k = d.getUTCFullYear() * 12 + d.getUTCMonth(); byM.set(k, c.close); });
    const keys = [...byM.keys()].sort((a, b) => a - b), months = Array.from({ length: 12 }, () => []), years = {};
    for (let i = 1; i < keys.length; i++) {
      const k = keys[i]; if (k >= curKey || keys[i - 1] !== k - 1) continue;
      const r = byM.get(k) / byM.get(k - 1) - 1, m = k % 12, y = Math.floor(k / 12);
      months[m].push(r); (years[y] = years[y] || Array(12).fill(null))[m] = r;
    }
    const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
    return {
      months: months.map((a, m) => ({ m, n: a.length, avg: a.length ? mean(a) : null, med: med(a), win: a.length ? a.filter(x => x > 0).length / a.length : null, best: a.length ? Math.max(...a) : null, worst: a.length ? Math.min(...a) : null })),
      years,
    };
  }

  const api = { mean, sd, cov, corr, align, maxDD, stats, covMatrix, portRet, project, optimize, portStats, riskContrib, shrinkMu, RS_PER, periodRet, relStrength, seasonality };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Risk = api;
})(typeof window !== 'undefined' ? window : globalThis);
