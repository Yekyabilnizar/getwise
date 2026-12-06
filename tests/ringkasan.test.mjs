// Uji ringkasan watchlist harian (worker/ringkasan-calc.js + worker/ringkasan.js dengan D1 tiruan).
// Jalankan: node tests/ringkasan.test.mjs
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import * as R from '../worker/ringkasan-calc.js';

const T0 = 1.7e9, DAY = 86400;
const bar = (i, o, h, l, c, v = 1000) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c, volume: v });
// tren naik pelan 300 hari, lalu candle terakhir melonjak 6% dengan volume 4×
function series(n = 300, jump = true) {
  const cs = [];
  for (let i = 0; i < n; i++) { const p = 100 + i * 0.2 + Math.sin(i / 5) * 2; cs.push(bar(i, p - 0.3, p + 1, p - 1, p)); }
  if (jump) { const L = cs.at(-1).close; cs.push(bar(n, L, L * 1.07, L * 0.99, L * 1.06, 4000)); }
  return cs;
}
const agg = (cs, k) => { const out = []; for (let i = 0; i < cs.length; i += k) { const g = cs.slice(i, i + k); out.push({ time: g[0].time, open: g[0].open, high: Math.max(...g.map(c => c.high)), low: Math.min(...g.map(c => c.low)), close: g.at(-1).close, volume: g.reduce((a, c) => a + c.volume, 0) }); } return out; };
const chartOf = (sym, cs) => ({ symbol: sym, currency: 'IDR', price: cs.at(-1).close, candles: cs });

/* ---------- waktu WIB & watchlist ---------- */
const t = R.wib(Date.UTC(2026, 11, 7, 1, 0)); // Senin 08:00 WIB
assert.deepStrictEqual([t.day, t.min, t.dow], ['2026-12-07', 480, 1]);
assert.strictEqual(R.wib(Date.UTC(2026, 11, 6, 22, 0)).day, '2026-12-07', '05:00 WIB sudah tanggal berikutnya');
assert.deepStrictEqual(R.watchSymbols(['bbca.jk', 'BBCA.JK', '^JKSE', 'x y'], ['AAPL']), ['BBCA.JK', '^JKSE', 'AAPL']);
assert.strictEqual(R.watchSymbols(Array.from({ length: 30 }, (_, i) => 'S' + i + '.JK'), null).length, R.MAX_SYMBOLS);
assert.ok(!R.hasFundamentals('^JKSE') && !R.hasFundamentals('USDIDR=X') && !R.hasFundamentals('BTC-USD') && R.hasFundamentals('BBCA.JK'));

/* ---------- analisis satu saham ---------- */
const cs = series();
const a = R.analyzeSymbol({ d: chartOf('BBCA.JK', cs), w: chartOf('BBCA.JK', agg(cs, 5)), m: chartOf('BBCA.JK', agg(cs, 21)), old: null, fair: null, day: '2026-12-07' });
assert.ok(Math.abs(a.chg1 - 0.06) < 1e-9, 'perubahan harian');
assert.ok(a.volX > 3.5, 'volume melonjak');
assert.strictEqual(a.hi52, true, 'tertinggi 52 minggu');
assert.ok(a.sig.d && a.sig.all && a.sig.all.level > 0, 'tren naik = sinyal beli');
assert.strictEqual(a.prev, null);
const hl = R.highlights(a);
assert.ok(hl.some(h => h.includes('naik 6,0% di sesi terakhir')) && hl.some(h => h.includes('volume')) && hl.includes('tertinggi 52 minggu'), hl.join(' | '));

// hari berikutnya: sinyal kemarin tersimpan sebagai prev, pola yang sama tidak dianggap baru
const old = { ...a, sig: { ...a.sig, all: { ...a.sig.all, level: 0 } } };
const b = R.analyzeSymbol({ d: chartOf('BBCA.JK', cs), old, day: '2026-12-08' });
assert.strictEqual(b.prev, 0, 'level kemarin');
assert.deepStrictEqual(b.fresh, [], 'tidak ada pola baru bila sama dengan kemarin');
assert.ok(R.highlights(b).some(h => h.includes('Netral → <b>')), 'sinyal berubah');
// dihitung ulang di hari yang sama: prev tetap dari hari sebelumnya
const b2 = R.analyzeSymbol({ d: chartOf('BBCA.JK', cs), old: b, day: '2026-12-08' });
assert.strictEqual(b2.prev, 0);
// pola baru muncul: hapus satu pola dari "kemarin"
if (a.pats.length) {
  const c = R.analyzeSymbol({ d: chartOf('BBCA.JK', cs), old: { ...a, pats: a.pats.slice(1) }, day: '2026-12-08' });
  assert.strictEqual(c.fresh.length, 1, 'satu pola baru');
}
assert.throws(() => R.analyzeSymbol({ d: chartOf('X', cs.slice(0, 1)), day: 'x' }), /belum cukup/);

