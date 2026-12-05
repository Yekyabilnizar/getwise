// GetStock – metode prediksi harga. Fungsi murni (tanpa DOM) supaya bisa diuji di Node.
// Masukan: data harian { c: close[], h: high[], l: low[] }, horizon H (hari bursa).
// Keluaran metode "path": { mid[H], lo90[H], hi90[H], lo50[H], hi50[H] } dalam harga (indeks 0 = 1 hari ke depan).
(function (root) {
  const Z90 = 1.6449, Z50 = 0.6745;
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const logs = c => c.map(Math.log);
  const rets = c => { const r = []; for (let i = 1; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1])); return r; };
  // ubah (pusat log, simpangan log) menjadi pita harga
  const bandLog = (mu, s) => ({ mid: Math.exp(mu), lo90: Math.exp(mu - Z90 * s), hi90: Math.exp(mu + Z90 * s), lo50: Math.exp(mu - Z50 * s), hi50: Math.exp(mu + Z50 * s) });
  const pack = arr => ({ mid: arr.map(x => x.mid), lo90: arr.map(x => x.lo90), hi90: arr.map(x => x.hi90), lo50: arr.map(x => x.lo50), hi50: arr.map(x => x.hi50) });

  // 1) Tren linear: regresi log-harga terhadap waktu pada W hari terakhir
  function linear(d, H, W = 120) {
    const y = logs(d.c.slice(-W)), n = y.length, xs = y.map((_, i) => i), xm = mean(xs), ym = mean(y);
    let sxx = 0, sxy = 0; xs.forEach((x, i) => { sxx += (x - xm) ** 2; sxy += (x - xm) * (y[i] - ym); });
    const b = sxy / sxx, a = ym - b * xm;
    const s = sd(y.map((v, i) => v - (a + b * i))), sr = sd(rets(d.c.slice(-W - 1)));
    // residual tren saling berkorelasi, jadi pita = simpangan residual + ketidakpastian kemiringan + acak harian yang menumpuk
    return pack(Array.from({ length: H }, (_, k) => { const x = n - 1 + k + 1; return bandLog(a + b * x, Math.sqrt(s * s * (1 + 1 / n + (x - xm) ** 2 / sxx) + sr * sr * (k + 1))); }));
  }

  // 2) Holt (pemulusan eksponensial ganda, teredam) pada log-harga; parameter dipilih dari error 1 langkah terkecil
  function holt(d, H, W = 250) {
    const y = logs(d.c.slice(-W));
    let best = null;
    for (const al of [0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) for (const be of [0.01, 0.03, 0.08, 0.15]) for (const ph of [0.9, 0.95, 0.98]) {
      let l = y[0], b = y[1] - y[0], sse = 0;
      for (let i = 1; i < y.length; i++) {
        const f = l + ph * b, e = y[i] - f; sse += e * e;
        const nl = al * y[i] + (1 - al) * (l + ph * b); b = be * (nl - l) + (1 - be) * ph * b; l = nl;
      }
      if (!best || sse < best.sse) best = { al, be, ph, l, b, sse };
    }
    const s1 = Math.sqrt(best.sse / (y.length - 1));
    const out = []; let damp = 0, v = 0;
    for (let h = 1; h <= H; h++) {
      damp += best.ph ** h;
      const cj = best.al * (1 + best.be * (h - 1)); v += h === 1 ? 1 : cj * cj;
      out.push(bandLog(best.l + damp * best.b, s1 * Math.sqrt(v)));
    }
    return Object.assign(pack(out), { params: { alpha: best.al, beta: best.be, phi: best.ph } });
  }

  // penyelesaian sistem linear kecil (eliminasi Gauss)
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]];
      if (Math.abs(M[i][i]) < 1e-12) return null;
      for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }
  // 3) Autoregresif AR(p) pada return log harian (OLS), lalu dijumlahkan menjadi jalur harga
  function ar(d, H, p = 5, W = 500) {
    const r = rets(d.c.slice(-W)), n = r.length, k = p + 1;
    const A = Array.from({ length: k }, () => new Array(k).fill(0)), bv = new Array(k).fill(0);
    for (let t = p; t < n; t++) {
      const x = [1]; for (let j = 1; j <= p; j++) x.push(r[t - j]);
      for (let i = 0; i < k; i++) { bv[i] += x[i] * r[t]; for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; }
    }
    for (let i = 1; i < k; i++) A[i][i] += 1e-6; // sedikit regularisasi
    const beta = solve(A, bv) || [mean(r), ...new Array(p).fill(0)];
    const res = []; for (let t = p; t < n; t++) { let f = beta[0]; for (let j = 1; j <= p; j++) f += beta[j] * r[t - j]; res.push(r[t] - f); }
    const s = sd(res);
    // bobot psi untuk varian kumulatif
    const psi = [1]; for (let j = 1; j < H; j++) { let v = 0; for (let i = 1; i <= p && i <= j; i++) v += beta[i] * psi[j - i]; psi.push(v); }
    const hist = r.slice(-p), y0 = Math.log(d.c[d.c.length - 1]);
    let cum = 0, cumPsi = 0, varc = 0; const out = [];
    for (let h = 1; h <= H; h++) {
      let f = beta[0]; for (let j = 1; j <= p; j++) f += beta[j] * hist[hist.length - j];
      hist.push(f); cum += f;
      cumPsi += psi[h - 1]; varc += cumPsi * cumPsi;
      out.push(bandLog(y0 + cum, s * Math.sqrt(varc)));
    }
    return Object.assign(pack(out), { params: { p, coef: beta } });
  }

  // generator acak deterministik (supaya hasil simulasi sama setiap kali dibuka)
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
  function gauss(rand) { let u = 0, v = 0; while (u === 0) u = rand(); v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  // 4) Simulasi Monte Carlo (gerak Brown geometris) dengan drift & volatilitas 1 tahun terakhir
  function monteCarlo(d, H, N = 2000, W = 252, paths = 0) {
    const r = rets(d.c.slice(-W - 1)), mu = mean(r), s = sd(r), p0 = d.c[d.c.length - 1];
    const rand = rng(Math.round(p0 * 1000) + H);
    const end = Array.from({ length: H }, () => new Float64Array(N)), samples = [];
    for (let i = 0; i < N; i++) {
      let lp = Math.log(p0); const path = paths && i < paths ? [] : null;
      for (let h = 0; h < H; h++) { lp += mu - s * s / 2 + s * gauss(rand); end[h][i] = Math.exp(lp); if (path) path.push(end[h][i]); }
      if (path) samples.push(path);
    }
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
    const out = end.map(a => { const s2 = Array.from(a).sort((x, y) => x - y); return { mid: q(s2, 0.5), lo90: q(s2, 0.05), hi90: q(s2, 0.95), lo50: q(s2, 0.25), hi50: q(s2, 0.75) }; });
    const last = Array.from(end[H - 1]), pUp = last.filter(x => x > p0).length / N;
    return Object.assign(pack(out), { samples, params: { mu, sigma: s, pUp } });
  }

  // 5) Naif: harga besok = harga hari ini (pembanding minimum yang harus dikalahkan)
  function naive(d, H, W = 252) {
    const s = sd(rets(d.c.slice(-W - 1))), y0 = Math.log(d.c[d.c.length - 1]);
    return pack(Array.from({ length: H }, (_, k) => bandLog(y0, s * Math.sqrt(k + 1))));
  }

  // 6) Kanal regresi linear (harga, bukan log) 60 hari, diperpanjang; pita = ±1σ dan ±2σ dari garis tengah
  function channel(d, H, W = 60) {
    const y = d.c.slice(-W), n = y.length, xm = (n - 1) / 2, ym = mean(y);
    let sxx = 0, sxy = 0; y.forEach((v, i) => { sxx += (i - xm) ** 2; sxy += (i - xm) * (v - ym); });
    const b = sxy / sxx, a = ym - b * xm, s = sd(y.map((v, i) => v - (a + b * i)));
    const out = Array.from({ length: H }, (_, k) => { const m = a + b * (n + k); return { mid: m, lo90: m - 2 * s, hi90: m + 2 * s, lo50: m - s, hi50: m + s }; });
    return Object.assign(pack(out), { params: { slopePerDay: b, width: 2 * s, pos: (d.c.at(-1) - (a + b * (n - 1))) / (s || 1) } });
  }

  // ATR (rata-rata rentang sebenarnya) 14 hari
  function atr(d, n = 14) {
    const tr = []; for (let i = 1; i < d.c.length; i++) tr.push(Math.max(d.h[i] - d.l[i], Math.abs(d.h[i] - d.c[i - 1]), Math.abs(d.l[i] - d.c[i - 1])));
    return mean(tr.slice(-n));
  }
  // 7) Skor sinyal indikator (MA, RSI, MACD) → arah & besaran gerak berbasis ATR
  function signals(d, H, Ind) {
    const c = d.c, n = c.length, p = c[n - 1];
    const ma20 = Ind.sma(c, 20)[n - 1], ma50 = Ind.sma(c, 50)[n - 1], ma200 = Ind.sma(c, 200)[n - 1];
    const rsi = Ind.rsi(c, 14)[n - 1], m = Ind.macd(c), hist = m.hist[n - 1], histPrev = m.hist[n - 2];
    const list = [];
    const add = (ok, w, yes, no) => { if (ok == null) return; list.push({ s: ok ? w : -w, t: ok ? yes : no }); };
    add(ma20 != null ? p > ma20 : null, 1, 'Harga di atas MA20', 'Harga di bawah MA20');
    add(ma20 != null && ma50 != null ? ma20 > ma50 : null, 1, 'MA20 di atas MA50 (tren menengah naik)', 'MA20 di bawah MA50 (tren menengah turun)');
    add(ma200 != null ? p > ma200 : null, 1, 'Harga di atas MA200 (tren panjang naik)', 'Harga di bawah MA200 (tren panjang turun)');
    add(m.line[n - 1] != null && m.signal[n - 1] != null ? m.line[n - 1] > m.signal[n - 1] : null, 1, 'MACD di atas garis sinyal', 'MACD di bawah garis sinyal');
    add(hist != null && histPrev != null ? hist > histPrev : null, 0.5, 'Histogram MACD menguat', 'Histogram MACD melemah');
    if (rsi != null) {
      if (rsi >= 70) list.push({ s: -1, t: `RSI ${rsi.toFixed(0)}: jenuh beli, rawan koreksi` });
      else if (rsi <= 30) list.push({ s: 1, t: `RSI ${rsi.toFixed(0)}: jenuh jual, peluang pantulan` });
      else list.push({ s: rsi >= 50 ? 0.5 : -0.5, t: `RSI ${rsi.toFixed(0)}: momentum ${rsi >= 50 ? 'positif' : 'negatif'}` });
    }
    const max = list.reduce((a, x) => a + Math.abs(x.s), 0) || 1, score = list.reduce((a, x) => a + x.s, 0) / max;
    const A = atr(d);
    const out = Array.from({ length: H }, (_, k) => {
      const sq = Math.sqrt(k + 1), m2 = p + score * 0.5 * A * sq;
      return { mid: m2, lo90: m2 - 1.6 * A * sq, hi90: m2 + 1.6 * A * sq, lo50: m2 - 0.7 * A * sq, hi50: m2 + 0.7 * A * sq };
    });
    return Object.assign(pack(out), { params: { score, atr: A, list } });
  }

  // 8) Fibonacci & support/resistance: level harga, bukan jalur
  function levels(d, W = 120) {
    const c = d.c.slice(-W), h = d.h.slice(-W), l = d.l.slice(-W), n = c.length, p = c[n - 1];
    let hi = -Infinity, lo = Infinity, hiI = 0, loI = 0;
    for (let i = 0; i < n; i++) { if (h[i] > hi) { hi = h[i]; hiI = i; } if (l[i] < lo) { lo = l[i]; loI = i; } }
    const up = loI < hiI, R = hi - lo, out = [];
    // tren naik: retracement dari puncak ke bawah, ekstensi di atas puncak; tren turun: sebaliknya
    [0.236, 0.382, 0.5, 0.618, 0.786].forEach(f => out.push({ p: up ? hi - R * f : lo + R * f, t: `Retracement ${(f * 100).toFixed(1).replace('.', ',')}%`, k: 'fib' }));
    [1.272, 1.618].forEach(f => out.push({ p: up ? lo + R * f : hi - R * f, t: `Ekstensi ${(f * 100).toFixed(1).replace('.', ',')}%`, k: 'ext' }));
    out.push({ p: hi, t: `Puncak ${W} hari`, k: 'sr' }, { p: lo, t: `Dasar ${W} hari`, k: 'sr' });
    // pivot lokal (puncak/lembah 5 hari di kiri & kanan) sebagai support/resistance tambahan
    for (let i = 5; i < n - 5; i++) {
      const winH = h.slice(i - 5, i + 6), winL = l.slice(i - 5, i + 6);
      if (h[i] === Math.max(...winH) && h[i] !== hi) out.push({ p: h[i], t: 'Pivot puncak', k: 'pv' });
      if (l[i] === Math.min(...winL) && l[i] !== lo) out.push({ p: l[i], t: 'Pivot lembah', k: 'pv' });
    }
    const pos = out.filter(x => x.p > 0);
    const res = pos.filter(x => x.p > p * 1.002).sort((a, b) => a.p - b.p), sup = pos.filter(x => x.p < p * 0.998).sort((a, b) => b.p - a.p);
    return { up, hi, lo, all: pos, res: res.slice(0, 3), sup: sup.slice(0, 3) };
  }

  // Gabungan: rata-rata metode statistik
  function ensemble(parts) {
    const H = parts[0].mid.length, keys = ['mid', 'lo90', 'hi90', 'lo50', 'hi50'], o = {};
    keys.forEach(k => { o[k] = Array.from({ length: H }, (_, i) => mean(parts.map(p => p[k][i]))); });
    return o;
  }

  // Uji mundur (backtest): ramal H hari dari beberapa titik di masa lalu, bandingkan dengan harga sebenarnya
  function backtest(d, H, fn, K = 24, step = 5) {
    const n = d.c.length, errs = [], dirs = [], cover = [];
    for (let k = K - 1; k >= 0; k--) {
      const o = n - 1 - H - k * step; if (o < 260) continue;
      const sub = { c: d.c.slice(0, o + 1), h: d.h.slice(0, o + 1), l: d.l.slice(0, o + 1) };
      let f; try { f = fn(sub, H); } catch { continue; }
      const pred = f.mid[H - 1], act = d.c[o + H], base = d.c[o];
      if (!isFinite(pred)) continue;
      errs.push(Math.abs(pred - act) / act);
      if (Math.abs(pred - base) / base > 0.002) dirs.push(Math.sign(pred - base) === Math.sign(act - base));
      cover.push(act >= f.lo90[H - 1] && act <= f.hi90[H - 1]);
    }
    if (!errs.length) return null;
    return { mape: mean(errs) * 100, dir: dirs.length ? dirs.filter(Boolean).length / dirs.length * 100 : null, cover: cover.filter(Boolean).length / cover.length * 100, n: errs.length };
  }

  const api = { linear, holt, ar, monteCarlo, naive, channel, signals, levels, ensemble, backtest, atr };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Forecast = api;
})(typeof window !== 'undefined' ? window : globalThis);
