import { corpEvents, news } from './stockextra.js';
import { financials } from './valuasi.js';
/**
 * GetStock – API data saham untuk halaman /getstock/.
 * Meneruskan data Yahoo Finance dari sisi server (browser tidak bisa memanggil Yahoo langsung karena CORS),
 * membersihkannya, dan menyimpannya di cache Cloudflare selama beberapa detik.
 *
 *   GET /api/getstock/chart?symbol=BBCA.JK&range=6mo&interval=1d
 *   GET /api/getstock/quote?symbols=BBCA.JK,TLKM.JK,AAPL
 *   GET /api/getstock/search?q=telkom
 *   GET /api/getstock/bulk?symbols=BBCA.JK,BBRI.JK&range=1y   (maks. 10 simbol: harga penutupan & volume harian, untuk screener/bandingkan)
 *   GET /api/getstock/profile?symbol=BBCA.JK                  (fundamental & profil perusahaan; di-cache 6 jam)
 *   GET /api/getstock/events?symbols=BBCA.JK,TLKM.JK           (maks. 5: dividen, stock split, jadwal ex-date & laporan keuangan)
 *   GET /api/getstock/financials?symbol=BBCA.JK               (laporan keuangan tahunan + harga bulanan, untuk valuasi; lihat worker/valuasi.js)
 *   GET /api/getstock/news?symbol=BBCA.JK&name=Bank%20Central%20Asia  (berita terbaru + nada positif/negatif)
 *
 * Batas Workers gratis: 50 subrequest per permintaan. Tiap simbol memakai maks. 3 (cache match, fetch, cache put),
 * jadi endpoint multi-simbol dibatasi 10 simbol; halaman memecah daftar panjang menjadi beberapa permintaan.
 */
const YF = 'https://query1.finance.yahoo.com';
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const TTL = 10; // detik
const MAX_SYMBOLS = 10;
const RANGES = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max']);
const INTERVALS = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo']);
export const SYM = /^[A-Za-z0-9.^=\-]{1,20}$/;

export const err = (message, status) => Object.assign(new Error(message), { status });

const YF_HOSTS = [YF, 'https://query2.finance.yahoo.com'];
const STALE_TTL = 3 * 86400; // salinan cadangan bila Yahoo sedang menolak

