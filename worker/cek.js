/**
 * GetStock – cek kesehatan semua fitur dengan data Yahoo asli.
 *
 *   GET /cek                                        halaman (stock.getcomput.com/cek) yang menjalankan semua bagian di bawah
 *   GET /api/getstock/cek?part=harga&symbol=BBCA.JK  grafik harian/intraday/mingguan/bulanan + pola, sinyal, backtest, prediksi, musiman
 *   GET /api/getstock/cek?part=fundamental&symbol=…  profil + laporan keuangan + rumus valuasi
 *   GET /api/getstock/cek?part=lain&symbol=…         kalender aksi korporasi + berita
 *   GET /api/getstock/cek?part=pasar&symbols=…       kutipan harga, pencarian
 *   GET /api/getstock/cek?part=banyak&symbols=…      harga banyak saham (bulk), risiko & kekuatan relatif
 *   GET /api/getstock/cek?part=saring&symbols=…      fundamental ringkas banyak saham (screener)
 *
 * Setiap bagian dipecah supaya tidak melewati batas 50 subrequest per permintaan Workers gratis.
 * Rumus yang diuji adalah file yang sama dengan yang dipakai browser (src/getstock/*.js), jadi bila di sini lolos,
 * fitur di halaman juga mendapat data yang bentuknya benar.
 */
import { chart, quotes, search, bulk, profile, fundamentals, periodKey, SYM } from './getstock.js';
import { corpEvents, news } from './stockextra.js';
import { financials } from './valuasi.js';
import { Ind, Pola, Risk, Valuasi, Strat, Forecast } from './calc.js';

export const DEFAULT_SYMBOLS = ['BBCA.JK', 'ADRO.JK', 'TLKM.JK', 'AAPL', '^JKSE'];
const isIndex = s => s.startsWith('^') || /=X$|-USD$|=F$/.test(s);
const fin = v => v != null && Number.isFinite(v);
const nf = (v, d = 2) => (fin(v) ? Number(v.toFixed(d)).toLocaleString('en-US') : String(v));
const day = t => new Date(t * 1000).toISOString().slice(0, 10);

class Warn extends Error {}
const warn = msg => { throw new Warn(msg); };
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

// jalankan satu pemeriksaan: ok / peringatan / gagal, lengkap dengan pesan & waktu
async function check(out, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    out.push({ name, status: 'ok', detail: detail || '', ms: Date.now() - t0 });
  } catch (e) {
    out.push({ name, status: e instanceof Warn ? 'warn' : 'fail', detail: (e && e.message) || String(e), ms: Date.now() - t0 });
  }
}

function checkCandles(d, minN) {
  const cs = d.candles || [];
  must(cs.length >= minN, `hanya ${cs.length} candle (butuh ≥ ${minN})`);
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    must([c.open, c.high, c.low, c.close].every(fin), `candle ${day(c.time)} berisi angka kosong`);
    if (i) must(c.time > cs[i - 1].time, `urutan waktu salah di ${day(c.time)}`);
  }
  must(fin(d.price), 'harga terakhir kosong');
  return cs;
}
function dupPeriods(d, interval) {
  const off = d.gmtoffset || 0, seen = new Set(), dup = [];
  for (const c of d.candles) { const k = periodKey(c.time, interval, off); if (seen.has(k)) dup.push(day(c.time)); seen.add(k); }
  return dup;
}

