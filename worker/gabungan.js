/**
 * GetStock – Screener gabungan (fundamental + teknikal) untuk semua saham di symbols.json (±330 saham IDX & AS).
 *
 *   GET /api/getstock/gabungan?market=id            semua baris pasar itu dari D1 (cepat, satu kueri)
 *   GET /api/getstock/gabungan/hitung?symbols=A,B   hitung sekarang untuk maks. 2 simbol yang belum ada/basi, simpan ke D1
 *
 * Tiap saham punya dua bagian yang dihitung terpisah dan disimpan di tabel D1 `screen`:
 *   - teknikal (basi setelah 6 jam): harga harian 2 tahun + mingguan 10 tahun dari Yahoo →
 *     sinyal harian/mingguan/bulanan & gabungannya (pola.js), pola 10 hari terakhir (pola.js),
 *     skor kekuatan relatif vs IHSG/S&P 500 (risiko.js), RSI, tren, nilai transaksi.
 *   - fundamental (basi setelah 3 hari): /financials (worker/valuasi.js) → nilai wajar (median Graham, DCF asumsi awal,
 *     PER & PBV historis, sama seperti menu Valuasi), Piotroski F-score, ROE, DER, PER, PBV.
 * Rating RS 1–99 dan margin of safety dihitung saat dibaca (peringkat antar saham & harga terbaru).
 *
 * Cron `*\/10 * * * *` (wrangler.jsonc) memperbarui beberapa saham paling basi tiap putaran, dibatasi anggaran
 * subrequest (Var `GABUNGAN_BUDGET`, bawaan 40) supaya aman di paket Workers gratis.
 * Rumus memakai modul yang sama dengan halaman: src/getstock/pola.js, valuasi-calc.js, risiko.js.
 */
import { chart, err } from './getstock.js';
import { financials } from './valuasi.js';
import { symbolList } from './saham.js';
import P from '../src/getstock/pola.js';
import V from '../src/getstock/valuasi-calc.js';
import K from '../src/getstock/risiko.js';

export const CRON = '*/10 * * * *';
const TECH_TTL = 6 * 3600e3;
const FUND_TTL = 3 * 86400e3;
const COST = { idx: 3, tech: 6, fund: 12 }; // perkiraan subrequest (cache match + fetch + cache put per grafik)
const PATTERN_DAYS = 10;
// maks. bagian (teknikal/fundamental) per putaran cron: ±3–4 ms CPU per bagian, batas paket gratis 10 ms.
// Bisa dinaikkan lewat Var `GABUNGAN_MAX` bila log Workers tidak menunjukkan "Exceeded CPU time limit".
const MAX_JOBS = 3;
const LIST_TTL = 120; // detik, cache Cloudflare untuk daftar screener per pasar
const INDEX = { id: '^JKSE', us: '^GSPC' };
const ok = v => v != null && Number.isFinite(v);
const round = (v, d = 4) => (ok(v) ? +v.toFixed(d) : null);

/* ---------- rumus murni (diuji di tests/gabungan.test.mjs) ---------- */

/** Candle mingguan → bulanan (dikelompokkan per bulan kalender UTC). */
export function toMonthly(cs) {
  const out = [];
  for (const c of cs || []) {
    const d = new Date(c.time * 1000), k = d.getUTCFullYear() * 12 + d.getUTCMonth(), L = out.at(-1);
    if (L && L.k === k) { L.high = Math.max(L.high, c.high); L.low = Math.min(L.low, c.low); L.close = c.close; L.volume += c.volume || 0; }
    else out.push({ k, time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume || 0 });
  }
  return out.map(({ k, ...c }) => c);
}
// samakan candle terakhir dengan harga terbaru (sama seperti pola-ui.js)
function withLive(cs, px) {
  if (!cs.length || !ok(px)) return cs;
  const l = cs.at(-1);
  return [...cs.slice(0, -1), { ...l, close: px, high: Math.max(l.high, px), low: Math.min(l.low, px) }];
}
const pick = s => (s && s.summary && s.summary.n ? { level: s.summary.level, label: s.summary.label, score: round(s.summary.score, 3) } : null);

