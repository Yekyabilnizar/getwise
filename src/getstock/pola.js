/* GetStock – deteksi pola harga dan sinyal multi-timeframe (fungsi murni, bisa diuji di Node).
   Input: array candle {time, open, high, low, close, volume}. Tidak ada akses DOM di file ini; tampilannya di pola-ui.js. */
(function (root, Ind) {
  /* ---------- helper ---------- */
  function atr(cs, n = 14) {
    const out = new Array(cs.length).fill(null);
    let a = 0;
    for (let i = 1; i < cs.length; i++) {
      const c = cs[i], p = cs[i - 1];
      const tr = Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
      if (i <= n) { a += tr; if (i === n) { a /= n; out[i] = a; } continue; }
      a = (a * (n - 1) + tr) / n; // perataan Wilder
      out[i] = a;
    }
    return out;
  }
  // titik balik: puncak/lembah yang tertinggi/terendah dalam k candle di kiri dan kanan
  function pivots(cs, k = 5) {
    const hi = [], lo = [];
    for (let i = k; i < cs.length - k; i++) {
      let isH = true, isL = true;
      for (let j = i - k; j <= i + k && (isH || isL); j++) {
        if (j === i) continue;
        if (cs[j].high > cs[i].high || (j > i && cs[j].high === cs[i].high)) isH = false;
        if (cs[j].low < cs[i].low || (j > i && cs[j].low === cs[i].low)) isL = false;
      }
      if (isH) hi.push(i);
      if (isL) lo.push(i);
    }
    return { hi, lo };
  }
  // arah harga sebelum candle i: dibandingkan penutupan n candle sebelumnya, disaring dengan ATR
  function trendBefore(cs, i, a, n = 5) {
    if (i - 1 - n < 0 || a == null) return 0;
    const d = cs[i - 1].close - cs[i - 1 - n].close;
    return d > a * 0.8 ? 1 : d < -a * 0.8 ? -1 : 0;
  }

  /* ---------- pola candlestick ---------- */
  const CANDLE = {
    bullEngulf: { name: 'Bullish engulfing', dir: 1, short: 'BE', desc: 'Candle hijau menelan penuh badan candle merah sebelumnya setelah harga turun. Tanda pembeli mulai mengambil alih.' },
    bearEngulf: { name: 'Bearish engulfing', dir: -1, short: 'BE', desc: 'Candle merah menelan penuh badan candle hijau sebelumnya setelah harga naik. Tanda penjual mulai menekan.' },
    hammer: { name: 'Hammer', dir: 1, short: 'H', desc: 'Badan kecil di atas dengan ekor bawah panjang setelah penurunan: harga sempat ditekan lalu dibeli kembali.' },
    shooting: { name: 'Shooting star', dir: -1, short: 'SS', desc: 'Badan kecil di bawah dengan ekor atas panjang setelah kenaikan: harga sempat naik lalu dijual kembali.' },
    doji: { name: 'Doji', dir: 0, short: 'D', desc: 'Harga buka dan tutup hampir sama setelah tren berjalan: pembeli dan penjual seimbang, tren bisa melemah.' },
    morningStar: { name: 'Morning star', dir: 1, short: 'MS', desc: 'Tiga candle: merah panjang, candle kecil, lalu hijau yang menutup di atas tengah candle pertama. Sinyal pembalikan naik.' },
    eveningStar: { name: 'Evening star', dir: -1, short: 'ES', desc: 'Tiga candle: hijau panjang, candle kecil, lalu merah yang menutup di bawah tengah candle pertama. Sinyal pembalikan turun.' },
    threeSoldiers: { name: 'Three white soldiers', dir: 1, short: '3W', desc: 'Tiga candle hijau berturut-turut dengan penutupan makin tinggi. Momentum naik kuat.' },
    threeCrows: { name: 'Three black crows', dir: -1, short: '3B', desc: 'Tiga candle merah berturut-turut dengan penutupan makin rendah. Momentum turun kuat.' },
  };

  function candlePatterns(cs, a = atr(cs)) {
    const out = [];
    for (let i = 2; i < cs.length; i++) {
      const c = cs[i], p = cs[i - 1], q = cs[i - 2], A = a[i];
      if (A == null || A <= 0) continue;
      const body = Math.abs(c.close - c.open), range = c.high - c.low;
      if (range <= 0) continue;
      const upW = c.high - Math.max(c.open, c.close), loW = Math.min(c.open, c.close) - c.low;
      const pBody = Math.abs(p.close - p.open), qBody = Math.abs(q.close - q.open);
      const tr = trendBefore(cs, i, A);
      const hit = k => out.push({ i, time: c.time, type: k, ...CANDLE[k], kind: 'candle' });
      // engulfing
      if (tr < 0 && p.close < p.open && c.close > c.open && c.open <= p.close && c.close >= p.open && body > pBody && body >= 0.5 * A) { hit('bullEngulf'); continue; }
      if (tr > 0 && p.close > p.open && c.close < c.open && c.open >= p.close && c.close <= p.open && body > pBody && body >= 0.5 * A) { hit('bearEngulf'); continue; }
      // morning / evening star
      const qMid = (q.open + q.close) / 2;
      if (trendBefore(cs, i - 2, a[i - 2] ?? A) < 0 && q.close < q.open && qBody >= A * 0.8 && pBody <= qBody * 0.4 && c.close > c.open && c.close > qMid && body >= A * 0.5) { hit('morningStar'); continue; }
      if (trendBefore(cs, i - 2, a[i - 2] ?? A) > 0 && q.close > q.open && qBody >= A * 0.8 && pBody <= qBody * 0.4 && c.close < c.open && c.close < qMid && body >= A * 0.5) { hit('eveningStar'); continue; }
      // three soldiers / crows: tiga candle searah, masing-masing berbadan berarti dan menutup dekat high/low
      if (q.close > q.open && p.close > p.open && c.close > c.open && p.close > q.close && c.close > p.close && Math.min(qBody, pBody, body) >= A * 0.5 &&
        p.open > q.open && c.open > p.open && upW <= body * 0.4 && !(i >= 3 && cs[i - 3].close > cs[i - 3].open && cs[i - 3].close < q.close)) { hit('threeSoldiers'); continue; }
      if (q.close < q.open && p.close < p.open && c.close < c.open && p.close < q.close && c.close < p.close && Math.min(qBody, pBody, body) >= A * 0.5 &&
        p.open < q.open && c.open < p.open && loW <= body * 0.4 && !(i >= 3 && cs[i - 3].close < cs[i - 3].open && cs[i - 3].close > q.close)) { hit('threeCrows'); continue; }
      // hammer / shooting star: ekor >= 2x badan, ekor lawan kecil, ukuran candle berarti
      if (range >= A * 0.8 && body <= range * 0.35) {
        if (tr < 0 && loW >= 2 * Math.max(body, range * 0.05) && upW <= range * 0.15) { hit('hammer'); continue; }
        if (tr > 0 && upW >= 2 * Math.max(body, range * 0.05) && loW <= range * 0.15) { hit('shooting'); continue; }
      }
      // doji setelah tren
      if (tr !== 0 && body <= range * 0.08 && range >= A * 0.6) hit('doji');
    }
    return out;
  }

  /* ---------- pola grafik ---------- */
  const CHART = {
    doubleBottom: { name: 'Double bottom', dir: 1, short: 'W', desc: 'Dua lembah di level hampir sama dengan puncak di antaranya. Terkonfirmasi bila harga menutup di atas garis leher (puncak tengah).' },
    doubleTop: { name: 'Double top', dir: -1, short: 'M', desc: 'Dua puncak di level hampir sama dengan lembah di antaranya. Terkonfirmasi bila harga menutup di bawah garis leher (lembah tengah).' },
    breakout: { name: 'Breakout', dir: 1, short: '↑', desc: 'Harga menutup di atas level tertinggi 20 candle sebelumnya dengan volume di atas rata-rata.' },
    breakdown: { name: 'Breakdown', dir: -1, short: '↓', desc: 'Harga menutup di bawah level terendah 20 candle sebelumnya dengan volume di atas rata-rata.' },
    bullDiv: { name: 'Divergence RSI bullish', dir: 1, short: 'DV', desc: 'Harga membuat lembah lebih rendah tetapi RSI membuat lembah lebih tinggi: tekanan jual melemah.' },
    bearDiv: { name: 'Divergence RSI bearish', dir: -1, short: 'DV', desc: 'Harga membuat puncak lebih tinggi tetapi RSI membuat puncak lebih rendah: tenaga naik melemah.' },
  };

  function doublePatterns(cs, piv, a) {
    const out = [];
    const make = (type, top) => {
      const P = top ? piv.hi : piv.lo, Q = top ? piv.lo : piv.hi;
      const val = i => top ? cs[i].high : cs[i].low;
      let lastEnd = -1;
      for (let x = 0; x < P.length - 1; x++) {
        const i1 = P[x], i2 = P[x + 1];
        if (i1 <= lastEnd) continue;
        const gap = i2 - i1, A = a[i2];
        if (gap < 8 || gap > 120 || A == null) continue;
        const v1 = val(i1), v2 = val(i2), tol = Math.max(A * 0.75, Math.abs(v1) * 0.015);
        if (Math.abs(v1 - v2) > tol) continue;
        // garis leher = titik balik lawan paling ekstrem di antara dua titik
        const mids = Q.filter(j => j > i1 && j < i2);
        if (!mids.length) continue;
        const neckI = mids.reduce((b, j) => (top ? cs[j].low < cs[b].low : cs[j].high > cs[b].high) ? j : b, mids[0]);
        const neck = top ? cs[neckI].low : cs[neckI].high;
        const depth = top ? Math.min(v1, v2) - neck : neck - Math.max(v1, v2);
        if (depth < A * 2) continue;
        // titik kedua harus ekstrem di antara keduanya (tidak ada yang lebih ekstrem di tengah)
        let ok = true;
        for (let j = i1 + 1; j < i2 && ok; j++) if (top ? cs[j].high > Math.max(v1, v2) : cs[j].low < Math.min(v1, v2)) ok = false;
        if (!ok) continue;
        // konfirmasi: penutupan menembus garis leher dalam 40 candle setelah titik kedua, sebelum melewati level titik
        let conf = -1;
        for (let j = i2 + 1; j < Math.min(cs.length, i2 + 41); j++) {
          if (top ? cs[j].high > Math.max(v1, v2) + tol : cs[j].low < Math.min(v1, v2) - tol) break;
          if (top ? cs[j].close < neck : cs[j].close > neck) { conf = j; break; }
        }
        const at = conf >= 0 ? conf : i2;
        out.push({ i: at, time: cs[at].time, type, ...CHART[type], kind: 'chart', confirmed: conf >= 0, neck, points: [i1, neckI, i2],
          target: conf >= 0 ? (top ? neck - depth : neck + depth) : null });
        lastEnd = i2;
      }
    };
    make('doubleBottom', false);
    make('doubleTop', true);
    return out;
  }

  function breakouts(cs, n = 20) {
    const out = [];
    let last = -99;
    const vAvg = Ind.sma(cs.map(c => c.volume || 0), n);
    for (let i = n; i < cs.length; i++) {
      let hh = -Infinity, ll = Infinity;
      for (let j = i - n; j < i; j++) { if (cs[j].high > hh) hh = cs[j].high; if (cs[j].low < ll) ll = cs[j].low; }
      const va = vAvg[i - 1], v = cs[i].volume || 0;
      const volOk = !va || v >= va * 1.3; // data tanpa volume (mis. indeks tertentu) tetap dihitung
      if (i - last < 5) continue;
      if (cs[i].close > hh && volOk) { out.push({ i, time: cs[i].time, type: 'breakout', ...CHART.breakout, kind: 'chart', level: hh, volX: va ? v / va : null }); last = i; }
      else if (cs[i].close < ll && volOk) { out.push({ i, time: cs[i].time, type: 'breakdown', ...CHART.breakdown, kind: 'chart', level: ll, volX: va ? v / va : null }); last = i; }
    }
    return out;
  }

  function divergences(cs, rsi, piv) {
    const out = [];
    const scan = (P, bull) => {
      for (let x = 1; x < P.length; x++) {
        const i2 = P[x], i1 = P[x - 1];
        if (i2 - i1 < 5 || i2 - i1 > 60) continue;
        const r1 = rsi[i1], r2 = rsi[i2];
        if (r1 == null || r2 == null) continue;
        if (bull && cs[i2].low < cs[i1].low && r2 > r1 + 2 && Math.min(r1, r2) < 40) out.push({ i: i2, time: cs[i2].time, type: 'bullDiv', ...CHART.bullDiv, kind: 'chart', points: [i1, i2], rsi: [r1, r2] });
        if (!bull && cs[i2].high > cs[i1].high && r2 < r1 - 2 && Math.max(r1, r2) > 60) out.push({ i: i2, time: cs[i2].time, type: 'bearDiv', ...CHART.bearDiv, kind: 'chart', points: [i1, i2], rsi: [r1, r2] });
      }
    };
    scan(piv.lo, true);
    scan(piv.hi, false);
    return out;
  }

  // Semua pola, diurutkan menurut waktu. Titik balik baru diketahui k candle kemudian, jadi pola grafik terlambat beberapa candle.
  function detect(cs, opt = {}) {
    if (!cs || cs.length < 30) return [];
    const a = atr(cs), piv = pivots(cs, opt.k || 5), pivD = pivots(cs, 3);
    const rsi = Ind.rsi(cs.map(c => c.close), 14);
    const all = [...candlePatterns(cs, a), ...doublePatterns(cs, piv, a), ...breakouts(cs), ...divergences(cs, rsi, pivD)];
    return all.sort((x, y) => x.i - y.i);
  }

  /* ---------- sinyal multi-timeframe ---------- */
  function stoch(cs, n = 14, d = 3) {
    const k = cs.map((_, i) => {
      if (i < n - 1) return null;
      let hh = -Infinity, ll = Infinity;
      for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, cs[j].high); ll = Math.min(ll, cs[j].low); }
      return hh === ll ? 50 : (cs[i].close - ll) / (hh - ll) * 100;
    });
    const s = k.findIndex(x => x != null);
    const dd = new Array(cs.length).fill(null);
    if (s >= 0) Ind.sma(k.slice(s), d).forEach((x, i) => { dd[s + i] = x; });
    return { k, d: dd };
  }
  function cci(cs, n = 20) {
    const tp = cs.map(c => (c.high + c.low + c.close) / 3), m = Ind.sma(tp, n);
    return tp.map((v, i) => {
      if (m[i] == null) return null;
      let md = 0;
      for (let j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - m[i]);
      md /= n;
      return md === 0 ? 0 : (v - m[i]) / (0.015 * md);
    });
  }
  function williams(cs, n = 14) {
    const i = cs.length - 1;
    if (i < n - 1) return null;
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, cs[j].high); ll = Math.min(ll, cs[j].low); }
    return hh === ll ? -50 : (hh - cs[i].close) / (hh - ll) * -100;
  }

  // Setiap indikator memberi sinyal 1 (beli), 0 (netral), -1 (jual), atau null (data kurang).
  function signals(cs) {
    const cl = cs.map(c => c.close), n = cl.length, last = cl[n - 1];
    const ma = [];
    const maSig = v => v == null ? null : last > v * 1.001 ? 1 : last < v * 0.999 ? -1 : 0;
    for (const p of [10, 20, 50, 100, 200]) {
      const s = Ind.sma(cl, p)[n - 1];
      ma.push({ k: 'sma' + p, name: 'SMA ' + p, value: s, sig: maSig(s) });
    }
    for (const p of [10, 20, 50]) {
      const e = Ind.ema(cl, p)[n - 1];
      ma.push({ k: 'ema' + p, name: 'EMA ' + p, value: e, sig: maSig(e) });
    }
    const osc = [];
    const r = Ind.rsi(cl, 14), rv = r[n - 1], rp = r[n - 2];
    osc.push({ k: 'rsi', name: 'RSI 14', value: rv, sig: rv == null ? null : rv < 30 ? 1 : rv > 70 ? -1 : rp != null && rv < 50 && rv > rp && rv < 40 ? 1 : rp != null && rv > 60 && rv < rp ? -1 : 0 });
    const st = stoch(cs), sk = st.k[n - 1], sd = st.d[n - 1];
    osc.push({ k: 'stoch', name: 'Stochastic 14,3', value: sk, sig: sk == null || sd == null ? null : sk < 20 && sk > sd ? 1 : sk > 80 && sk < sd ? -1 : 0 });
    const m = Ind.macd(cl), ml = m.line[n - 1], ms = m.signal[n - 1];
    osc.push({ k: 'macd', name: 'MACD 12,26,9', value: ml, sig: ml == null || ms == null ? null : ml > ms ? 1 : ml < ms ? -1 : 0 });
    const cc = cci(cs)[n - 1];
    osc.push({ k: 'cci', name: 'CCI 20', value: cc, sig: cc == null ? null : cc < -100 ? 1 : cc > 100 ? -1 : 0 });
    const wr = williams(cs);
    osc.push({ k: 'wr', name: 'Williams %R 14', value: wr, sig: wr == null ? null : wr < -80 ? 1 : wr > -20 ? -1 : 0 });
    const mom = n > 10 ? last - cl[n - 11] : null;
    osc.push({ k: 'mom', name: 'Momentum 10', value: mom, sig: mom == null ? null : mom > 0 ? 1 : mom < 0 ? -1 : 0 });
    return { ma, osc, summary: rate([...ma, ...osc]), maSum: rate(ma), oscSum: rate(osc), last };
  }

  const LABELS = [[0.5, 'Beli kuat', 2], [0.1, 'Beli', 1], [-0.1, 'Netral', 0], [-0.5, 'Jual', -1], [-Infinity, 'Jual kuat', -2]];
  function rate(list) {
    const v = list.filter(x => x.sig != null);
    const buy = v.filter(x => x.sig > 0).length, sell = v.filter(x => x.sig < 0).length, neu = v.length - buy - sell;
    const score = v.length ? (buy - sell) / v.length : 0;
    const [, label, level] = v.length ? LABELS.find(l => score >= l[0]) : [0, 'Data kurang', null];
    return { buy, sell, neu, n: v.length, score, label, level };
  }

  // Gabungan beberapa timeframe: rata-rata skor dengan bobot sama
  function combine(results) {
    const ok = results.filter(r => r && r.summary && r.summary.n);
    if (!ok.length) return null;
    const score = ok.reduce((s, r) => s + r.summary.score, 0) / ok.length;
    const [, label, level] = LABELS.find(l => score >= l[0]);
    const agree = ok.every(r => Math.sign(r.summary.level) === Math.sign(ok[0].summary.level) && r.summary.level !== 0);
    return { score, label, level, agree, n: ok.length };
  }

  const api = { atr, pivots, candlePatterns, doublePatterns, breakouts, divergences, detect, signals, rate, combine, stoch, cci, CANDLE, CHART };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Pola = api;
})(typeof window !== 'undefined' ? window : globalThis, typeof Ind !== 'undefined' ? Ind : (typeof require !== 'undefined' ? require('./indicators.js') : null));
