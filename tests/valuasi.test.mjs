// Uji menu Valuasi & keuangan: rumus (src/getstock/valuasi-calc.js) dan parser laporan Yahoo (worker/valuasi.js).
// Jalankan: node tests/valuasi.test.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const V = require('../src/getstock/valuasi-calc.js');
const { parseTimeseries } = await import('../worker/valuasi.js');
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

// Graham number
near(V.graham(100, 1000), Math.sqrt(22.5 * 100 * 1000));
assert.strictEqual(V.graham(-5, 1000), null);

// DCF: tanpa pertumbuhan dan terminal 0 → perpetuitas = base / r
const flat = V.dcf({ base: 100, g: 0, gT: 0, r: 0.1 });
near(flat.value, 1000, 1e-6);
assert.strictEqual(V.dcf({ base: 100, g: 0.05, gT: 0.1, r: 0.1 }), null, 'r harus > gT');
assert.strictEqual(V.dcf({ base: -1, g: 0.05, gT: 0.02, r: 0.1 }), null);
assert.ok(V.dcf({ base: 100, g: 0.1, gT: 0.03, r: 0.1 }).value > V.dcf({ base: 100, g: 0.05, gT: 0.03, r: 0.1 }).value);

// CAGR
near(V.cagr([100, 110, 121]), 0.1);
assert.strictEqual(V.cagr([-5, 10]), null);

// parser Yahoo fundamentals-timeseries
const ts = (type, vals, cc = 'IDR') => ({ meta: { type: [type] }, [type]: vals.map(([d, v]) => (v == null ? null : { asOfDate: d, currencyCode: cc, reportedValue: { raw: v } })) });
const D = ['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31'];
const j = { timeseries: { result: [
  ts('annualTotalRevenue', D.map((d, i) => [d, 1000 * 1.1 ** i])),
  ts('annualGrossProfit', D.map((d, i) => [d, 400 * 1.12 ** i])),
  ts('annualOperatingIncome', D.map((d, i) => [d, 200 * 1.1 ** i])),
  ts('annualNetIncomeCommonStockholders', D.map((d, i) => [d, 100 * 1.15 ** i])),
  ts('annualStockholdersEquity', D.map((d, i) => [d, 800 + 60 * i])),
  ts('annualTotalAssets', D.map((d, i) => [d, 2000 + 50 * i])),
  ts('annualTotalDebt', D.map((d, i) => [d, 400 - 20 * i])),
  ts('annualLongTermDebt', D.map((d, i) => [d, 300 - 20 * i])),
  ts('annualCurrentAssets', D.map((d, i) => [d, 600 + 40 * i])),
  ts('annualCurrentLiabilities', D.map((d, i) => [d, 400])),
  ts('annualOperatingCashFlow', D.map((d, i) => [d, 150 * 1.1 ** i])),
  ts('annualCapitalExpenditure', D.map((d, i) => [d, -50])),
  ts('annualOrdinarySharesNumber', D.map(d => [d, 10])),
  ts('annualDilutedEPS', [[D[0], null]]),
  { meta: { type: ['annualUnknownThing'] } },
] } };
const p = parseTimeseries(j);
assert.strictEqual(p.currency, 'IDR');
assert.strictEqual(p.years.length, 4);
assert.strictEqual(p.years[3].fcf, 150 * 1.1 ** 3 - 50, 'FCF = CFO + capex');

// rasio, EPS/BVPS, split
const d = { years: p.years, fx: 1, splits: [{ date: Date.parse('2023-06-01') / 1000, num: 5, den: 1 }], prices: [] };
const rows = V.annual(d);
near(rows[0].eps, 100 / 10, 1e-9); // jumlah saham 2021 sudah disesuaikan Yahoo → tidak dikali lagi
const raw = p.years.map((y, i) => (i === 0 ? { ...y, shares: 2 } : y)); // 2021 masih jumlah lama sebelum split 1:5
near(V.annual({ ...d, years: raw })[0].eps, 100 / 10, 1e-9);
near(rows[3].eps, 100 * 1.15 ** 3 / 10, 1e-9);
near(rows[3].npm, (100 * 1.15 ** 3) / (1000 * 1.1 ** 3));
near(rows[3].der, 340 / 980);
near(rows[3].roe, (100 * 1.15 ** 3) / ((920 + 980) / 2));
// konversi kurs untuk nilai per saham
near(V.annual({ ...d, fx: 16000 })[3].eps, rows[3].eps * 16000, 1e-6);

// Piotroski: data di atas membaik di semua kriteria
const f = V.piotroski(p.years);
assert.strictEqual(f.available, 9);
assert.strictEqual(f.score, 9, JSON.stringify(f.criteria.filter(c => !c.ok)));
assert.strictEqual(f.level, 'kuat');
// bank: tanpa laba kotor/aset lancar → kriteria itu tidak dihitung
const bank = p.years.map(y => ({ ...y, grossProfit: undefined, currentAssets: undefined, currentLiabilities: undefined }));
assert.strictEqual(V.piotroski(bank).available, 7);

// PER historis: harga tetap 200, EPS naik → PER turun; laporan baru dipakai 90 hari setelah tutup buku
const t = s => Date.parse(s) / 1000;
const prices = [];
for (let y = 2022; y <= 2025; y++) for (let m = 0; m < 12; m++) prices.push([Date.UTC(y, m, 28) / 1000, 200]);
const r2 = V.annual({ ...d, splits: [] });
const m = V.multiples(prices, r2);
assert.ok(m.series.length > 30);
assert.strictEqual(m.series.find(x => x.t >= t('2022-03-01')).pe, 200 / r2[0].eps, 'Maret 2022 masih memakai laporan 2021');
assert.ok(m.pe.max >= m.pe.median && m.pe.median >= m.pe.min);
assert.strictEqual(V.percentile(0, [1, 2, 3]), 0);

// ringkasan
const v = V.verdict([120, 130, null, 110], 100);
near(v.fair, 120); assert.strictEqual(v.label, 'Di bawah nilai wajar');
assert.strictEqual(V.verdict([100], 140).label, 'Di atas nilai wajar');

// asumsi awal DCF
const df = V.dcfDefaults(r2, 'id', false);
assert.strictEqual(df.basis, 'fcf'); assert.strictEqual(df.r, 12); assert.ok(df.g > 0 && df.g <= 15);
assert.strictEqual(V.dcfDefaults(r2, 'us', true).basis, 'eps');
console.log('valuasi OK');
