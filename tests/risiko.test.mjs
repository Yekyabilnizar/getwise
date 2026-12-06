// Uji mesin risiko & kekuatan relatif GetStock (src/getstock/risiko.js). Jalankan: node tests/risiko.test.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('../src/getstock/risiko.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);

// generator acak deterministik + normal Box-Muller
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const N = 1500, t0 = 1.7e9;
const mkSeries = rets => { let p = 100; return { t: rets.map((_, i) => t0 + i * 86400), c: rets.map(r => (p *= 1 + r)) }; };

// indeks + saham dengan beta 1,5 terhadap indeks
const ix = Array.from({ length: N }, () => 0.0004 + 0.01 * norm());
const a = ix.map(r => 1.5 * r + 0.008 * norm());
const al = K.align([mkSeries(a), mkSeries(ix)]);
assert.strictEqual(al.R[0].length, N - 1);
const st = K.stats(al.R[0], { bench: al.R[1], rf: 0.05 });
near(st.beta, 1.5, 0.08, 'beta');
assert.ok(st.corr > 0.8 && st.corr < 1, 'korelasi tinggi');
near(st.vol, Math.sqrt(1.5 ** 2 * 1e-4 + 6.4e-5) * Math.sqrt(252), 0.02, 'volatilitas tahunan');
assert.ok(st.var95 > 0 && st.maxDD < 0, 'VaR & drawdown');

// drawdown: naik 100→200, turun ke 50, naik lagi → −75%
const dd = K.maxDD([1, -0.75, 1]);
near(dd.dd, -0.75, 1e-12, 'max drawdown'); assert.deepStrictEqual([dd.from, dd.to], [1, 2]);

// tanggal yang tidak lengkap dilewati saat penyejajaran
const s1 = { t: [0, 1, 2, 3].map(d => d * 86400), c: [1, 2, 4, 8] }, s2 = { t: [0, 2, 3].map(d => d * 86400), c: [1, 1, 1] };
assert.deepStrictEqual(K.align([s1, s2]).R[0], [3, 1]);

// proyeksi ke simpleks berbatas
const p = K.project([0.9, 0.5, 0.1, -1], 0.4);
near(p.reduce((s, x) => s + x, 0), 1, 1e-9, 'jumlah porsi'); assert.ok(p.every(x => x >= 0 && x <= 0.4 + 1e-9));

// min-varians dua aset tak berkorelasi: w1 = σ2² / (σ1² + σ2²)
const S2 = [[0.04, 0], [0, 0.09]];
const wm = K.optimize([0.1, 0.1], S2, { kind: 'minvar', cap: 1 });
near(wm[0], 0.09 / 0.13, 1e-3, 'porsi min-varians');
// maks-Sharpe dibanding pencarian kisi pada 3 aset berkorelasi
const S3 = [[0.04, 0.01, 0.006], [0.01, 0.09, 0.012], [0.006, 0.012, 0.0225]], mu3 = [0.12, 0.18, 0.08], rf = 0.04;
const ws = K.optimize(mu3, S3, { kind: 'sharpe', rf, cap: 1 });
let best = -Infinity; for (let i = 0; i <= 100; i++) for (let j = 0; i + j <= 100; j++) { const w = [i / 100, j / 100, 1 - (i + j) / 100]; best = Math.max(best, K.portStats(w, mu3, S3, rf).sharpe); }
assert.ok(K.portStats(ws, mu3, S3, rf).sharpe >= best - 1e-3, 'maks-Sharpe setidaknya sebaik kisi');
const wc = K.optimize(mu3, S3, { kind: 'sharpe', rf, cap: 0.4 });
assert.ok(wc.every(x => x <= 0.4 + 1e-6), 'batas porsi 40% dipatuhi');
near(K.riskContrib([0.5, 0.5], S2).reduce((s, x) => s + x, 0), 1, 1e-12, 'kontribusi risiko berjumlah 100%');

// kekuatan relatif: saham yang naik lebih cepat dari indeks mendapat rating tertinggi
const days = 300, T = Array.from({ length: days }, (_, i) => t0 + i * 86400);
const line = g => ({ t: T, c: T.map((_, i) => 100 * (1 + g) ** i) });
const idx = line(0.0005);
const rs = K.relStrength([{ symbol: 'A', ...line(0.002) }, { symbol: 'B', ...line(0.0005) }, { symbol: 'C', ...line(-0.001) }], idx);
const by = Object.fromEntries(rs.rows.map(r => [r.symbol, r]));
assert.strictEqual(by.A.rating, 99); assert.strictEqual(by.C.rating, 1);
assert.ok(by.A.ex[63] > 0 && Math.abs(by.B.ex[63]) < 1e-9 && by.C.ex[63] < 0);
assert.ok(by.A.trend > 0 && by.C.trend < 0, 'arah garis RS');

// musiman: Januari selalu naik 10%, bulan lain datar; bulan berjalan diabaikan
const mc = []; let px = 100;
for (let y = 2020; y <= 2025; y++) for (let m = 0; m < 12; m++) { if (m === 0) px *= 1.1; mc.push({ time: Date.UTC(y, m, 1) / 1000, close: px }); }
mc.push({ time: Date.UTC(2026, 0, 1) / 1000, close: px * 2 });
const se = K.seasonality(mc, Date.UTC(2026, 0, 15) / 1000);
near(se.months[0].avg, 0.1, 1e-12, 'rata-rata Januari'); assert.strictEqual(se.months[0].n, 5); assert.strictEqual(se.months[0].win, 1);
near(se.months[5].avg, 0, 1e-12, 'Juni datar'); assert.strictEqual(se.months[5].n, 6);
console.log('getstock risiko OK');
