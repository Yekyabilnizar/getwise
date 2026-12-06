// Uji ringkasan Beranda (worker/beranda.js) dan aturan filter bersama Screener gabungan (src/getstock/gabungan-filter.js).
// Jalankan: node tests/beranda.test.mjs
import assert from 'node:assert';
const { summarize } = await import('../worker/beranda.js');
const GF = (await import('../src/getstock/gabungan-filter.js')).default;

const sig = (level, label) => ({ level, label, score: level / 2 });
const row = (code, o = {}) => ({
  s: code + '.JK', code, name: 'PT ' + code, sector: 'Keuangan', price: 1000, cur: 'IDR', d1: 0.01, value: 1e10, techAt: 1000, trend: 0,
  sig: { d: sig(0, 'Netral'), dPrev: sig(0, 'Netral'), all: { level: 0, label: 'Netral', score: 0, agree: false, n: 3 } }, pats: [], ...o,
});
const rows = [
  row('AAAA', { value: 5e10, trend: 1, sig: { d: sig(2, 'Beli kuat'), dPrev: sig(0, 'Netral'), all: { level: 2, label: 'Beli kuat', score: 0.8, agree: true, n: 3 } },
    pats: [{ type: 'hammer', name: 'Hammer', dir: 1, age: 0 }], mos: 0.4, fund: { f: 8, fN: 9, roe: 0.2, pe: 8 }, rs: { rating: 95 } }),
  row('BBBB', { value: 2e10, trend: -1, sig: { d: sig(-1, 'Jual'), dPrev: sig(1, 'Beli'), all: { level: -2, label: 'Jual kuat', score: -0.7, agree: true, n: 3 } },
    pats: [{ type: 'bearEngulf', name: 'Bearish engulfing', dir: -1, age: 1 }, { type: 'doji', name: 'Doji', dir: 0, age: 5 }], mos: -0.5, rs: { rating: 10 } }),
  row('CCCC', { mos: 0.2, fund: { f: 6, fN: 9 }, sig: { d: sig(1, 'Beli'), dPrev: sig(1, 'Beli'), all: { level: 1, label: 'Beli', score: 0.3, agree: false, n: 3 } }, rs: { rating: 50 } }),
  row('DDDD', { sig: null }), // belum dihitung teknikalnya
];
const s = summarize(rows, 'id');

assert.strictEqual(s.total, 4);
assert.strictEqual(s.withTech, 3);
assert.deepStrictEqual([s.mood.buy, s.mood.neutral, s.mood.sell, s.mood.n], [2, 0, 1, 3]);
assert.strictEqual(s.mood.uptrend, 1); assert.strictEqual(s.mood.downtrend, 1);
// sinyal berubah: AAAA membaik (Netral → Beli kuat), BBBB melemah (Beli → Jual), CCCC tetap
assert.deepStrictEqual(s.changed.up.map(c => c.code), ['AAAA']);
assert.deepStrictEqual(s.changed.down.map(c => c.code), ['BBBB']);
assert.strictEqual(s.changed.up[0].from, 'Netral'); assert.strictEqual(s.changed.up[0].to, 'Beli kuat');
// pola baru: hanya umur ≤ 1 hari, yang terbaru dulu
assert.deepStrictEqual(s.patterns.list.map(p => [p.code, p.pattern, p.age]), [['AAAA', 'Hammer', 0], ['BBBB', 'Bearish engulfing', 1]]);
assert.strictEqual(s.patterns.bull, 1); assert.strictEqual(s.patterns.bear, 1);
// sinyal terkuat searah 3 timeframe
assert.deepStrictEqual(s.strong.buy.map(r => r.code), ['AAAA']);
assert.deepStrictEqual(s.strong.sell.map(r => r.code), ['BBBB']);
// kombinasi screener: sama dengan aturan menu Screener gabungan
const pre = Object.fromEntries(s.presets.map(p => [p.id, p]));
assert.deepStrictEqual(pre['murah-naik'].rows.map(r => r.code), ['AAAA', 'CCCC'], 'MoS ≥15%, F ≥6, sinyal beli; urut MoS turun');
assert.deepStrictEqual(pre['kualitas-momentum'].rows.map(r => r.code), ['AAAA']);
assert.deepStrictEqual(pre['pemimpin'].rows.map(r => r.code), ['AAAA']);
assert.deepStrictEqual(pre['rebound'].rows.map(r => r.code), ['AAAA']);
assert.strictEqual(pre['murah-naik'].count, 2);

// filter bersama: satuan nilai transaksi mengikuti pasar
const F = { ...GF.DEF, liq: '20' };
assert.ok(GF.pass(rows[0], F, 'id'));            // Rp50 M ≥ Rp20 M
assert.ok(!GF.pass(rows[2], F, 'id'));           // Rp10 M < Rp20 M
assert.ok(GF.pass({ ...rows[2], value: 3e7 }, F, 'us')); // US$30 jt ≥ US$20 jt
assert.deepStrictEqual(GF.presetSort(GF.PRESETS.find(p => p.id === 'hindari')), ['mos', 1]);

// data kosong tidak error
const e = summarize([], 'us');
assert.strictEqual(e.withTech, 0); assert.deepStrictEqual(e.patterns.list, []); assert.strictEqual(e.presets.length, 4);
console.log('beranda: semua uji lolos');
