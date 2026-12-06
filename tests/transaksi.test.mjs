// Uji mesin riwayat transaksi portofolio (src/getstock/transaksi.js). Jalankan: node tests/transaksi.test.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../src/getstock/transaksi.js');
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`);

// beli 10 lot @1000, beli 10 lot @1200 -> rata-rata 1100; jual 5 lot @1300 -> terealisasi 5*100*200 = 100.000
const tx = [
  { id: 1, s: 'BBCA.JK', k: 'beli', d: '2026-01-05', lot: 10, px: 1000, fee: 1500 },
  { id: 2, s: 'BBCA.JK', k: 'beli', d: '2026-02-02', lot: 10, px: 1200, fee: 1800 },
  { id: 3, s: 'BBCA.JK', k: 'jual', d: '2026-03-02', lot: 5, px: 1300, fee: 2500 },
  { id: 4, s: 'BBCA.JK', k: 'dividen', d: '2026-04-01', amt: 45000 },
];
let r = L.replay(L.clean(tx));
const p = r.pos[0];
near(p.lot, 15, 'lot sisa'); near(p.avg, 1100, 'harga rata-rata'); near(p.cost, 15 * 100 * 1100, 'modal sisa');
near(p.realized, 100000, 'terealisasi'); near(p.div, 45000, 'dividen'); near(p.fee, 5800, 'fee');
near(r.real[3], 100000, 'terealisasi per transaksi');
near(r.tot.realized + r.tot.div - r.tot.fee, 139200, 'total hasil terealisasi');

// urutan input acak tetap diurutkan per tanggal
r = L.replay(L.clean([tx[2], tx[0], tx[3], tx[1]]));
near(r.pos[0].realized, 100000, 'urutan acak');

// jual habis lalu beli lagi: harga rata-rata mulai dari nol
r = L.replay(L.clean([...tx, { id: 5, s: 'BBCA.JK', k: 'jual', d: '2026-05-04', lot: 15, px: 1000 }, { id: 6, s: 'BBCA.JK', k: 'beli', d: '2026-06-01', lot: 2, px: 900 }]));
near(r.pos[0].lot, 2, 'lot setelah beli ulang'); near(r.pos[0].avg, 900, 'rata-rata baru'); assert.strictEqual(r.pos[0].first, '2026-06-01');
near(r.pos[0].realized, 100000 - 15 * 100 * 100, 'terealisasi setelah jual rugi');

// validasi: jual melebihi kepemilikan ditolak
let c = L.check([], [...tx, { id: 7, s: 'BBCA.JK', k: 'jual', d: '2026-02-01', lot: 11, px: 1000 }]);
assert.strictEqual(c.ok, false); assert.strictEqual(c.held, 10);
assert.strictEqual(L.check([], tx).ok, true);
assert.strictEqual(L.check([], [{ id: 1, s: 'X', k: 'dividen', d: '2026-01-01', amt: 10 }]).ok, false, 'dividen tanpa saham');
// data tidak valid diabaikan
assert.strictEqual(L.clean([{ s: 'A', k: 'beli', d: 'x', lot: 1, px: 1 }, { s: 'A', k: 'jual', d: '2026-01-01', lot: -1, px: 1 }, null]).length, 0);

// data lama tanpa transaksi tetap terbaca sebagai pembelian
const pf = [{ s: 'TLKM.JK', lot: 4, avg: 3000, d: '2026-01-10' }, { s: 'BBCA.JK', lot: 99, avg: 1, d: '2025-01-01' }];
const ev = L.events(pf, tx, '2026-12-06');
assert.ok(ev.some(e => e.s === 'TLKM.JK' && e.legacy && e.lot === 4 && e.px === 3000));
assert.ok(!ev.some(e => e.s === 'BBCA.JK' && e.legacy), 'kode dengan transaksi tidak memakai data lama');
assert.strictEqual(L.events([{ s: 'A', lot: 1, avg: 1 }], [], '2026-12-06')[0].d, '2026-12-06', 'tanpa tanggal = hari ini');

// kepemilikan turunan: data lama tetap, kode bertransaksi dihitung ulang, urutan dipertahankan
const out = L.toPf(pf, tx);
assert.deepStrictEqual(out.map(h => h.s), ['TLKM.JK', 'BBCA.JK']);
assert.deepStrictEqual(out[1], { s: 'BBCA.JK', lot: 15, avg: 1100, d: '2026-01-05' });
assert.deepStrictEqual(out[0], pf[0]);
assert.strictEqual(L.toPf([], [tx[0], { id: 9, s: 'BBCA.JK', k: 'jual', d: '2026-01-06', lot: 10, px: 1 }]).length, 0, 'terjual habis');

// garis waktu nilai harian
const dayTs = d => Date.parse(d + 'T00:00:00+07:00') / 1000;
const days = ['2026-01-02', '2026-01-05', '2026-01-06', '2026-02-02', '2026-02-03', '2026-03-02', '2026-03-03', '2026-04-01'];
const series = { 'BBCA.JK': { t: days.map(d => dayTs(d) + 9 * 3600), c: [990, 1000, 1010, 1200, 1210, 1300, 1310, 1400] } };
const tl = L.timeline(L.events([], tx, '2026-12-06'), series, dayTs);
assert.strictEqual(tl.vals.length, 7, 'mulai dari candle tanggal beli pertama');
near(tl.vals[0].value, 10 * 100 * 1000, 'nilai hari pertama');
near(tl.vals[2].value, 20 * 100 * 1200, 'setelah beli kedua');
near(tl.costs[2].value, 10 * 100 * 1000 + 10 * 100 * 1200, 'modal setelah beli kedua');
near(tl.vals[4].value, 15 * 100 * 1300, 'setelah jual sebagian');
near(tl.gains[4].value, 100000 - 1500 - 1800 - 2500, 'hasil terealisasi setelah jual');
near(tl.gains[6].value, 100000 + 45000 - 5800, 'setelah dividen');
// transaksi sesudah candle terakhir (mis. akhir pekan) berlaku di candle terakhir
const tl2 = L.timeline(L.events([], [{ id: 1, s: 'BBCA.JK', k: 'beli', d: '2026-04-04', lot: 1, px: 1 }], '2026-12-06'), series, dayTs);
assert.strictEqual(tl2.vals.length, 1); near(tl2.vals[0].value, 100 * 1400, 'akhir pekan');
assert.deepStrictEqual(L.timeline([], series, dayTs).vals, []);

console.log('transaksi: semua uji lulus');