/** Bagian teknikal satu saham. daily/weekly/idx = hasil chart() (idx boleh null). */
export function techPart(daily, weekly, idx) {
  const cs = (daily && daily.candles) || [];
  if (cs.length < 60) throw err('Data harga kurang dari 60 hari', 404);
  const n = cs.length, c = cs.map(x => x.close), price = ok(daily.price) ? daily.price : c[n - 1];
  const back = k => (n > k && c[n - 1 - k] > 0 ? price / c[n - 1 - k] - 1 : null);
  // sinyal tiga timeframe
  const wk = withLive((weekly && weekly.candles) || [], price), mo = toMonthly(wk);
  const sD = P.signals(cs), sW = wk.length >= 15 ? P.signals(wk) : null, sM = mo.length >= 15 ? P.signals(mo) : null;
  const all = P.combine([sD, sW, sM]);
  // sinyal harian sehari sebelumnya: Beranda memakainya untuk menampilkan saham yang sinyalnya baru berubah
  const sPrev = n > 61 ? P.signals(cs.slice(0, -1)) : null;
  // pola 10 candle harian terakhir, satu per jenis (yang paling baru)
  const seen = new Set(), pats = [];
  for (const p of P.detect(cs).reverse()) {
    const age = n - 1 - p.i;
    if (age >= PATTERN_DAYS) break;
    if (seen.has(p.type)) continue;
    seen.add(p.type); pats.push({ type: p.type, name: p.name, dir: p.dir, age });
  }
  // kekuatan relatif vs indeks: data 1 tahun terakhir, sama seperti menu Korelasi & kekuatan
  let rs = null;
  if (idx && idx.candles && idx.candles.length > 60) {
    const take = x => { const s = x.candles.slice(-260); return { t: s.map(y => y.time), c: s.map(y => y.close) }; };
    const it = { symbol: daily.symbol, ...take(daily) }, ix = take(idx);
    const r = K.relStrength([it], ix).rows[0];
    rs = { raw: round(r.raw), ex3: round(r.ex[63]), ex12: round(r.ex[250]), trend: round(r.trend) };
  }
  const rsiArr = sD ? sD.osc.find(o => o.k === 'rsi') : null;
  const ma50 = sD.ma.find(m => m.k === 'sma50').value, ma200 = sD.ma.find(m => m.k === 'sma200').value;
  const v20 = cs.slice(-20), value = v20.reduce((s, x) => s + x.close * (x.volume || 0), 0) / v20.length;
  const hi = Math.max(...cs.slice(-252).map(x => x.high));
  return {
    price, cur: daily.currency || '', d1: round(back(1)), m1: round(back(21)), m3: round(back(63)), y1: round(back(250)),
    dHigh: hi > 0 ? round(price / hi - 1) : null, value: Math.round(value),
    rsi: round(rsiArr && rsiArr.value, 1),
    trend: ok(ma50) && ok(ma200) ? (price > ma50 && ma50 > ma200 ? 1 : price < ma50 && ma50 < ma200 ? -1 : 0) : null,
    sig: { d: pick(sD), dPrev: pick(sPrev), w: pick(sW), m: pick(sM), all: all ? { level: all.level, label: all.label, score: round(all.score, 3), agree: all.agree, n: all.n } : null },
    pats, rs,
  };
}

const isFin = d => /financial/i.test(d.sector || '') || /bank|insurance|asuransi|credit|capital markets/i.test(d.industry || '');
/** Bagian fundamental satu saham dari respons /financials. Nilai wajar = median metode seperti menu Valuasi (asumsi DCF bawaan). */
export function fundPart(d, market) {
  const rows = V.annual(d);
  if (!rows.length) throw err('Laporan keuangan belum tersedia', 404);
  const L = rows.filter(r => r.eps != null || r.bvps != null).at(-1) || rows.at(-1);
  const m = V.multiples(d.prices, rows), df = V.dcfDefaults(rows, market, isFin(d));
  const dc = V.dcf({ base: df.basis === 'fcf' ? df.fcfAvg : L.eps, g: df.g / 100, gT: df.gT / 100, r: df.r / 100 });
  const vals = {
    graham: V.graham(L.eps, L.bvps),
    dcf: dc ? dc.value : null,
    pe: m.pe && L.eps > 0 ? m.pe.median * L.eps : null,
    pbv: m.pbv && L.bvps > 0 ? m.pbv.median * L.bvps : null,
  };
  const pos = Object.values(vals).filter(v => ok(v) && v > 0);
  const pio = V.piotroski(d.years);
  const t = d.ttm || {};
  return {
    fair: pos.length ? round(V.median(pos), 4) : null, nFair: pos.length,
    vals: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, ok(v) && v > 0 ? round(v, 4) : null])),
    f: pio ? pio.score : null, fN: pio ? pio.available : null, fLevel: pio ? pio.level : null,
    roe: round(L.roe), der: round(L.der), npm: round(L.npm), revG: round(L.revGrowth), year: L.year,
    pe: round(t.pe, 2), pbv: round(t.pbv, 2), mcap: ok(t.marketCap) ? t.marketCap : null,
    fin: isFin(d),
  };
}