export async function yahoo(path, ctx, ttl = TTL) {
  const url = YF + path;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(url);
  const staleKey = new Request(url + (url.includes('?') ? '&' : '?') + '__cadangan=1');
  const keepStale = path.startsWith('/v8/finance/chart/') && ttl < 3600; // data yang sudah di-cache lama tidak perlu cadangan
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit.json();
  }
  // Yahoo kadang menolak (429 terlalu banyak permintaan / 5xx / koneksi putus):
  // coba lagi lewat server Yahoo kedua, lalu pakai salinan terakhir yang berhasil
  let r = null, why = 'Yahoo tidak bisa dihubungi';
  for (let attempt = 0; attempt < YF_HOSTS.length; attempt++) {
    if (attempt) await new Promise(res => setTimeout(res, 250 + Math.random() * 300));
    try { r = await fetch(YF_HOSTS[attempt] + path, { headers: { 'user-agent': UA, accept: 'application/json' } }); } catch (e) { r = null; continue; }
    if (r.ok || r.status === 404 || r.status === 400) break;
    why = r.status === 429 ? 'Yahoo sedang membatasi permintaan, coba lagi sebentar' : `Yahoo ${r.status}`;
  }
  if (!r || !r.ok) {
    if (r && (r.status === 404 || r.status === 400)) {
      // chart Yahoo mengembalikan 404/400 berisi pesan JSON untuk simbol yang tidak ada
      const t = await r.text().catch(() => '');
      try { return JSON.parse(t); } catch { throw err('Data tidak ditemukan', 404); }
    }
    if (cache && keepStale) { const old = await cache.match(staleKey); if (old) return old.json(); }
    throw err(why, 502);
  }
  const text = await r.text();
  if (cache) {
    const ps = [cache.put(key, new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } }))];
    if (keepStale) ps.push(cache.put(staleKey, new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${STALE_TTL}` } })));
    const p = Promise.all(ps);
    ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
  }
  return JSON.parse(text);
}

function checkSymbol(s) {
  if (!s || !SYM.test(s)) throw err('Simbol tidak valid', 400);
  return s.toUpperCase();
}

export async function chart(symbol, range, interval, ctx, ttl) {
  symbol = checkSymbol(symbol);
  if (!RANGES.has(range)) range = '6mo';
  if (!INTERVALS.has(interval)) interval = '1d';
  const j = await yahoo(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false&events=div%2Csplit`, ctx, ttl || (interval === '1d' || interval === '1wk' ? 30 : TTL));
  const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res) throw err((j && j.chart && j.chart.error && j.chart.error.description) || 'Data tidak ditemukan', 404);
  const m = res.meta || {};
  const q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
  const ts = res.timestamp || [];
  const candles = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    if ([o, h, l, c].some(v => v == null || Number.isNaN(v))) continue;
    candles.push({ time: ts[i], open: o, high: h, low: l, close: c, volume: q.volume?.[i] || 0 });
  }
  return {
    symbol: m.symbol || symbol,
    name: m.longName || m.shortName || symbol,
    currency: m.currency || '',
    exchange: m.fullExchangeName || m.exchangeName || '',
    timezone: m.exchangeTimezoneName || '',
    gmtoffset: m.gmtoffset || 0,
    price: m.regularMarketPrice ?? candles.at(-1)?.close ?? null,
    previousClose: m.chartPreviousClose ?? m.previousClose ?? null,
    regularPrevClose: m.previousClose ?? null,
    marketTime: m.regularMarketTime || null,
    dayHigh: m.regularMarketDayHigh ?? null,
    dayLow: m.regularMarketDayLow ?? null,
    dayVolume: m.regularMarketVolume ?? null,
    high52: m.fiftyTwoWeekHigh ?? null,
    low52: m.fiftyTwoWeekLow ?? null,
    range, interval,
    fetchedAt: Date.now(),
    candles,
    // aksi korporasi historis dari Yahoo (dividen tunai & stock split)
    dividends: Object.values(res.events?.dividends || {}).map(d => ({ date: d.date, amount: d.amount })).sort((a, b) => a.date - b.date),
    splits: Object.values(res.events?.splits || {}).map(d => ({ date: d.date, num: d.numerator, den: d.denominator, ratio: d.splitRatio || `${d.numerator}:${d.denominator}` })).sort((a, b) => a.date - b.date),
  };
}

export async function quotes(symbols, ctx) {
  const list = [...new Set(symbols.map(s => s.trim()).filter(Boolean))].slice(0, MAX_SYMBOLS);
  const out = await Promise.all(list.map(async s => {
    try {
      const d = await chart(s, '5d', '1d', ctx);
      const cs = d.candles;
      const prev = cs.length >= 2 ? cs.at(-2).close : d.regularPrevClose;
      const price = d.price;
      return {
        symbol: d.symbol, name: d.name, currency: d.currency, price, prevClose: prev,
        change: price != null && prev ? price - prev : null,
        changePct: price != null && prev ? (price / prev - 1) * 100 : null,
        marketTime: d.marketTime, spark: cs.map(c => c.close),
        volume: d.dayVolume ?? (cs.length ? cs[cs.length - 1].volume : null),
      };
    } catch (e) {
      return { symbol: s.toUpperCase(), error: e.message };
    }
  }));
  return { fetchedAt: Date.now(), quotes: out };
}

export async function search(q, ctx) {
  q = String(q || '').slice(0, 40);
  if (!q.trim()) return { results: [] };
  const j = await yahoo(`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&listsCount=0`, ctx);
  return {
    results: (j.quotes || []).filter(x => x.symbol).map(x => ({
      symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp || x.exchange || '', type: x.quoteType || '',
    })),
  };
}

