/* GetStock – rumus valuasi & analisis laporan keuangan (fungsi murni, bisa diuji di Node).
   Input: respons /api/getstock/financials (worker/valuasi.js). Tampilan ada di valuasi.js. */
(function (root) {
  const ok = v => v != null && isFinite(v);
  const div = (a, b) => (ok(a) && ok(b) && b !== 0 ? a / b : null);
  const median = a => { const s = a.filter(ok).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = a => { const s = a.filter(ok); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : null; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** Faktor stock split setelah tanggal laporan, supaya jumlah saham lama sebanding dengan harga yang sudah disesuaikan split. */
  function splitFactor(dateStr, splits) {
    const t = Date.parse(dateStr) / 1000;
    return (splits || []).filter(s => s.date > t && s.num > 0 && s.den > 0).reduce((f, s) => f * (s.num / s.den), 1);
  }

  /** Rasio per tahun: margin, ROE, ROA, DER, pertumbuhan, dan nilai per saham dalam mata uang harga. */
  function annual(d) {
    const ys = d.years || [], fx = ok(d.fx) ? d.fx : 1;
    return ys.map((y, i) => {
      const p = i ? ys[i - 1] : null;
      const sh = adjShares(y, ys, d.splits);
      const avgEq = p && ok(p.equity) && ok(y.equity) ? (p.equity + y.equity) / 2 : y.equity;
      return {
        date: y.date, year: +y.date.slice(0, 4),
        revenue: y.revenue ?? null, netIncome: y.netIncome ?? null, equity: y.equity ?? null, fcf: y.fcf ?? null,
        gpm: div(y.grossProfit, y.revenue), opm: div(y.operatingIncome, y.revenue), npm: div(y.netIncome, y.revenue),
        roe: avgEq > 0 ? div(y.netIncome, avgEq) : null,
        roa: div(y.netIncome, p && ok(p.assets) ? (p.assets + y.assets) / 2 : y.assets),
        der: ok(y.equity) && y.equity > 0 ? div(y.debt ?? 0, y.equity) : null,
        revGrowth: p ? growth(y.revenue, p.revenue) : null, niGrowth: p ? growth(y.netIncome, p.netIncome) : null,
        shares: sh,
        eps: sh ? div(y.netIncome, sh) * fx : null,
        bvps: sh ? div(y.equity, sh) * fx : null,
        fcfps: sh && ok(y.fcf) ? div(y.fcf, sh) * fx : null,
      };
    });
  }
  /** Jumlah saham sebanding harga sekarang. Yahoo kadang sudah menyesuaikan split di laporan lama, kadang belum:
      pilih versi (asli / dikali faktor split) yang paling dekat dengan jumlah saham laporan terakhir. */
  function adjShares(y, ys, splits) {
    if (!ok(y.shares) || y.shares <= 0) return null;
    const f = splitFactor(y.date, splits), last = ys.filter(x => ok(x.shares) && x.shares > 0).at(-1);
    if (f === 1 || !last) return y.shares;
    const ref = last.shares * splitFactor(last.date, splits), d = v => Math.abs(Math.log(v / ref));
    return d(y.shares * f) <= d(y.shares) ? y.shares * f : y.shares;
  }
  function growth(a, b) { return ok(a) && ok(b) && b > 0 ? a / b - 1 : null; }
  /** Pertumbuhan tahunan majemuk dari nilai pertama ke terakhir (hanya bila keduanya positif). */
  function cagr(vals) {
    const v = vals.filter(ok);
    if (v.length < 2 || v[0] <= 0 || v.at(-1) <= 0) return null;
    return (v.at(-1) / v[0]) ** (1 / (v.length - 1)) - 1;
  }

  /** Graham number = √(22,5 × EPS × nilai buku per saham). Tidak berlaku bila EPS atau ekuitas negatif. */
  function graham(eps, bvps) { return ok(eps) && ok(bvps) && eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : null; }

  /**
   * DCF dua tahap per saham. base = arus kas per saham tahun terakhir (FCF atau laba).
   * Tahun 1–5 tumbuh g, tahun 6–10 turun bertahap ke gT, lalu nilai terminal Gordon.
   */
  function dcf({ base, g, gT, r, n = 10 }) {
    if (!ok(base) || base <= 0 || !ok(g) || !ok(gT) || !ok(r) || r <= gT) return null;
    let cf = base, pv = 0; const flows = [];
    for (let t = 1; t <= n; t++) {
      const gt = t <= n / 2 ? g : g + (gT - g) * ((t - n / 2) / (n / 2));
      cf *= 1 + gt;
      const d = cf / (1 + r) ** t; pv += d; flows.push({ t, cf, pv: d, g: gt });
    }
    const tv = (cf * (1 + gT)) / (r - gT), pvTv = tv / (1 + r) ** n;
    return { value: pv + pvTv, pvFlows: pv, pvTerminal: pvTv, flows, terminalShare: pvTv / (pv + pvTv) };
  }

  /** Asumsi awal DCF: pertumbuhan dari CAGR laba/pendapatan (dibatasi 0–15%), diskonto & terminal per pasar. */
  function dcfDefaults(rows, market, financial) {
    const gr = cagr(rows.map(r => r.netIncome)) ?? cagr(rows.map(r => r.revenue));
    const fcfs = rows.slice(-3).map(r => r.fcfps).filter(ok);
    const fcfAvg = fcfs.length ? mean(fcfs) : null;
    return {
      basis: financial || !(fcfAvg > 0) ? 'eps' : 'fcf',
      g: +(clamp(ok(gr) ? gr : 0.05, 0, 0.15) * 100).toFixed(1),
      gT: market === 'us' ? 2.5 : 4,
      r: market === 'us' ? 9 : 12,
      fcfAvg,
    };
  }

  /**
   * PER & PBV historis bulanan: harga akhir bulan dibagi EPS/BVPS laporan tahunan terakhir yang sudah terbit
   * (dianggap terbit `lagDays` hari setelah tutup buku).
   */
  function multiples(prices, rows, lagDays = 90) {
    const out = [];
    for (const [t, c] of prices || []) {
      let r = null;
      for (const x of rows) if (Date.parse(x.date) / 1000 + lagDays * 86400 <= t) r = x;
      if (!r || !ok(c)) continue;
      out.push({ t, price: c, pe: r.eps > 0 ? c / r.eps : null, pbv: r.bvps > 0 ? c / r.bvps : null });
    }
    const st = k => {
      const v = out.map(x => x[k]).filter(ok);
      if (v.length < 6) return null;
      const s = [...v].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
      return { min: s[0], max: s.at(-1), median: median(v), p25: q(0.25), p75: q(0.75), n: v.length };
    };
    return { series: out, pe: st('pe'), pbv: st('pbv') };
  }
  /** Posisi nilai sekarang di rentang historis, 0 = termurah, 100 = termahal. */
  function percentile(v, series) {
    const s = series.filter(ok); if (!ok(v) || !s.length) return null;
    return (s.filter(x => x < v).length / s.length) * 100;
  }

  /**
   * Piotroski F-score (9 kriteria) dari dua laporan tahunan terakhir.
   * Kriteria yang datanya tidak ada (mis. laba kotor bank) ditandai null dan tidak dihitung.
   */
  function piotroski(years) {
    if (!years || years.length < 2) return null;
    const n = years.length, y = years[n - 1], p = years[n - 2], pp = n > 2 ? years[n - 3] : null;
    const roa = (a, prevA) => div(a.netIncome, ok(prevA && prevA.assets) ? prevA.assets : a.assets);
    const roaY = roa(y, p), roaP = roa(p, pp);
    const lev = (a, prevA) => div(a.ltDebt ?? (ok(a.debt) ? a.debt : null), ok(prevA && prevA.assets) ? (a.assets + prevA.assets) / 2 : a.assets);
    const cr = a => div(a.currentAssets, a.currentLiabilities);
    const gm = a => div(a.grossProfit, a.revenue);
    const at = (a, prevA) => div(a.revenue, ok(prevA && prevA.assets) ? prevA.assets : a.assets);
    const cmp = (a, b, better) => (ok(a) && ok(b) ? (better > 0 ? a > b : a < b) : null);
    const pct = v => (ok(v) ? (v * 100).toFixed(1).replace('.', ',') + '%' : '—');
    const x = v => (ok(v) ? v.toFixed(2).replace('.', ',') : '—');
    const crit = [
      { g: 'Profitabilitas', label: 'Laba bersih positif (ROA > 0)', ok: ok(roaY) ? roaY > 0 : null, detail: `ROA ${pct(roaY)}` },
      { g: 'Profitabilitas', label: 'Arus kas operasi positif', ok: ok(y.cfo) ? y.cfo > 0 : null, detail: '' },
      { g: 'Profitabilitas', label: 'ROA naik dari tahun lalu', ok: cmp(roaY, roaP, 1), detail: `${pct(roaP)} → ${pct(roaY)}` },
      { g: 'Profitabilitas', label: 'Arus kas operasi lebih besar dari laba (kualitas laba)', ok: ok(y.cfo) && ok(y.netIncome) ? y.cfo > y.netIncome : null, detail: '' },
      { g: 'Utang & likuiditas', label: 'Rasio utang jangka panjang turun', ok: cmp(lev(y, p), lev(p, pp), -1) ?? (lev(y, p) === 0 && lev(p, pp) === 0 ? true : null), detail: `${pct(lev(p, pp))} → ${pct(lev(y, p))} dari aset` },
      { g: 'Utang & likuiditas', label: 'Rasio lancar (current ratio) naik', ok: cmp(cr(y), cr(p), 1), detail: `${x(cr(p))} → ${x(cr(y))}` },
      { g: 'Utang & likuiditas', label: 'Tidak menerbitkan saham baru', ok: ok(y.shares) && ok(p.shares) ? y.shares <= p.shares * 1.005 : null, detail: '' },
      { g: 'Efisiensi', label: 'Margin laba kotor naik', ok: cmp(gm(y), gm(p), 1), detail: `${pct(gm(p))} → ${pct(gm(y))}` },
      { g: 'Efisiensi', label: 'Perputaran aset naik', ok: cmp(at(y, p), at(p, pp), 1), detail: `${x(at(p, pp))} → ${x(at(y, p))}×` },
    ];
    const avail = crit.filter(c => c.ok != null), score = avail.filter(c => c.ok).length;
    const ratio = avail.length ? score / avail.length : null;
    return { score, available: avail.length, criteria: crit, year: y.date, prevYear: p.date,
      level: ratio == null || avail.length < 5 ? null : ratio >= 7 / 9 ? 'kuat' : ratio >= 4.5 / 9 ? 'sedang' : 'lemah' };
  }

  /** Ringkasan: rata-rata nilai wajar yang tersedia dibanding harga. ±15% dianggap wajar. */
  function verdict(values, price) {
    const v = values.filter(ok).filter(x => x > 0);
    if (!v.length || !ok(price) || price <= 0) return null;
    const fair = median(v), mos = 1 - price / fair;
    return { fair, mos, label: mos > 0.15 ? 'Di bawah nilai wajar' : mos < -0.15 ? 'Di atas nilai wajar' : 'Sekitar nilai wajar', tone: mos > 0.15 ? 'up' : mos < -0.15 ? 'dn' : '' };
  }

  const api = { annual, cagr, graham, dcf, dcfDefaults, multiples, percentile, piotroski, verdict, splitFactor, median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Valuasi = api;
})(typeof window !== 'undefined' ? window : globalThis);