/** Gabungkan baris D1 + info daftar saham → baris siap tampil. Rating RS 1–99 = peringkat skor mentah dalam pasar yang sama. */
export function merge(dbRows, info) {
  const out = dbRows.map(r => {
    const t = parse(r.tech), f = parse(r.fund), i = info[r.symbol] || {};
    const price = t ? t.price : null, fair = f ? f.fair : null;
    return {
      s: r.symbol, code: i.code || r.symbol.replace(/\.JK$/, ''), name: i.name || '', sector: i.sector || '', pop: !!i.pop,
      techAt: r.tech_at || null, fundAt: r.fund_at || null, techErr: r.tech_err || null, fundErr: r.fund_err || null,
      ...(t || {}), ...(f ? { fund: f } : {}),
      mos: ok(price) && ok(fair) && fair > 0 ? round(1 - price / fair) : null,
    };
  });
  const ranked = out.filter(r => r.rs && ok(r.rs.raw)).sort((a, b) => a.rs.raw - b.rs.raw);
  ranked.forEach((r, k) => { r.rs.rating = ranked.length > 1 ? Math.max(1, Math.round(1 + (k / (ranked.length - 1)) * 98)) : 50; });
  return out;
}
function parse(s) { if (!s) return null; try { return JSON.parse(s); } catch { return null; } }

/** Pilih pekerjaan paling mendesak dalam anggaran subrequest: yang belum pernah dihitung dulu, lalu yang paling basi.
 *  maxJobs membatasi jumlah bagian per putaran supaya CPU (10 ms di paket gratis) tidak terlampaui. */
export function plan(universe, state, now, budget, maxJobs = Infinity) {
  const jobs = [];
  for (const u of universe) {
    const s = state[u.symbol] || {};
    if (!s.tech_at || now - s.tech_at > TECH_TTL) jobs.push({ ...u, part: 'tech', at: s.tech_at || 0 });
    if (!s.fund_at || now - s.fund_at > FUND_TTL) jobs.push({ ...u, part: 'fund', at: s.fund_at || 0 });
  }
  jobs.sort((a, b) => a.at - b.at || (a.part === 'tech' ? -1 : 1));
  const out = [], idxNeeded = new Set();
  let left = budget;
  for (const j of jobs) {
    if (out.length >= maxJobs) break;
    const extra = j.part === 'tech' && !idxNeeded.has(j.market) ? COST.idx : 0;
    if (COST[j.part] + extra > left) continue;
    left -= COST[j.part] + extra;
    if (extra) idxNeeded.add(j.market);
    out.push(j);
  }
  return out;
}

/* ---------- D1 & Yahoo ---------- */
const SCHEMA = 'CREATE TABLE IF NOT EXISTS screen (symbol TEXT PRIMARY KEY, market TEXT NOT NULL, tech TEXT, tech_at INTEGER, tech_err TEXT, fund TEXT, fund_at INTEGER, fund_err TEXT)';
let ready = null;
export function db(env) {
  if (!env.DB) throw err('Database belum terpasang di server.', 503);
  if (!ready) ready = env.DB.prepare(SCHEMA).run().catch(e => { ready = null; throw e; });
  return ready.then(() => env.DB);
}

const yahooSym = s => (s.market === 'id' ? s.code + '.JK' : s.code);
export async function universe(env, url) {
  const list = await symbolList(env, url || new URL(`https://${env.STOCK_HOST || 'stock.getcomput.com'}/`));
  return list.filter(s => s.market === 'id' || s.market === 'us').map(s => ({ ...s, symbol: yahooSym(s) }));
}

/** Kerjakan daftar job (tech/fund), simpan hasilnya. Index chart diambil sekali per pasar. */
async function work(env, D, jobs, ctx) {
  const idx = {};
  const getIdx = m => (idx[m] ||= chart(INDEX[m], '2y', '1d', ctx, 1800).catch(() => null));
  // tiap hasil langsung disimpan begitu selesai: bila putaran terhenti di tengah (batas CPU/subrequest),
  // hasil yang sudah jadi tidak ikut hilang. Jumlah baris yang ditulis ke D1 sama saja.
  const now = Date.now();
  let saved = 0;
  const save = st => st.run().then(() => { saved++; }, e => console.log('gabungan simpan', e && e.message));
  await Promise.all(jobs.map(async j => {
    try {
      if (j.part === 'tech') {
        const [d, w, ix] = await Promise.all([chart(j.symbol, '2y', '1d', ctx, 600), chart(j.symbol, '10y', '1wk', ctx, 3600).catch(() => null), getIdx(j.market)]);
        const t = techPart(d, w, ix);
        await save(D.prepare('INSERT INTO screen (symbol, market, tech, tech_at, tech_err) VALUES (?1, ?2, ?3, ?4, NULL) ON CONFLICT(symbol) DO UPDATE SET tech = ?3, tech_at = ?4, tech_err = NULL, market = ?2')
          .bind(j.symbol, j.market, JSON.stringify(t), now));
      } else {
        const f = fundPart(await financials(j.symbol, ctx), j.market);
        await save(D.prepare('INSERT INTO screen (symbol, market, fund, fund_at, fund_err) VALUES (?1, ?2, ?3, ?4, NULL) ON CONFLICT(symbol) DO UPDATE SET fund = ?3, fund_at = ?4, fund_err = NULL, market = ?2')
          .bind(j.symbol, j.market, JSON.stringify(f), now));
      }
    } catch (e) {
      // 404 = data memang tidak ada: catat supaya tidak dicoba tiap putaran. Error lain (Yahoo menolak) dicoba lagi putaran berikutnya.
      if (e && e.status === 404) {
        const col = j.part;
        await save(D.prepare(`INSERT INTO screen (symbol, market, ${col}_at, ${col}_err) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(symbol) DO UPDATE SET ${col}_at = ?3, ${col}_err = ?4`)
          .bind(j.symbol, j.market, now, String(e.message).slice(0, 120)));
      } else console.log('gabungan', j.symbol, j.part, e && e.message);
    }
  }));
  return saved;
}