/* ---------- nilai wajar ---------- */
const fin = {
  symbol: 'TEST.JK', currency: 'IDR', priceCurrency: 'IDR', fx: 1, sector: 'Consumer', industry: '',
  years: [2021, 2022, 2023, 2024, 2025].map((y, i) => ({ date: `${y}-12-31`, revenue: 1000 * (1 + i * 0.1), netIncome: 100 * (1 + i * 0.1), equity: 800 + i * 50, assets: 1500, shares: 10, fcf: 90 + i * 5, debt: 100 })),
  prices: Array.from({ length: 60 }, (_, i) => [Date.UTC(2021, i, 28) / 1000, 150 + i]), splits: [],
};
const vals = R.fairValues(fin, 'TEST.JK');
assert.ok(vals.graham > 0 && vals.dcf > 0, 'Graham & DCF terhitung');
const v = R.fairVerdict(vals, 10);
assert.strictEqual(v.tone, 'up', 'harga jauh di bawah nilai wajar');
assert.strictEqual(R.fairStale({ fair: { t: Date.now() } }), false);
assert.strictEqual(R.fairStale({ fair: { t: Date.now() - 8 * 864e5 } }), true);
const withFair = R.analyzeSymbol({ d: chartOf('TEST.JK', cs), fair: { vals, t: Date.now() }, day: 'd' });
assert.strictEqual(withFair.val.tone, R.fairVerdict(vals, withFair.price).tone);

