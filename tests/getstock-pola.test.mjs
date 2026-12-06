// Uji deteksi pola & sinyal multi-timeframe GetStock (src/getstock/pola.js). Jalankan: node tests/getstock-pola.test.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../src/getstock/pola.js');

const T0 = 1.7e9, D = 86400;
const bar = (i, o, h, l, c, v = 1000) => ({ time: T0 + i * D, open: o, high: h, low: l, close: c, volume: v });
// jalur harga dari daftar titik (interpolasi linear), candle kecil di sekitar garis
function path(points, noise = 0.4) {
  const cs = [];
  for (let s = 0; s < points.length - 1; s++) {
    const [a, b] = [points[s], points[s + 1]], n = 10;
    for (let k = 0; k < n; k++) {
      const p = a + (b - a) * k / n, q = a + (b - a) * (k + 1) / n;
      cs.push(bar(cs.length, p, Math.max(p, q) + noise, Math.min(p, q) - noise, q));
    }
  }
  return cs;
}
const types = ps => ps.map(p => p.type);

// ATR: rentang tetap 2 -> ATR 2
const flat = Array.from({ length: 40 }, (_, i) => bar(i, 100, 101, 99, 100));
assert.ok(Math.abs(P.atr(flat).at(-1) - 2) < 1e-9, 'ATR rentang tetap');
assert.deepStrictEqual(P.detect(flat.slice(0, 10)), [], 'data pendek tidak error');

// Double bottom: turun ke 80, naik ke 95, turun lagi ke 80, lalu naik menembus 95
const db = path([110, 80, 95, 80.5, 100, 102]);
const fdb = P.detect(db).filter(p => p.type === 'doubleBottom');
assert.strictEqual(fdb.length, 1, 'double bottom ditemukan');
assert.ok(fdb[0].confirmed, 'double bottom terkonfirmasi');
assert.ok(Math.abs(fdb[0].neck - 95.4) < 1, 'garis leher di puncak tengah');
assert.ok(fdb[0].target > fdb[0].neck, 'target di atas garis leher');
// belum menembus garis leher -> belum terkonfirmasi
const db2 = path([110, 80, 95, 80.5, 88, 90]);
const u = P.detect(db2).find(p => p.type === 'doubleBottom');
assert.ok(u && !u.confirmed, 'double bottom menunggu konfirmasi');

// Double top (cermin)
const dt = path([80, 110, 95, 109.5, 90, 88]);
const fdt = P.detect(dt).filter(p => p.type === 'doubleTop');
assert.strictEqual(fdt.length, 1, 'double top ditemukan'); assert.ok(fdt[0].confirmed);

// Breakout: sideways 30 hari lalu tembus ke atas dengan volume besar
const bo = Array.from({ length: 30 }, (_, i) => bar(i, 100, 102, 98, 100 + (i % 2 ? 1 : -1)));
bo.push(bar(30, 101, 106, 100.5, 105.5, 3000));
assert.ok(types(P.breakouts(bo)).includes('breakout'), 'breakout dengan volume');
bo[30].volume = 900;
assert.ok(!types(P.breakouts(bo)).includes('breakout'), 'tanpa volume bukan breakout');

// Pola candlestick
const down = Array.from({ length: 20 }, (_, i) => { const p = 120 - i * 2; return bar(i, p, p + 0.8, p - 2.8, p - 2); });
const L = down.at(-1).close; // ~ 82
const eng = [...down, bar(20, L - 0.5, L + 4, L - 1, L + 3.5)];
assert.ok(types(P.candlePatterns(eng)).includes('bullEngulf'), 'bullish engulfing');
const ham = [...down, bar(20, L - 0.2, L + 0.1, L - 6, L)];
assert.ok(types(P.candlePatterns(ham)).includes('hammer'), 'hammer');
const up = Array.from({ length: 20 }, (_, i) => { const p = 80 + i * 2; return bar(i, p, p + 2.8, p - 0.8, p + 2); });
const H = up.at(-1).close;
assert.ok(types(P.candlePatterns([...up, bar(20, H + 0.2, H + 6, H - 0.1, H)])).includes('shooting'), 'shooting star');
assert.ok(types(P.candlePatterns([...up, bar(20, H + 0.5, H + 4, H - 0.5, H - 3.5)])).includes('bearEngulf'), 'bearish engulfing');
assert.ok(types(P.candlePatterns([...up, bar(20, H, H + 1.5, H - 1.5, H + 0.05)])).includes('doji'), 'doji setelah tren');

// Divergence RSI: lembah harga kedua lebih rendah, RSI lebih tinggi -> bullish; puncak lebih tinggi, RSI lebih rendah -> bearish
const dv = path([130, 100, 112, 98, 110, 125, 115, 127]);
const rsi = dv.map(() => 50); rsi[10] = 22; rsi[30] = 33; rsi[50] = 75; rsi[69] = 66;
assert.deepStrictEqual(types(P.divergences(dv, rsi, { lo: [10, 30], hi: [50, 69] })), ['bullDiv', 'bearDiv'], 'divergence RSI');
rsi[30] = 18;
assert.deepStrictEqual(types(P.divergences(dv, rsi, { lo: [10, 30], hi: [] })), [], 'RSI ikut turun bukan divergence');

// Sinyal multi-timeframe
const rise = Array.from({ length: 260 }, (_, i) => { const p = 100 * 1.004 ** i; return bar(i, p * 0.998, p * 1.006, p * 0.994, p); });
const sr = P.signals(rise);
assert.strictEqual(sr.maSum.buy, 8, 'semua MA beli saat tren naik');
assert.ok(sr.summary.level > 0, 'ringkasan cenderung beli');
const fall = rise.map((c, i) => ({ ...rise[rise.length - 1 - i], time: c.time }));
const sf = P.signals(fall);
assert.strictEqual(sf.maSum.sell, 8, 'semua MA jual saat tren turun');
assert.ok(sf.summary.level < 0);
const short = P.signals(rise.slice(0, 40));
assert.strictEqual(short.ma.find(x => x.k === 'sma200').sig, null, 'SMA200 null bila data kurang');
assert.strictEqual(P.rate([]).label, 'Data kurang');
const c = P.combine([sr, sr, null]);
assert.ok(c.n === 2 && c.agree && c.level > 0, 'gabungan timeframe');
assert.ok(!P.combine([sr, sf]).agree, 'timeframe berlawanan tidak searah');
const st = P.stoch(rise); assert.ok(st.k.at(-1) > 80);
console.log('getstock pola OK');
