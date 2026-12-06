// Uji impor riwayat transaksi dari CSV (src/getstock/impor.js). Jalankan: node tests/impor.test.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const I = require('../src/getstock/impor.js');
const L = require('../src/getstock/transaksi.js');
const eq = assert.deepStrictEqual;

// angka
eq([I.num('1.234.567,89'), I.num('1,234,567.89'), I.num('Rp 9.050'), I.num('9,050'), I.num('12,5'), I.num('(1.500)'), I.num('-'), I.num('9050.5')],
  [1234567.89, 1234567.89, 9050, 9050, 12.5, -1500, null, 9050.5]);
// tanggal
eq([I.date('2026-01-05'), I.date('05/01/2026'), I.date('5-Jan-2026'), I.date('5 Januari 2026'), I.date('Agu 3, 2026'), I.date('20260105'), I.date('46027'), I.date('31/02/2026'), I.date('01/05/2026', 'mdy')],
  ['2026-01-05', '2026-01-05', '2026-01-05', '2026-01-05', '2026-08-03', '2026-01-05', '2026-01-05', null, '2026-01-05']);
assert.strictEqual(I.dateOrder(['01/13/2026', '02/14/2026']), 'mdy');
assert.strictEqual(I.dateOrder(['13/01/2026', '01/02/2026']), 'dmy');
// jenis & kode
eq(['B', 'Buy', 'JUAL', 'Sell', 'Cash Dividend', 'Pembelian', 'x'].map(I.kind), ['beli', 'beli', 'jual', 'jual', 'dividen', 'beli', null]);
eq([I.sym('bbca'), I.sym('BBCA.JK'), I.sym('IDX:TLKM'), I.sym('ASII - Astra International'), I.sym('AAPL', s => s), I.sym('')], ['BBCA.JK', 'BBCA.JK', 'TLKM.JK', 'ASII.JK', 'AAPL', null]);

// CSV: kutip, pemisah di dalam kutip, titik koma
eq(I.parse('a,"b,c","d ""e"""\n1,2,3\n'), [['a', 'b,c', 'd "e"'], ['1', '2', '3']]);
assert.strictEqual(I.sniff('Tanggal;Kode;Harga\n2026-01-05;BBCA;9.050,5\n'), ';');
assert.strictEqual(I.sniff('a\tb\tc\n1\t2\t3'), '\t');

// template GetStock
let rows = I.parse(I.template());
let h = I.findHeader(rows);
assert.strictEqual(h, 0);
let map = I.guess(rows[h]);
eq({ date: map.date, kind: map.kind, sym: map.sym, lot: map.lot, px: map.px, fee: map.fee, amt: map.amt }, { date: 0, kind: 1, sym: 2, lot: 3, px: 4, fee: [5], amt: 6 });
let items = I.rowsToTx(rows.slice(h + 1), { map, today: '2026-12-06' });
eq(items.map(i => i.t), [
  { s: 'BBCA.JK', k: 'beli', d: '2026-01-05', lot: 10, px: 9050, fee: 13575 },
  { s: 'TLKM.JK', k: 'beli', d: '2026-02-10', lot: 20, px: 2800, fee: 8400 },
  { s: 'BBCA.JK', k: 'jual', d: '2026-03-02', lot: 4, px: 9500, fee: 9500 },
  { s: 'BBCA.JK', k: 'dividen', d: '2026-04-15', amt: 135000 },
]);