/* ---------- pesan ---------- */
const msg = R.buildMessage([{ sym: 'BBCA.JK', a }, { sym: 'GOTO.JK', a: null }], { site: 'https://stock.example/', morning: true, now: Date.UTC(2026, 11, 7, 1) });
assert.ok(msg.includes('Senin, 7 Des'), 'tanggal WIB');
assert.ok(msg.includes('<b>BBCA</b>') && msg.includes('GOTO</a> <i>data belum tersedia</i>'));
assert.ok(msg.includes('bukan rekomendasi'), 'catatan bukan rekomendasi');
assert.ok(msg.includes('/ringkasan_mati'));
const many = Array.from({ length: 15 }, (_, i) => ({ sym: 'SAHAMPANJANG' + i + '.JK', a: { ...a, fresh: Array.from({ length: 6 }, () => ({ name: 'Three white soldiers', dir: 1 })) } }));
const long = R.buildMessage(many, {});
assert.ok(long.length <= 4096, 'pesan muat di batas Telegram: ' + long.length);
assert.ok(long.includes('dipotong') && long.includes('bukan rekomendasi'));
// tag HTML seimbang (Telegram menolak HTML rusak)
for (const m of [msg, long]) for (const tag of ['b', 'i', 'a']) assert.strictEqual((m.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length, (m.match(new RegExp(`</${tag}>`, 'g')) || []).length, 'tag ' + tag);

/* ---------- cron & perintah bot dengan D1 tiruan (node:sqlite) ---------- */
function fakeD1() {
  const s = new DatabaseSync(':memory:');
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => s.prepare(q).get(...args) ?? null,
    all: async () => ({ results: s.prepare(q).all(...args) }),
    run: async () => { const r = s.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: q => stmt(q), batch: async list => Promise.all(list.map(x => x.run())), raw: s };
}
const sent = [];
const yahooHits = [];
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url.startsWith('https://api.telegram.org/')) {
    const body = JSON.parse(init.body);
    if (/sendMessage$/.test(url)) sent.push(body);
    return new Response(JSON.stringify({ ok: true, result: { username: 'getstock_bot' } }));
  }
  if (url.includes('/v8/finance/chart/')) {
    const sym = decodeURIComponent(url.split('/v8/finance/chart/')[1].split('?')[0]);
    yahooHits.push(sym);
    const iv = new URL(url).searchParams.get('interval');
    const c = iv === '1wk' ? agg(cs, 5) : iv === '1mo' ? agg(cs, 21) : cs;
    const q = { open: c.map(x => x.open), high: c.map(x => x.high), low: c.map(x => x.low), close: c.map(x => x.close), volume: c.map(x => x.volume) };
    return new Response(JSON.stringify({ chart: { result: [{ meta: { symbol: sym, currency: 'IDR', regularMarketPrice: c.at(-1).close }, timestamp: c.map(x => x.time), indicators: { quote: [q] } }] } }));
  }
  return new Response('{}', { status: 404 }); // laporan keuangan: tidak ada -> nilai wajar kosong
};
const { db, run: dbRun } = await import('../worker/akun.js');
const { runDigest, digestCommand } = await import('../worker/ringkasan.js');
const env = { DB: fakeD1(), TG_BOT_TOKEN: 'x', STOCK_HOST: 'stock.example' };
const D = await db(env);
await dbRun(D, "INSERT INTO users (id, tg_chat, tg_name, created, digest) VALUES ('u1', '111', '@a', 0, 1), ('u2', '222', '@b', 0, 0)");
await dbRun(D, "INSERT INTO kv (user_id, k, v, t) VALUES ('u1', 'watch_id', ?, 1)", JSON.stringify(['BBCA.JK', 'BBRI.JK', 'TLKM.JK', '^JKSE']));
const at = (h, m) => R.wib(Date.UTC(2026, 11, 7, h - 7, m)); // jam WIB, Senin 7 Des 2026
// Sabtu/Minggu & di luar jendela: tidak apa-apa
await runDigest(env, R.wib(Date.UTC(2026, 11, 6, 1, 0)));
assert.strictEqual(yahooHits.length, 0, 'Minggu tidak jalan');
// 05:00 WIB Senin: menyiapkan sebagian saham, belum mengirim
await runDigest(env, at(5, 0));
const prepared1 = (await D.prepare('SELECT COUNT(*) n FROM digest_sym').first()).n;
assert.ok(prepared1 >= 1 && prepared1 < 4, 'dicicil per putaran: ' + prepared1);
assert.strictEqual(sent.length, 0);
for (let i = 1; i < 3; i++) await runDigest(env, at(5, i * 5));
assert.strictEqual((await D.prepare('SELECT COUNT(*) n FROM digest_sym').first()).n, 4, 'semua saham siap');
// 08:00: terkirim sekali ke u1 saja
await runDigest(env, at(8, 0));
await runDigest(env, at(8, 5));
assert.strictEqual(sent.length, 1, 'tepat satu ringkasan');
assert.strictEqual(sent[0].chat_id, '111');
assert.ok(sent[0].text.includes('BBCA') && sent[0].text.includes('JKSE') && sent[0].parse_mode === 'HTML');
// perintah bot
const u2 = await D.prepare("SELECT * FROM users WHERE id = 'u2'").first();
await digestCommand(env, D, u2, '222', '/ringkasan');
assert.ok(sent.at(-1).text.includes('Ringkasan watchlist') && sent.at(-1).text.includes('/ringkasan_nyala') && sent.at(-1).text.includes('belum sempat dihitung'), 'pengguna tanpa watchlist tersinkron memakai watchlist bawaan');
const u2b = await D.prepare("SELECT * FROM users WHERE id = 'u2'").first();
await digestCommand(env, D, u2b, '222', '/ringkasan');
assert.ok(sent.at(-1).text.includes('2 menit'), 'dibatasi');
await digestCommand(env, D, u2b, '222', '/ringkasan_nyala');
assert.strictEqual((await D.prepare("SELECT digest FROM users WHERE id = 'u2'").first()).digest, 1);
await digestCommand(env, D, u2b, '222', '/ringkasan mati');
assert.strictEqual((await D.prepare("SELECT digest FROM users WHERE id = 'u2'").first()).digest, 0);

if (process.env.SHOW) console.log(sent[0].text, "\n-----\n", sent[1].text);
console.log("ringkasan: semua uji lolos");
