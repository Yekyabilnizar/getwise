// Uji screener gabungan (worker/gabungan.js): agregasi bulanan, bagian teknikal & fundamental, rating RS, dan rencana cron.
// Jalankan: node tests/gabungan.test.mjs
import assert from 'node:assert';
const G = await import('../worker/gabungan.js');

const D = 86400, T0 = Date.UTC(2023, 0, 2) / 1000;
// harga naik pelan dengan sedikit gelombang
const candles = (n, step = 7 * D, f = i => 100 + i * 0.5 + Math.sin(i / 3) * 2) => Array.from({ length: n }, (_, i) => {
  const c = f(i), o = f(i - 1);
  return { time: T0 + i * step, open: o, high: Math.max(o, c) + 0.5, low: Math.min(o, c) - 0.5, close: c, volume: 1000 + i };
});

// toMonthly: candle mingguan dikelompokkan per bulan kalender
const wk = candles(60);
const mo = G.toMonthly(wk);
assert.ok(mo.length >= 13 && mo.length <= 15, 'jumlah bulan ' + mo.length);
assert.strictEqual(mo[0].open, wk[0].open);
assert.strictEqual(mo.at(-1).close, wk.at(-1).close);
assert.strictEqual(mo.reduce((s, c) => s + c.volume, 0), wk.reduce((s, c) => s + c.volume, 0));
assert.ok(mo.every(m => m.high >= m.close && m.low <= m.close));

// techPart: saham yang naik terus vs indeks datar
const daily = { symbol: 'AAAA.JK', currency: 'IDR', price: null, candles: candles(500, D) };
const weekly = { candles: candles(300, 7 * D) };
const idx = { candles: candles(500, D, () => 100) };
const t = G.techPart(daily, weekly, idx);
assert.strictEqual(t.cur, 'IDR');
assert.strictEqual(t.price, daily.candles.at(-1).close);
assert.ok(t.sig.d && t.sig.w && t.sig.m, 'tiga timeframe terisi');
assert.ok(t.sig.dPrev && t.sig.dPrev.label, 'sinyal harian kemarin ada (dipakai Beranda)');
assert.ok(t.sig.all.level >= 1, 'tren naik → sinyal gabungan beli, dapat ' + t.sig.all.label);
assert.strictEqual(t.trend, 1);
assert.ok(t.rs && t.rs.raw > 0 && t.rs.ex12 > 0, 'lebih kuat dari indeks');
assert.ok(t.pats.every(p => p.age < 10));
assert.ok(t.value > 0);
assert.throws(() => G.techPart({ candles: candles(30, D) }, null, null), /kurang/);
// tanpa indeks: rs kosong tapi tidak error
assert.strictEqual(G.techPart(daily, weekly, null).rs, null);

// fundPart: laporan sederhana (laba & ekuitas tumbuh), harga bulanan 5 tahun
const years = [2020, 2021, 2022, 2023, 2024].map((y, i) => ({
  date: `${y}-12-31`, revenue: 1000 + i * 100, grossProfit: 400 + i * 50, operatingIncome: 200 + i * 20, netIncome: 100 + i * 10,
  equity: 1000 + i * 100, assets: 2000 + i * 100, debt: 300, ltDebt: 200 - i * 10, currentAssets: 500 + i * 20, currentLiabilities: 300,
  cfo: 150 + i * 10, capex: -50, fcf: 100 + i * 10, shares: 100, cash: 100,
}));
const prices = Array.from({ length: 60 }, (_, i) => [Date.UTC(2020, 6 + i, 28) / 1000, 15 + (i % 6)]);
const fin = { symbol: 'AAAA.JK', currency: 'IDR', priceCurrency: 'IDR', fx: 1, price: 18, sector: 'Industrials', industry: '', years, prices, splits: [], ttm: { pe: 12, pbv: 1.3, marketCap: 1800 } };
const f = G.fundPart(fin, 'id');
assert.ok(f.fair > 0 && f.nFair >= 3, 'nilai wajar dari beberapa metode');
assert.ok(f.vals.graham > 0);
assert.ok(f.f >= 7 && f.fN >= 8, 'F-score tinggi untuk laporan yang membaik, dapat ' + f.f + '/' + f.fN);
assert.strictEqual(f.pe, 12);
assert.ok(Math.abs(f.roe - 140 / 1350) < 1e-3);
assert.strictEqual(f.fin, false);
assert.throws(() => G.fundPart({ years: [], prices: [] }, 'id'), /belum tersedia/);

// merge: margin of safety dengan harga terbaru dan rating RS 1–99 berdasarkan peringkat
const row = (s, raw, price, fair) => ({ symbol: s, market: 'id', tech: JSON.stringify({ price, rs: { raw } }), fund: fair ? JSON.stringify({ fair }) : null, tech_at: 1, fund_at: 1 });
const m = G.merge([row('A.JK', 0.1, 80, 100), row('B.JK', 0.5, 120, 100), row('C.JK', -0.2, 50, null)], { 'A.JK': { code: 'A', name: 'Alfa', sector: 'X', pop: true } });
const by = Object.fromEntries(m.map(r => [r.s, r]));
assert.strictEqual(by['A.JK'].mos, 0.2);
assert.strictEqual(by['B.JK'].mos, -0.2);
assert.strictEqual(by['C.JK'].mos, null);
assert.deepStrictEqual([by['C.JK'].rs.rating, by['A.JK'].rs.rating, by['B.JK'].rs.rating], [1, 50, 99]);
assert.strictEqual(by['A.JK'].name, 'Alfa');
assert.strictEqual(by['B.JK'].code, 'B');

// plan: yang belum ada didahulukan, anggaran subrequest dipatuhi, data segar dilewati
const now = 1e13, uni = ['A', 'B', 'C', 'D'].map(c => ({ symbol: c, market: 'id' }));
const state = { A: { tech_at: now - 1000, fund_at: now - 1000 }, B: { tech_at: now - 7 * 3600e3, fund_at: now - 1000 } };
const jobs = G.plan(uni, state, now, 40);
assert.ok(!jobs.some(j => j.symbol === 'A'), 'A masih segar');
assert.strictEqual(jobs[0].at, 0, 'yang belum pernah dihitung lebih dulu');
const cost = jobs.reduce((s, j) => s + (j.part === 'tech' ? 6 : 12), 0) + 3;
assert.ok(cost <= 40, 'dalam anggaran: ' + cost);
assert.deepStrictEqual(G.plan(uni, state, now, 5), []);
// batas jumlah bagian per putaran (CPU paket gratis)
assert.strictEqual(G.plan(uni, state, now, 40, 2).length, Math.min(2, jobs.length));
assert.deepStrictEqual(G.plan(uni, state, now, 40, 2), jobs.slice(0, 2));

console.log('gabungan: semua uji lulus');
