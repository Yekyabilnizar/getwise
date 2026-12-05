/**
 * GetStock – API data saham untuk halaman /getstock/.
 * Meneruskan data Yahoo Finance dari sisi server (browser tidak bisa memanggil Yahoo langsung karena CORS),
 * membersihkannya, dan menyimpannya di cache Cloudflare selama beberapa detik.
 *
 *   GET /api/getstock/chart?symbol=BBCA.JK&range=6mo&interval=1d
 *   GET /api/getstock/quote?symbols=BBCA.JK,TLKM.JK,AAPL
 *   GET /api/getstock/search?q=telkom
 */
const YF = 'https://query1.finance.yahoo.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const TTL = 10; // detik
const RANGES = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max']);
const INTERVALS = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo']);
const SYM = /^[A-Za-z0-9.^=\-]{1,20}$/;

const err = (message, status) => Object.assign(new Error(message), { status });

async function yahoo(path, ctx) {
  const url = YF + path;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(url);
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit.json();
  }
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (!r.ok) throw err(`Yahoo ${r.status}`, r.status === 404 ? 404 : 502);
  const text = await r.text();
  if (cache) {
    const res = new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${TTL}` } });
    const p = cache.put(key, res);
    ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
  }
  return JSON.parse(text);
}

function checkSymbol(s) {
  if (!s || !SYM.test(s)) throw err('Simbol tidak valid', 400);
  return s.toUpperCase();
}

export async function chart(symbol, range, interval, ctx) {
  symbol = checkSymbol(symbol);
  if (!RANGES.has(range)) range = '6mo';
  if (!INTERVALS.has(interval)) interval = '1d';
  const j = await yahoo(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false&events=div%2Csplit`, ctx);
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
  };
}

export async function quotes(symbols, ctx) {
  const list = [...new Set(symbols.map(s => s.trim()).filter(Boolean))].slice(0, 30);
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
      default: return send({ error: 'Tidak ditemukan.' }, 404);
    }
  } catch (e) {
    if (!e.status) console.log('getstock error', e && e.stack);
    return send({ error: e.status ? e.message : 'Terjadi kesalahan saat mengambil data.' }, e.status || 500);
  }
}