/** Cron: perbarui saham paling basi dalam anggaran subrequest. */
export async function refreshGabungan(env, ctx) {
  if (!env.DB) return;
  const D = await db(env);
  const [uni, st] = await Promise.all([universe(env), D.prepare('SELECT symbol, tech_at, fund_at FROM screen').all()]);
  const state = Object.fromEntries((st.results || []).map(r => [r.symbol, r]));
  const budget = Math.max(10, +env.GABUNGAN_BUDGET || 40);
  const jobs = plan(uni, state, Date.now(), budget, Math.max(1, +env.GABUNGAN_MAX || MAX_JOBS));
  if (!jobs.length) return;
  const n = await work(env, D, jobs, ctx);
  console.log(`gabungan: ${n}/${jobs.length} bagian diperbarui`);
}

const send = (data, status = 200, maxAge = 0) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
});

export async function handleGabungan(request, env, ctx, url) {
  if (request.method !== 'GET') return send({ error: 'Metode tidak diizinkan.' }, 405);
  try {
    const D = await db(env);
    const uni = await universe(env, url), info = Object.fromEntries(uni.map(u => [u.symbol, u]));
    if (url.pathname === '/api/getstock/gabungan') {
      const market = url.searchParams.get('market') === 'us' ? 'us' : 'id';
      // ±330 baris D1 + olah JSON ±280 KB per permintaan: simpan hasilnya 2 menit di cache Cloudflare
      const cache = typeof caches !== 'undefined' ? caches.default : null;
      const key = new Request(`https://${url.hostname}/api/getstock/gabungan?market=${market}&v=1`);
      const hit = cache && await cache.match(key);
      if (hit) return new Response(hit.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
      const res = await D.prepare('SELECT * FROM screen WHERE market = ?').bind(market).all();
      const have = new Set((res.results || []).map(r => r.symbol));
      const rows = merge((res.results || []).filter(r => info[r.symbol]), info);
      const missing = uni.filter(u => u.market === market && !have.has(u.symbol)).map(u => u.symbol);
      const body = JSON.stringify({ market, total: uni.filter(u => u.market === market).length, rows, missing, fetchedAt: Date.now() });
      if (cache) {
        const p = cache.put(key, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${LIST_TTL}` } }));
        ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
      }
      return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
    }
    if (url.pathname === '/api/getstock/gabungan/hitung') {
      const syms = [...new Set((url.searchParams.get('symbols') || '').split(',').map(s => s.trim().toUpperCase()).filter(s => info[s]))].slice(0, 2);
      if (!syms.length) throw err('Simbol tidak dikenal', 400);
      const ph = syms.map((_, i) => '?' + (i + 1)).join(',');
      const cur = await D.prepare(`SELECT symbol, tech_at, fund_at FROM screen WHERE symbol IN (${ph})`).bind(...syms).all();
      const state = Object.fromEntries((cur.results || []).map(r => [r.symbol, r]));
      const jobs = plan(syms.map(s => info[s]), state, Date.now(), 40);
      await work(env, D, jobs, ctx);
      const res = await D.prepare(`SELECT * FROM screen WHERE symbol IN (${ph})`).bind(...syms).all();
      return send({ rows: merge(res.results || [], info), done: jobs.length });
    }
    return send({ error: 'Tidak ditemukan.' }, 404);
  } catch (e) {
    if (!e.status) console.log('gabungan error', e && e.stack);
    return send({ error: e.status ? e.message : 'Terjadi kesalahan saat menyiapkan screener.' }, e.status || 500);
  }
}
