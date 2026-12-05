/* GetStock – mesin backtest strategi (fungsi murni, bisa diuji di Node).
   Sinyal dihitung saat penutupan hari ke-i dan dieksekusi di harga pembukaan hari berikutnya (tanpa melihat masa depan). */
(function (root, Ind) {
  const STRATS = {
    ma: { name: 'Persilangan rata-rata (golden/death cross)', params: [['fast', 'MA cepat', 50], ['slow', 'MA lambat', 200]],
      desc: p => `Beli saat MA${p.fast} memotong ke atas MA${p.slow} (golden cross), jual saat memotong ke bawah (death cross).` },
    ema: { name: 'Persilangan EMA', params: [['fast', 'EMA cepat', 12], ['slow', 'EMA lambat', 26]],
      desc: p => `Beli saat EMA${p.fast} di atas EMA${p.slow}, jual saat di bawahnya.` },
    rsi: { name: 'RSI jenuh jual / jenuh beli', params: [['n', 'Periode RSI', 14], ['buy', 'Beli jika RSI di bawah', 30], ['sell', 'Jual jika RSI di atas', 70]],
      desc: p => `Beli saat RSI(${p.n}) turun di bawah ${p.buy}, jual saat naik di atas ${p.sell}.` },
    macd: { name: 'MACD memotong sinyal', params: [['f', 'EMA cepat', 12], ['s', 'EMA lambat', 26], ['sig', 'Garis sinyal', 9]],
      desc: p => `Beli saat garis MACD(${p.f},${p.s}) di atas garis sinyal(${p.sig}), jual saat di bawahnya.` },
    bb: { name: 'Bollinger kembali ke tengah', params: [['n', 'Periode', 20], ['k', 'Lebar (× deviasi)', 2]],
      desc: p => `Beli saat harga menutup di bawah pita bawah Bollinger(${p.n}, ${p.k}), jual saat kembali ke garis tengah.` },
    breakout: { name: 'Breakout tertinggi N hari', params: [['n', 'Tembus tertinggi (hari)', 20], ['x', 'Keluar di terendah (hari)', 10]],
      desc: p => `Beli saat harga menutup di atas tertinggi ${p.n} hari sebelumnya, jual saat menutup di bawah terendah ${p.x} hari.` },
  };
  const defaults = k => Object.fromEntries(STRATS[k].params.map(([id, , v]) => [id, v]));

  // posisi yang diinginkan (1 = pegang saham, 0 = kas) di akhir tiap hari
  function signals(key, cs, p) {
    const c = cs.map(x => x.close), n = c.length, want = new Array(n).fill(null);
    if (key === 'ma' || key === 'ema') {
      const f = key === 'ma' ? Ind.sma(c, +p.fast) : Ind.ema(c, +p.fast), s = key === 'ma' ? Ind.sma(c, +p.slow) : Ind.ema(c, +p.slow);
      for (let i = 0; i < n; i++) if (f[i] != null && s[i] != null) want[i] = f[i] > s[i] ? 1 : 0;
    } else if (key === 'macd') {
      const m = Ind.macd(c, +p.f, +p.s, +p.sig);
      for (let i = 0; i < n; i++) if (m.line[i] != null && m.signal[i] != null) want[i] = m.line[i] > m.signal[i] ? 1 : 0;
    } else if (key === 'rsi') {
      const r = Ind.rsi(c, +p.n); let pos = 0;
      for (let i = 0; i < n; i++) { if (r[i] == null) continue; if (!pos && r[i] < +p.buy) pos = 1; else if (pos && r[i] > +p.sell) pos = 0; want[i] = pos; }
    } else if (key === 'bb') {
      const b = Ind.bollinger(c, +p.n, +p.k); let pos = 0;
      for (let i = 0; i < n; i++) { if (b.lo[i] == null) continue; if (!pos && c[i] < b.lo[i]) pos = 1; else if (pos && c[i] >= b.mid[i]) pos = 0; want[i] = pos; }
    } else if (key === 'breakout') {
      const N = +p.n, X = +p.x; let pos = 0;
      for (let i = Math.max(N, X); i < n; i++) {
        let hi = -Infinity, lo = Infinity;
        for (let j = i - N; j < i; j++) hi = Math.max(hi, cs[j].high);
        for (let j = i - X; j < i; j++) lo = Math.min(lo, cs[j].low);
        if (!pos && c[i] > hi) pos = 1; else if (pos && c[i] < lo) pos = 0;
        want[i] = pos;
      }
    } else throw new Error('Strategi tidak dikenal');
    return want;
  }

  // o: { feeBuy, feeSell (desimal), stop, take (persen, 0 = tidak dipakai), capital }
  function run(cs, want, o = {}) {
    const fb = o.feeBuy || 0, fs = o.feeSell || 0, stop = +o.stop || 0, take = +o.take || 0, cap = o.capital || 1;
    const n = cs.length, eq = new Array(n), trades = [];
    let cash = cap, sh = 0, entry = null, inBars = 0, blocked = false;
    const sell = (i, px, why) => {
      cash = sh * px * (1 - fs);
      trades.push({ ...entry, exitTime: cs[i].time, exitPx: px, ret: (cash / entry.cost - 1) * 100, bars: i - entry.i, why });
      sh = 0; entry = null;
    };
    for (let i = 0; i < n; i++) {
      const k = cs[i];
      // eksekusi keputusan kemarin di harga pembukaan hari ini
      if (i > 0 && want[i - 1] != null) {
        if (want[i - 1] === 0) blocked = false;
        if (want[i - 1] === 1 && !sh && !blocked) { const cost = cash; sh = cash * (1 - fb) / k.open; cash = 0; entry = { i, entryTime: k.time, entryPx: k.open, cost }; }
        else if (want[i - 1] === 0 && sh) sell(i, k.open, 'sinyal');
      }
      // stop loss / take profit di dalam hari (pakai level persis; jika keduanya tersentuh, anggap stop dulu)
      if (sh && stop && k.low <= entry.entryPx * (1 - stop / 100)) { sell(i, Math.min(k.open, entry.entryPx * (1 - stop / 100)), 'stop loss'); blocked = true; }
      else if (sh && take && k.high >= entry.entryPx * (1 + take / 100)) { sell(i, Math.max(k.open, entry.entryPx * (1 + take / 100)), 'take profit'); blocked = true; }
      if (sh) inBars++;
      eq[i] = cash + sh * k.close;
    }
    const open = entry ? { ...entry, exitTime: null, exitPx: cs[n - 1].close, ret: ((sh * cs[n - 1].close * (1 - fs)) / entry.cost - 1) * 100, bars: n - 1 - entry.i, why: 'masih dipegang' } : null;
    return { equity: eq, trades, open, stats: stats(cs, eq, trades.concat(open ? [open] : []), inBars, cap) };
  }
  function maxDD(eq) { let peak = -Infinity, dd = 0; for (const v of eq) { peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); } return dd * 100; }
  function stats(cs, eq, trades, inBars, cap) {
    const n = eq.length, years = Math.max((cs[n - 1].time - cs[0].time) / (365.25 * 86400), 1 / 365);
    const tot = (eq[n - 1] / cap - 1) * 100, rets = [];
    for (let i = 1; i < n; i++) rets.push(eq[i] / eq[i - 1] - 1);
    const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1), sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length || 1));
    const wins = trades.filter(t => t.ret > 0);
    return {
      totalRet: tot, cagr: (Math.pow(eq[n - 1] / cap, 1 / years) - 1) * 100, maxDD: maxDD(eq),
      sharpe: sd ? (mean / sd) * Math.sqrt(252) : null, trades: trades.length, winRate: trades.length ? (wins.length / trades.length) * 100 : null,
      avgTrade: trades.length ? trades.reduce((a, t) => a + t.ret, 0) / trades.length : null,
      best: trades.length ? Math.max(...trades.map(t => t.ret)) : null, worst: trades.length ? Math.min(...trades.map(t => t.ret)) : null,
      exposure: (inBars / n) * 100, years,
    };
  }
  function buyHold(cs, o = {}) { const want = cs.map(() => 1); return run(cs, want, { ...o, stop: 0, take: 0 }); }
  const api = { STRATS, defaults, signals, run, buyHold, maxDD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Strat = api;
})(typeof window !== 'undefined' ? window : globalThis, typeof Ind !== 'undefined' ? Ind : (typeof require !== 'undefined' ? require('./indicators.js') : null));