/* ---------- harga & analisis teknikal ---------- */
async function partHarga(sym, ctx) {
  const out = [];
  let daily = null, weekly = null, monthly = null, two = null;
  await check(out, 'Grafik harian 1 tahun', async () => {
    daily = await chart(sym, '1y', '1d', ctx);
    const cs = checkCandles(daily, 100), dup = dupPeriods(daily, '1d');
    must(!dup.length, `ada 2 candle di hari yang sama: ${dup.join(', ')}`);
    return `${cs.length} candle, harga ${nf(daily.price)} ${daily.currency}, terakhir ${day(cs.at(-1).time)}`;
  });
  await check(out, 'Grafik intraday 5 menit', async () => {
    const d = await chart(sym, '1d', '5m', ctx);
    if (!d.candles.length) warn('belum ada candle hari ini (bursa mungkin tutup)');
    checkCandles(d, 1);
    return `${d.candles.length} candle, terakhir ${new Date(d.candles.at(-1).time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  });
  await check(out, 'Grafik mingguan 10 tahun', async () => {
    weekly = await chart(sym, '10y', '1wk', ctx);
    const cs = checkCandles(weekly, 30), dup = dupPeriods(weekly, '1wk');
    must(!dup.length, `minggu ganda: ${dup.join(', ')}`);
    return `${cs.length} candle`;
  });
  await check(out, 'Grafik bulanan (maks.)', async () => {
    monthly = await chart(sym, 'max', '1mo', ctx);
    const cs = checkCandles(monthly, 15), dup = dupPeriods(monthly, '1mo');
    must(!dup.length, `bulan ganda: ${dup.join(', ')}`);
    return `${cs.length} candle sejak ${day(cs[0].time)}`;
  });
  await check(out, 'Indikator (MA, RSI, MACD, Bollinger)', async () => {
    must(daily, 'grafik harian gagal');
    const c = daily.candles.map(x => x.close);
    const rsi = Ind.rsi(c, 14).at(-1), m = Ind.macd(c, 12, 26, 9), bb = Ind.bollinger(c, 20, 2), sma50 = Ind.sma(c, 50).at(-1);
    must(fin(rsi) && rsi >= 0 && rsi <= 100, `RSI tidak wajar: ${rsi}`);
    must(fin(m.line.at(-1)) && fin(m.signal.at(-1)), 'MACD kosong');
    must(bb && fin(bb.up.at(-1)) && fin(bb.lo.at(-1)), 'Bollinger kosong');
    must(fin(sma50), 'MA50 kosong');
    return `RSI ${nf(rsi, 1)}, MA50 ${nf(sma50)}`;
  });
  await check(out, 'Deteksi pola harga', async () => {
    must(daily, 'grafik harian gagal');
    const found = Pola.detect(daily.candles);
    must(Array.isArray(found), 'hasil bukan daftar');
    const bad = found.find(p => !fin(p.time) || !daily.candles[p.i]);
    must(!bad, 'ada pola tanpa waktu');
    return `${found.length} pola${found.length ? ': ' + [...new Set(found.slice(-5).map(p => p.name))].join(', ') : ''}`;
  });
  await check(out, 'Sinyal multi-timeframe', async () => {
    const tf = [[daily, 30], [weekly, 15], [monthly, 15]].map(([d, n]) => (d && d.candles.length >= n ? Pola.signals(d.candles) : null));
    tf.forEach((s, i) => must(!s || (s.summary && fin(s.summary.score)), `skor ${['harian', 'mingguan', 'bulanan'][i]} tidak valid`));
    const all = Pola.combine(tf);
    must(all, 'tidak ada timeframe yang bisa dihitung');
    if (tf.some(x => !x)) warn(`hanya ${all.n} timeframe: ${all.label}`);
    return `${tf.map(s => s.summary.label).join(' / ')} → gabungan ${all.label}`;
  });
  await check(out, 'Backtest strategi', async () => {
    two = await chart(sym, '5y', '1d', ctx, 120);
    const cs = checkCandles(two, 250), res = [];
    for (const k of Object.keys(Strat.STRATS)) {
      const want = Strat.signals(k, cs, Strat.defaults(k)), r = Strat.run(cs, want, { feeBuy: 0.0015, feeSell: 0.0025 });
      const ret = r.stats && r.stats.totalRet;
      must(r.stats && Object.values(r.stats).every(v => v == null || typeof v !== 'number' || !Number.isNaN(v)), `strategi ${k} menghasilkan NaN`);
      res.push(`${k} ${fin(ret) ? nf(ret, 1) + '%' : '–'}`);
    }
    return res.join(', ');
  });
  await check(out, 'Prediksi harga', async () => {
    const src = two || daily;
    must(src, 'data harian gagal');
    const cs = src.candles.slice(-504), off = src.gmtoffset || 0;
    must(cs.length >= 260, `data ${cs.length} hari, butuh ≥ 260`);
    const d = { t: cs.map(c => c.time + off), c: cs.map(c => c.close), h: cs.map(c => c.high), l: cs.map(c => c.low), o: cs.map(c => c.open) };
    const H = 20, parts = [Forecast.linear(d, H), Forecast.holt(d, H), Forecast.ar(d, H), Forecast.monteCarlo(d, H, 300)];
    const ens = Forecast.ensemble(parts), sig = Forecast.signals(d, H, Ind), lv = Forecast.levels(d);
    must(ens && ens.mid && ens.mid.length === H && ens.mid.every(fin), 'prediksi gabungan berisi angka kosong');
    must(sig && sig.mid && sig.mid.every(fin), 'prediksi sinyal teknikal kosong');
    must(lv, 'level support/resistance kosong');
    return `gabungan 20 hari: ${nf(ens.mid.at(-1))} (sekarang ${nf(d.c.at(-1))})`;
  });
  await check(out, 'Pola musiman bulanan', async () => {
    const m = monthly || await chart(sym, '10y', '1mo', ctx);
    const s = Risk.seasonality(m.candles), n = s.months.filter(x => x.n > 0).length;
    must(n === 12, `hanya ${n} bulan yang punya data`);
    return `${Object.keys(s.years).length} tahun data`;
  });
  return out;
}

/* ---------- fundamental & valuasi ---------- */
async function partFundamental(sym, ctx) {
  const out = [];
  if (isIndex(sym)) return [{ name: 'Fundamental', status: 'ok', detail: 'indeks tidak punya laporan keuangan (dilewati)', ms: 0 }];
  let prof = null, fd = null;
  await check(out, 'Profil & fundamental', async () => {
    prof = await profile(sym, ctx);
    must(prof.name && prof.name !== sym, 'nama perusahaan kosong');
    const miss = ['marketCap', 'pe', 'pbv', 'eps', 'roe', 'dividendYield'].filter(k => prof[k] == null);
    if (prof.pbv != null && (prof.pbv <= 0 || prof.pbv > 100)) warn(`PBV tidak wajar: ${nf(prof.pbv)}`);
    if (prof.fx == null) warn(`kurs ${prof.financialCurrency}→${prof.currency} tidak tersedia, PBV dikosongkan`);
    if (miss.length > 2) warn(`banyak data kosong: ${miss.join(', ')}`);
    const cc = prof.financialCurrency && prof.financialCurrency !== prof.currency ? ` (laporan ${prof.financialCurrency}, kurs ${nf(prof.fx, 0)})` : '';
    return `PER ${nf(prof.pe, 1)}, PBV ${nf(prof.pbv, 2)}, ROE ${fin(prof.roe) ? nf(prof.roe * 100, 1) + '%' : '–'}${cc}${miss.length ? ' · kosong: ' + miss.join(', ') : ''}`;
  });
  await check(out, 'Laporan keuangan', async () => {
    fd = await financials(sym, ctx);
    must(fd.years.length >= 2, `hanya ${fd.years.length} tahun laporan`);
    must(fin(fd.price), 'harga kosong');
    must(fd.fx != null, `kurs ${fd.currency}→${fd.priceCurrency} tidak tersedia`);
    const y = fd.years.at(-1), miss = ['revenue', 'netIncome', 'equity', 'assets', 'shares'].filter(k => y[k] == null);
    if (miss.length) warn(`tahun ${y.date} tanpa: ${miss.join(', ')}`);
    return `${fd.years.length} tahun (${fd.years[0].date.slice(0, 4)}–${y.date.slice(0, 4)}), laporan ${fd.currency}${fd.fx !== 1 ? ` kurs ${nf(fd.fx, 2)}` : ''}, ${fd.prices.length} harga bulanan`;
  });
  await check(out, 'Valuasi (Graham, DCF, PER/PBV historis)', async () => {
    must(fd, 'laporan keuangan gagal');
    const rows = Valuasi.annual(fd), L = rows.filter(r => r.eps != null || r.bvps != null).at(-1) || rows.at(-1);
    must(L && (fin(L.eps) || fin(L.bvps)), 'EPS & nilai buku per saham kosong');
    const mult = Valuasi.multiples(fd.prices, rows);
    const financial = /bank|insurance|financial|capital markets|credit/i.test(`${fd.sector} ${fd.industry}`);
    const df = Valuasi.dcfDefaults(rows, sym.endsWith('.JK') ? 'id' : 'us', financial);
    const dcf = Valuasi.dcf({ base: df.basis === 'fcf' ? df.fcfAvg : L.eps, g: df.g / 100, gT: df.gT / 100, r: df.r / 100 });
    const vals = [Valuasi.graham(L.eps, L.bvps), dcf && dcf.value, mult.pe && L.eps > 0 ? mult.pe.median * L.eps : null, mult.pbv && L.bvps > 0 ? mult.pbv.median * L.bvps : null];
    const v = Valuasi.verdict(vals, fd.price);
    // PBV hitungan sendiri vs PBV Yahoo: beda jauh = satuan/kurs salah
    const pbvNow = L.bvps > 0 ? fd.price / L.bvps : null, pbvY = fd.ttm && fd.ttm.pbv;
    if (fin(pbvNow) && fin(pbvY) && (pbvNow / pbvY > 3 || pbvY / pbvNow > 3)) warn(`PBV laporan ${nf(pbvNow)} jauh dari PBV Yahoo ${nf(pbvY)}`);
    if (!v) warn('semua metode valuasi kosong (laba/ekuitas negatif?)');
    return `EPS ${nf(L.eps)}, BVPS ${nf(L.bvps)}, PBV ${nf(pbvNow)}, nilai wajar ${['Graham', 'DCF', 'PER', 'PBV'].map((k, i) => `${k} ${fin(vals[i]) ? nf(vals[i], 0) : '–'}`).join(' · ')}${v ? ` → ${v.label}` : ''}`;
  });
  await check(out, 'Piotroski F-score', async () => {
    must(fd, 'laporan keuangan gagal');
    const p = Valuasi.piotroski(fd.years);
    must(p && fin(p.score), 'F-score tidak bisa dihitung');
    if (p.available < 6) warn(`hanya ${p.available} dari 9 kriteria yang ada datanya, skor ${p.score}`);
    return `skor ${p.score} dari ${p.available} kriteria (${p.prevYear}→${p.year})`;
  });
  return out;
}

/* ---------- kalender & berita ---------- */
async function partLain(sym, ctx) {
  const out = [];
  await check(out, 'Kalender dividen & laporan', async () => {
    const e = await corpEvents([sym], ctx), it = e.items[0];
    must(it && !it.error, (it && it.error) || 'kosong');
    if (isIndex(sym)) return 'indeks: tanpa dividen (wajar)';
    const bad = it.dividends.find(d => !fin(d.date) || !fin(d.amount));
    must(!bad, 'ada dividen tanpa tanggal/jumlah');
    if (!it.dividends.length && !it.earningsDates.length) warn('tidak ada riwayat dividen maupun jadwal laporan');
    return `${it.dividends.length} dividen 5 thn, ${it.splits.length} split, ex-date berikut ${it.exDividendDate ? day(it.exDividendDate) : '–'}, laporan ${it.earningsDates.length ? day(it.earningsDates[0]) : '–'}`;
  });
  await check(out, 'Berita & sentimen', async () => {
    let name = '';
    if (!isIndex(sym)) name = (await profile(sym, ctx).catch(() => null))?.name || '';
    const n = await news(sym, name, ctx);
    const why = n.sources ? ` (Google ${n.sources.google} berita, status ${n.sources.googleStatus}; Bing ${n.sources.bing ?? 0}, status ${n.sources.bingStatus ?? '–'}; Yahoo ${n.sources.yahoo})` : '';
    if (!n.items.length) warn('tidak ada berita 30 hari terakhir' + why);
    must(n.items.every(x => x.title && /^https?:/.test(x.link)), 'ada berita tanpa judul/tautan');
    return `${n.items.length} berita (positif ${n.summary.pos}, negatif ${n.summary.neg}), terbaru ${n.items[0] ? day(n.items[0].time) : '–'}${why}`;
  });
  return out;
}

/* ---------- banyak saham sekaligus ---------- */
async function partPasar(syms, ctx) {
  const out = [];
  await check(out, 'Kutipan harga (watchlist)', async () => {
    const q = await quotes(syms, ctx), bad = q.quotes.filter(x => x.error || !fin(x.price));
    must(bad.length < q.quotes.length, 'semua gagal: ' + bad.map(x => `${x.symbol} ${x.error || 'tanpa harga'}`).join('; '));
    if (bad.length) warn(bad.map(x => `${x.symbol}: ${x.error || 'tanpa harga'}`).join('; '));
    return q.quotes.map(x => `${x.symbol} ${nf(x.changePct, 2)}%`).join(', ');
  });
  await check(out, 'Pencarian saham', async () => {
    const r = await search('telkom', ctx);
    must(r.results.length, 'tidak ada hasil untuk "telkom"');
    return `${r.results.length} hasil, mis. ${r.results.slice(0, 3).map(x => x.symbol).join(', ')}`;
  });
  return out;
}
async function partSaring(syms, ctx) {
  const out = [];
  await check(out, 'Fundamental ringkas (screener)', async () => {
    const stocks = syms.filter(s => !isIndex(s));
    if (!stocks.length) return 'tidak ada saham (dilewati)';
    const f = await fundamentals(stocks, ctx), bad = f.items.filter(x => x.error);
    must(bad.length < f.items.length, 'semua gagal: ' + bad.map(x => `${x.symbol} ${x.error}`).join('; '));
    const odd = f.items.filter(x => fin(x.pbv) && (x.pbv <= 0 || x.pbv > 100));
    if (bad.length || odd.length) warn([...bad.map(x => `${x.symbol}: ${x.error}`), ...odd.map(x => `${x.symbol}: PBV ${nf(x.pbv)}`)].join('; '));
    return f.items.map(x => `${x.symbol} PER ${nf(x.pe, 1)} PBV ${nf(x.pbv, 2)}`).join(', ');
  });
  return out;
}
async function partBanyak(syms, ctx) {
  const out = [];
  let items = [];
  const ixSym = syms.find(s => s.startsWith('^')) || '^JKSE';
  await check(out, 'Harga banyak saham (screener, bandingkan)', async () => {
    const b = await bulk([...new Set([...syms, ixSym])], '1y', ctx);
    items = b.items.filter(x => !x.error && x.c && x.c.length);
    const bad = b.items.filter(x => x.error || !x.c || !x.c.length);
    must(items.length, 'semua gagal');
    for (const it of items) must(it.t.length === it.c.length && it.c.every(fin), `${it.symbol}: panjang/isi data tidak cocok`);
    if (bad.length) warn(bad.map(x => `${x.symbol}: ${x.error || 'kosong'}`).join('; '));
    return items.map(x => `${x.symbol} ${x.c.length}`).join(', ');
  });
  await check(out, 'Kekuatan relatif (RS rating)', async () => {
    const ix = items.find(x => x.symbol === ixSym);
    must(ix, `data indeks ${ixSym} tidak ada`);
    const rs = Risk.relStrength(items.filter(x => x !== ix && x.c.length > 60), ix);
    must(rs.rows.length, 'tidak ada saham yang bisa dihitung');
    return rs.rows.map(r => `${r.symbol} ${r.rating ?? '–'}`).join(', ');
  });
  await check(out, 'Risiko portofolio & alokasi', async () => {
    const hold = items.filter(x => !x.symbol.startsWith('^')), ix = items.find(x => x.symbol === ixSym);
    must(hold.length >= 2 && ix, 'butuh minimal 2 saham + indeks');
    const al = Risk.align([...hold, ix]), R = al.R.slice(0, -1), B = al.R.at(-1);
    must(al.days.length >= 60, `hanya ${al.days.length} hari bersama (saham IDX & AS punya hari libur berbeda)`);
    const w = hold.map(() => 1 / hold.length), pr = Risk.portRet(R, w), st = Risk.stats(pr, { bench: B });
    const S = Risk.covMatrix(R), mu = Risk.shrinkMu(R.map(r => Risk.mean(r) * 252));
    const wMin = Risk.optimize(mu, S, { kind: 'minvar', cap: 0.6 }), wSh = Risk.optimize(mu, S, { kind: 'sharpe', cap: 0.6 });
    must([...wMin, ...wSh].every(fin) && Math.abs(wMin.reduce((a, b) => a + b, 0) - 1) < 1e-6, 'bobot optimasi tidak valid');
    must(fin(st.vol), 'volatilitas kosong');
    return `${al.days.length} hari, volatilitas ${nf(st.vol * 100, 1)}%, beta ${nf(st.beta)}, drawdown ${nf(st.maxDD * 100, 1)}%`;
  });
  return out;
}

export async function cekApi(p, ctx) {
  const part = p.get('part');
  const one = () => { const s = String(p.get('symbol') || '').trim().toUpperCase(); if (!SYM.test(s)) throw Object.assign(new Error('Simbol tidak valid'), { status: 400 }); return s; };
  const many = () => { const l = String(p.get('symbols') || '').split(',').map(s => s.trim().toUpperCase()).filter(s => SYM.test(s)).slice(0, 6); return l.length ? l : DEFAULT_SYMBOLS; };
  const t0 = Date.now();
  let checks;
  if (part === 'harga') checks = await partHarga(one(), ctx);
  else if (part === 'fundamental') checks = await partFundamental(one(), ctx);
  else if (part === 'lain') checks = await partLain(one(), ctx);
  else if (part === 'pasar') checks = await partPasar(many(), ctx);
  else if (part === 'banyak') checks = await partBanyak(many(), ctx);
  else if (part === 'saring') checks = await partSaring(many(), ctx);
  else throw Object.assign(new Error('part harus harga, fundamental, lain, pasar, banyak, atau saring'), { status: 400 });
  return { part, symbol: p.get('symbol') || null, ms: Date.now() - t0, at: new Date().toISOString(), checks };
}

/* ---------- halaman /cek ---------- */
export function cekPage() {
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cek kesehatan GetStock</title><meta name="robots" content="noindex"><link rel="icon" href="/static/img/brand/getstock.svg">
<style>
:root{--bg:#0C0F22;--panel:#171B36;--line:#2A2F57;--ink:#E7E9F6;--mut:#9AA0C3;--acc:#E8A90C;--ok:#34D399;--warn:#FBBF24;--fail:#F87171}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:18px}h1{font-size:1.4rem;margin:0 0 4px}p{color:var(--mut);margin:4px 0 12px}
form{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}input{flex:1;min-width:220px;background:var(--panel);border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:9px 12px;font:inherit}
button{background:var(--acc);color:#1B1300;border:0;border-radius:10px;padding:9px 16px;font-weight:700;cursor:pointer}button.sec{background:var(--panel);color:var(--ink);border:1px solid var(--line)}button:disabled{opacity:.5}
.sum{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}.sum span{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-weight:700}
.ok{color:var(--ok)}.warn{color:var(--warn)}.fail{color:var(--fail)}
table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:14px}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--mut);font-weight:600}
td.s{white-space:nowrap;font-weight:700}td.ms{color:var(--mut);text-align:right;white-space:nowrap}tr.grp td{background:#0f1330;font-weight:700;color:var(--acc)}
.d{word-break:break-word}#prog{color:var(--mut)}
</style></head><body><main>
<h1>Cek kesehatan GetStock</h1>
<p>Halaman ini memanggil semua sumber data dan rumus GetStock dengan data Yahoo asli, lalu menandai mana yang <b class="ok">lolos</b>, <b class="warn">perlu dilihat</b>, atau <b class="fail">gagal</b>. Butuh 1–3 menit.</p>
<form id="f"><input id="syms" value="${DEFAULT_SYMBOLS.join(',')}" aria-label="Kode saham, pisahkan dengan koma"><button id="go">Mulai cek</button><button type="button" class="sec" id="copy" disabled>Salin laporan</button></form>
<div class="sum" id="sum"></div><div id="prog"></div>
<table><thead><tr><th>Bagian</th><th>Pemeriksaan</th><th>Status</th><th>Keterangan</th><th class="ms">Waktu</th></tr></thead><tbody id="tb"></tbody></table>
</main><script>
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LBL={ok:'Lolos',warn:'Perlu dilihat',fail:'Gagal'};let rows=[],busy=false;
function render(){const n={ok:0,warn:0,fail:0};rows.forEach(r=>r.checks.forEach(c=>n[c.status]++));
$('sum').innerHTML='<span class="ok">'+n.ok+' lolos</span><span class="warn">'+n.warn+' perlu dilihat</span><span class="fail">'+n.fail+' gagal</span>';
$('tb').innerHTML=rows.map(r=>'<tr class="grp"><td colspan="5">'+esc(r.title)+'</td></tr>'+r.checks.map(c=>'<tr><td>'+esc(r.short)+'</td><td>'+esc(c.name)+'</td><td class="s '+c.status+'">'+LBL[c.status]+'</td><td class="d">'+esc(c.detail)+'</td><td class="ms">'+(c.ms/1000).toFixed(1)+' dtk</td></tr>').join('')).join('');}
async function call(q){const r=await fetch('/api/getstock/cek?'+q,{cache:'no-store'});const j=await r.json().catch(()=>({error:'HTTP '+r.status+' (bukan JSON, mungkin batas waktu/subrequest Worker)'}));if(!r.ok||j.error)throw new Error(j.error||('HTTP '+r.status));return j.checks;}
async function run(e){e&&e.preventDefault();if(busy)return;busy=true;$('go').disabled=true;$('copy').disabled=true;rows=[];render();
const syms=$('syms').value.split(',').map(s=>s.trim().toUpperCase()).filter(Boolean).slice(0,6);const jobs=[];
jobs.push(['Pasar: kutipan & pencarian','Pasar','part=pasar&symbols='+encodeURIComponent(syms.join(','))]);
jobs.push(['Banyak saham: harga, RS, risiko','Banyak','part=banyak&symbols='+encodeURIComponent(syms.join(','))]);
jobs.push(['Screener: fundamental ringkas','Screener','part=saring&symbols='+encodeURIComponent(syms.join(','))]);
for(const s of syms){for(const [p,t] of [['harga','harga & teknikal'],['fundamental','fundamental & valuasi'],['lain','kalender & berita']])jobs.push([s+': '+t,s,'part='+p+'&symbol='+encodeURIComponent(s)]);}
let done=0;for(const [title,short,q] of jobs){$('prog').textContent='Memeriksa '+title+'… ('+(++done)+'/'+jobs.length+')';
let checks;try{checks=await call(q);}catch(err){checks=[{name:'Permintaan',status:'fail',detail:err.message,ms:0}];}
rows.push({title,short,checks});render();}
$('prog').textContent='Selesai '+new Date().toLocaleString('id-ID')+'. Tekan "Salin laporan" lalu tempel di chat bila ada yang gagal.';busy=false;$('go').disabled=false;$('copy').disabled=false;}
$('f').addEventListener('submit',run);
$('copy').addEventListener('click',async()=>{const t='Cek GetStock '+new Date().toISOString()+'\\n'+rows.map(r=>'## '+r.title+'\\n'+r.checks.map(c=>'- ['+LBL[c.status]+'] '+c.name+': '+c.detail).join('\\n')).join('\\n');
try{await navigator.clipboard.writeText(t);$('copy').textContent='Tersalin ✓';}catch{const a=document.createElement('textarea');a.value=t;document.body.append(a);a.select();document.execCommand('copy');a.remove();$('copy').textContent='Tersalin ✓';}setTimeout(()=>$('copy').textContent='Salin laporan',2000);});
if(new URLSearchParams(location.search).has('mulai'))run();
</script></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}