// ekspor gaya sekuritas: baris info akun di atas, titik koma, lembar, B/S, fee dari selisih nilai bersih, terbaru dulu
const broker = [
  'Laporan Transaksi;;;;;;',
  'Nama Nasabah;Budi;;;;;',
  '',
  'Trade Date;Stock;B/S;Volume (Lembar);Price;Value;Net Amount',
  '03/03/2026;ADRO;S;500;3.100;1.550.000;1.546.125',
  '13/01/2026;ADRO;B;1.000;2.800;2.800.000;2.804.200',
  'Total;;;;;;',
].join('\n');
rows = I.parse(broker);
h = I.findHeader(rows);
assert.strictEqual(h, 2, 'baris judul ditemukan setelah baris info');
map = I.guess(rows[h]);
eq([map.date, map.sym, map.kind, map.shares, map.px, map.gross, map.net, map.lot], [0, 1, 2, 3, 4, 5, 6, undefined]);
items = I.chrono(I.rowsToTx(rows.slice(h + 1), { map, unit: 'lembar', order: I.dateOrder(rows.slice(h + 1).map(r => r[0])) }));
const ok = items.filter(i => i.t);
eq(ok.map(i => i.t), [
  { s: 'ADRO.JK', k: 'beli', d: '2026-01-13', lot: 10, px: 2800, fee: 4200 },
  { s: 'ADRO.JK', k: 'jual', d: '2026-03-03', lot: 5, px: 3100, fee: 3875 },
]);
assert.ok(items.some(i => i.err), 'baris Total ditandai tidak terbaca');

// kesalahan per baris
const bad = I.rowsToTx([['2027-01-01', 'BBCA', 'beli', '1', '100'], ['2026-01-01', 'BBCA', 'transfer', '1', '100'], ['2026-01-01', 'BBCA', 'beli', '', '100']],
  { map: { date: 0, sym: 1, kind: 2, lot: 3, px: 4 }, today: '2026-12-06' });
eq(bad.map(i => i.err), ['Tanggal di masa depan', 'Jenis "transfer" tidak dikenali', 'Jumlah lot kosong']);
// jenis bawaan bila tidak ada kolom jenis
eq(I.rowsToTx([['2026-01-01', 'BBCA', '1', '100']], { map: { date: 0, sym: 1, lot: 2, px: 3 }, defKind: 'beli' })[0].t.k, 'beli');

// duplikat: sudah ada di riwayat dihitung per jumlah, sisanya baru; ulangan dalam file ditandai 'file'
const t1 = { s: 'BBCA.JK', k: 'beli', d: '2026-01-05', lot: 10, px: 9050, fee: 0 };
const marked = I.markDup([{ t: t1 }, { t: t1 }, { t: { ...t1, px: 9100 } }, { t: { ...t1, px: 9100 } }, { err: 'x' }], [{ ...t1, id: 1, fee: 13575 }]);
eq(marked.map(i => i.dup), ['ada', null, null, 'file', null]);

// gabung dengan kepemilikan lama
const pf = [{ s: 'BBCA.JK', lot: 6, avg: 9000, d: '2025-06-01' }, { s: 'TLKM.JK', lot: 3, avg: 3000, d: '2025-01-01' }];
const add = [{ s: 'BBCA.JK', k: 'jual', d: '2026-03-02', lot: 2, px: 9500, fee: 0 }, { s: 'TLKM.JK', k: 'beli', d: '2026-01-01', lot: 5, px: 2800, fee: 0 }];
const m = I.merge(pf, [], add, L, 1000);
eq(m.opened, ['BBCA.JK'], 'hanya jual -> kepemilikan lama jadi saldo awal');
eq(m.replaced, ['TLKM.JK'], 'riwayat lengkap -> kepemilikan lama diganti');
assert.strictEqual(L.check([], m.tx).ok, true);
eq(L.toPf(pf, m.tx), [{ s: 'BBCA.JK', lot: 4, avg: 9000, d: '2025-06-01' }, { s: 'TLKM.JK', lot: 5, avg: 2800, d: '2026-01-01' }]);
assert.ok(new Set(m.tx.map(t => t.id)).size === m.tx.length, 'id unik');

// satuan jumlah
eq([I.unitGuess('Lot', []), I.unitGuess('Volume (Lembar)', []), I.unitGuess('Qty', ['500', '1.000']), I.unitGuess('Qty', ['5', '10'])], ['lot', 'lembar', 'lembar', 'lot']);

console.log('impor: semua uji lolos');