export async function bulk(symbols, range, ctx) {
  if (!['3mo', '6mo', '1y', '2y', '5y'].includes(range)) range = '1y';
  const interval = range === '5y' ? '1wk' : '1d';
  const list = [...new Set(symbols.map(s => s.trim()).filter(Boolean))].slice(0, MAX_SYMBOLS);
  const out = await Promise.all(list.map(async s => {
    try {
      const d = await chart(s, range, interval, ctx, 120);
      return {
        symbol: d.symbol, name: d.name, currency: d.currency, price: d.price, high52: d.high52, low52: d.low52,
        t: d.candles.map(c => c.time), c: d.candles.map(c => c.close), v: d.candles.map(c => c.volume),
      };
    } catch (e) {
      return { symbol: s.toUpperCase(), error: e.message };
    }
  }));
  return { fetchedAt: Date.now(), range, interval, items: out };
}

/* ---------- fundamental (quoteSummary butuh cookie + crumb Yahoo) ---------- */
let SESSION = null; // { cookie, crumb, t }

let SESSION_P = null; // permintaan sesi yang sedang berjalan, dipakai bersama oleh panggilan paralel
export function yahooSession(force) {
  if (!force && SESSION && Date.now() - SESSION.t < 3600e3) return Promise.resolve(SESSION);
  if (!SESSION_P) SESSION_P = newSession().finally(() => { SESSION_P = null; });
  return SESSION_P;
}
async function newSession() {
  const r = await fetch('https://fc.yahoo.com/', { headers: { 'user-agent': UA }, redirect: 'manual' });
  const raw = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
  const cookie = raw.map(c => c.split(';')[0]).filter(Boolean).join('; ');
  if (!cookie) throw err('Sesi Yahoo tidak tersedia', 502);
  const c = await fetch(YF + '/v1/test/getcrumb', { headers: { 'user-agent': UA, cookie } });
  const crumb = (await c.text()).trim();
  if (!c.ok || !crumb || crumb.length > 40 || crumb.includes('<')) throw err('Crumb Yahoo tidak tersedia', 502);
  SESSION = { cookie, crumb, t: Date.now() };
  return SESSION;
}

const raw = v => (v && typeof v === 'object' ? (v.raw ?? null) : v ?? null);

export async function profile(symbol, ctx) {
  symbol = checkSymbol(symbol);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`https://getstock.cache/profile2/${encodeURIComponent(symbol)}`);
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  const modules = 'summaryDetail,defaultKeyStatistics,financialData,assetProfile,price,calendarEvents';
  let j;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ses = await yahooSession(attempt > 0);
    const r = await fetch(`${YF}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}&crumb=${encodeURIComponent(ses.crumb)}`,
      { headers: { 'user-agent': UA, cookie: ses.cookie, accept: 'application/json' } });
    if (r.status === 401 || r.status === 403) { SESSION = null; continue; }
    if (r.status === 404) throw err('Data fundamental tidak ditemukan', 404);
    if (!r.ok) throw err(`Yahoo ${r.status}`, 502);
    j = await r.json();
    break;
  }
  const res = j && j.quoteSummary && j.quoteSummary.result && j.quoteSummary.result[0];
  if (!res) throw err('Data fundamental belum tersedia', 502);
  const ce = res.calendarEvents || {}, sd = res.summaryDetail || {}, ks = res.defaultKeyStatistics || {}, fd = res.financialData || {}, ap = res.assetProfile || {}, pr = res.price || {};
  const data = {
    symbol, name: pr.longName || pr.shortName || symbol, currency: pr.currency || sd.currency || '',
    sector: ap.sector || '', industry: ap.industry || '', website: ap.website || '', employees: ap.fullTimeEmployees ?? null,
    summary: ap.longBusinessSummary || '',
    marketCap: raw(sd.marketCap) ?? raw(pr.marketCap), pe: raw(sd.trailingPE), forwardPe: raw(sd.forwardPE),
    pbv: raw(ks.priceToBook), eps: raw(ks.trailingEps), bookValue: raw(ks.bookValue), shares: raw(ks.sharesOutstanding),
    dividendYield: raw(sd.dividendYield) ?? raw(sd.trailingAnnualDividendYield), payoutRatio: raw(sd.payoutRatio), beta: raw(sd.beta),
    roe: raw(fd.returnOnEquity), roa: raw(fd.returnOnAssets), der: raw(fd.debtToEquity), npm: raw(fd.profitMargins),
    revenue: raw(fd.totalRevenue), revenueGrowth: raw(fd.revenueGrowth), earningsGrowth: raw(fd.earningsGrowth),
    avgVolume: raw(sd.averageVolume),
    // jadwal mendatang (detik Unix): tanggal ex-dividen, pembayaran dividen, dan rilis laporan keuangan
    exDividendDate: raw(ce.exDividendDate) ?? raw(sd.exDividendDate), dividendDate: raw(ce.dividendDate),
    dividendRate: raw(sd.dividendRate) ?? raw(sd.trailingAnnualDividendRate),
    earningsDates: ((ce.earnings && ce.earnings.earningsDate) || []).map(raw).filter(Boolean),
    fetchedAt: Date.now(),
  };
  if (cache) {
    const p = cache.put(key, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=21600' } }));
    ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
  }
  return data;
}

// Data fundamental ringkas untuk banyak saham sekaligus (untuk screener). Maks. 10 simbol per permintaan.
const FUND_KEYS = ['marketCap', 'pe', 'forwardPe', 'pbv', 'eps', 'dividendYield', 'payoutRatio', 'beta', 'roe', 'roa', 'der', 'npm', 'revenueGrowth', 'earningsGrowth'];
export async function fundamentals(symbols, ctx) {
  const list = [...new Set(symbols.map(s => s.trim()).filter(Boolean))].slice(0, MAX_SYMBOLS);
  if (!list.length) throw err('Simbol kosong', 400);
  const items = await Promise.all(list.map(async s => {
    try {
      const d = await profile(s, ctx);
      const o = { symbol: d.symbol };
      FUND_KEYS.forEach(k => { o[k] = d[k] ?? null; });
      return o;
    } catch (e) { return { symbol: s.toUpperCase(), error: e.message }; }
  }));
  return { items };
}

export async function handleGetStock(request, url, ctx) {
  const send = (data, status = 200) => new Response(JSON.stringify(data), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
  if (request.method !== 'GET') return send({ error: 'Metode tidak diizinkan.' }, 405);
  const p = url.searchParams;
  try {
    switch (url.pathname) {
      case '/api/getstock/chart': return send(await chart(p.get('symbol'), p.get('range'), p.get('interval'), ctx));
      case '/api/getstock/quote': return send(await quotes((p.get('symbols') || '').split(','), ctx));
      case '/api/getstock/search': return send(await search(p.get('q'), ctx));
      case '/api/getstock/bulk': return send(await bulk((p.get('symbols') || '').split(','), p.get('range'), ctx));
      case '/api/getstock/profile': return send(await profile(p.get('symbol'), ctx));
      case '/api/getstock/fundamentals': return send(await fundamentals((p.get('symbols') || '').split(','), ctx));
      case '/api/getstock/events': return send(await corpEvents((p.get('symbols') || '').split(','), ctx));
      case '/api/getstock/financials': return send(await financials(p.get('symbol'), ctx));
      case '/api/getstock/news': return send(await news(p.get('symbol'), p.get('name'), ctx));
      default: return send({ error: 'Tidak ditemukan.' }, 404);
    }
  } catch (e) {
    if (!e.status) console.log('getstock error', e && e.stack);
    return send({ error: e.status ? e.message : 'Terjadi kesalahan saat mengambil data.' }, e.status || 500);
  }
}
