// Uji cek kesehatan GetStock (worker/cek.js) dan perbaikan bentuk data Yahoo asli:
//  - candle "langsung" ganda di grafik mingguan/bulanan digabung (worker/getstock.js mergeSamePeriod)
//  - PBV/nilai buku/pendapatan emiten yang melapor dalam USD dikonversi ke mata uang harga (profile)
// Semua panggilan ke Yahoo diganti tiruan yang bentuknya meniru respons asli.
// Jalankan: node tests/cek.test.mjs
import assert from 'node:assert';
const DAY = 86400, NOW = Math.floor(Date.UTC(2026, 11, 4, 3, 0) / 1000);
const R = { '1d': 1, '5d': 5, '1mo': 31, '3mo': 92, '6mo': 183, '1y': 365, '2y': 730, '5y': 1826, '10y': 3652, 'max': 9000 };
function series(sym, range, interval) {
  const off = sym === 'AAPL' || sym === '^GSPC' ? -18000 : 25200;
  const n = R[range];
  let ts = [];
  if (interval === '5m') { for (let i = 0; i < 50; i++) ts.push(NOW - 3 * 3600 + i * 300); }
  else if (interval === '1d') { for (let d = n; d >= 0; d--) { const t = NOW - d * DAY; const wd = new Date((t + off) * 1000).getUTCDay(); if (wd && wd < 6) ts.push(t - (t % DAY) + 2 * 3600); } }
  else if (interval === '1wk') { let t = NOW - n * DAY; t -= ((Math.floor((t + off) / DAY) + 3) % 7) * DAY; t = t - ((t + off) % DAY); for (; t < NOW; t += 7 * DAY) ts.push(t); ts.push(NOW + 100); }
  else if (interval === '1mo') { const d = new Date(NOW * 1000); for (let k = Math.min(n / 30, 200) | 0; k >= 0; k--) ts.push(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1) / 1000 - off); ts.push(NOW + 100); }
  if (sym === 'BARU.JK') ts = ts.slice(-3);
  let p = sym.startsWith('^') ? 7000 : 1000;
  const o = [], h = [], l = [], c = [], v = [];
  ts.forEach((t, i) => { const q = p; p *= 1 + Math.sin(i * 0.7 + sym.length) * 0.02 + 0.0004; o.push(q); c.push(p); h.push(Math.max(q, p) * 1.01); l.push(Math.min(q, p) * 0.99); v.push(i === 3 ? null : 1e6); });
  // nilai null di tengah seperti Yahoo
  if (c.length > 10) { o[5] = h[5] = l[5] = c[5] = null; }
  return { chart: { result: [{ meta: { symbol: sym, currency: sym === 'AAPL' || sym === '^GSPC' ? 'USD' : 'IDR', gmtoffset: off, regularMarketPrice: p, chartPreviousClose: p * 0.99, longName: sym + ' Tbk', regularMarketTime: NOW }, timestamp: ts, indicators: { quote: [{ open: o, high: h, low: l, close: c, volume: v }] }, events: { dividends: { [NOW - 100 * DAY]: { date: NOW - 100 * DAY, amount: 25 } } } }], error: null } };
}
const rv = x => ({ raw: x, fmt: String(x) });
function summary(sym) {
  const usd = sym === 'ADRO.JK';
  return { quoteSummary: { result: [{
    price: { longName: sym + ' Tbk', currency: 'IDR', regularMarketPrice: rv(2600) },
    summaryDetail: { marketCap: rv(7e13), trailingPE: rv(6.5), dividendYield: rv(0.09) },
    defaultKeyStatistics: { priceToBook: rv(usd ? 14857 : 2.6), bookValue: rv(usd ? 0.175 : 1000), trailingEps: rv(396), sharesOutstanding: rv(2.8e10) },
    financialData: { financialCurrency: usd ? 'USD' : 'IDR', returnOnEquity: rv(0.14), totalRevenue: rv(usd ? 2.4e9 : 1e14) },
    assetProfile: { sector: 'Energy', industry: 'Thermal Coal' }, calendarEvents: { earnings: { earningsDate: [rv(NOW + 30 * DAY)] } },
  }], error: null } };
}
function timeseries(sym) {
  const usd = sym === 'ADRO.JK', k = usd ? 1 : 16000, cur = usd ? 'USD' : 'IDR';
  const mk = (f, vals) => ({ meta: { symbol: [sym], type: ['annual' + f] }, ['annual' + f]: [null, ...vals.map((x, i) => ({ asOfDate: `${2022 + i}-12-31`, currencyCode: cur, reportedValue: { raw: x * k } }))] });
  return { timeseries: { result: [
    mk('TotalRevenue', [8e9, 2e9, 2e9, 1.9e9]), mk('NetIncomeCommonStockholders', [2.5e9, 1.6e9, 1.4e9, 0.45e9]), mk('StockholdersEquity', [6e9, 6.7e9, 4.9e9, 4.5e9]),
    mk('TotalAssets', [10e9, 10e9, 9e9, 9e9]), mk('OrdinarySharesNumber', [31e9 / k, 30e9 / k, 29e9 / k, 28.8e9 / k]), mk('OperatingCashFlow', [3e9, 1e9, 1.2e9, 0.5e9]),
    mk('CapitalExpenditure', [-0.3e9, -0.4e9, -0.1e9, -0.7e9]), mk('CurrentAssets', [3e9, 3e9, 2e9, 2e9]), mk('CurrentLiabilities', [1e9, 1e9, 1e9, 1e9]), mk('LongTermDebt', [1e9, 1e9, 1e9, 1e9]), mk('GrossProfit', [3e9, 1e9, 1e9, 0.8e9]),
    { meta: { symbol: [sym], type: ['annualFreeCashFlow'] } },
  ] } };
}
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (u, init) => {
  u = new URL(typeof u === 'string' ? u : u.url);
  if (u.hostname === 'fc.yahoo.com') return new Response('', { status: 404, headers: { 'set-cookie': 'A3=abc; Path=/' } });
  if (u.pathname === '/v1/test/getcrumb') return new Response('crumb123');
  let m;
  if ((m = u.pathname.match(/^\/v8\/finance\/chart\/(.+)$/))) {
    const s = decodeURIComponent(m[1]);
    if (s === 'XXXX.JK') return J({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }, 404);
    if (s === 'USDIDR=X') { const d = series(s, '5d', '1d'); d.chart.result[0].meta.regularMarketPrice = 16500; return J(d); }
    return J(series(s, u.searchParams.get('range'), u.searchParams.get('interval')));
  }
  if ((m = u.pathname.match(/^\/v10\/finance\/quoteSummary\/(.+)$/))) return J(summary(decodeURIComponent(m[1])));
  if ((m = u.pathname.match(/finance\/timeseries\/(.+)$/))) return J(timeseries(decodeURIComponent(m[1])));
  if (u.pathname === '/v1/finance/search') return J({ quotes: [{ symbol: 'TLKM.JK', longname: 'Telkom' }], news: [{ title: 'Laba Telkom naik', link: 'https://x.com/a', providerPublishTime: NOW, publisher: 'X' }] });
  if (u.hostname === 'news.google.com') return new Response('<rss><channel><item><title>BBCA melonjak - Kontan</title><link>https://k.co/1</link><pubDate>Fri, 04 Dec 2026 01:00:00 GMT</pubDate><source url="x">Kontan</source></item></channel></rss>');
  return new Response('no', { status: 500 });
};

const { mergeSamePeriod, periodKey, profile } = await import('../worker/getstock.js');
const { cekApi } = await import('../worker/cek.js');

// angka asli dari stock.getcomput.com (Des 2026): ^JKSE bulanan 1 Des + 4 Des, AAPL mingguan Senin 30 Nov + 4 Des
const c = (time, close) => ({ time, open: close, high: close + 1, low: close - 1, close, volume: 10 });
let m = mergeSamePeriod([c(1793466000, 5394), c(1796058000, 5400), c(1796374806, 5410)], '1mo', 25200);
assert.deepStrictEqual(m.map(x => x.time), [1793466000, 1796058000]);
assert.strictEqual(m[1].close, 5410); assert.strictEqual(m[1].open, 5400); assert.strictEqual(m[1].high, 5411);
let w = mergeSamePeriod([c(1795410000, 358), c(1796014800, 345), c(1796418001, 346)], '1wk', -18000);
assert.deepStrictEqual(w.map(x => x.time), [1795410000, 1796014800]);
assert.strictEqual(periodKey(1796014800, '1wk', -18000), periodKey(1796014800 + 6 * DAY, '1wk', -18000), 'Senin–Minggu satu minggu');
assert.notStrictEqual(periodKey(1796014800, '1wk', -18000), periodKey(1796014800 + 7 * DAY, '1wk', -18000));
const d = [c(1796263200, 1), c(1796349600, 2)];
assert.strictEqual(mergeSamePeriod(d.slice(), '1d', 25200).length, 2, 'hari berbeda tidak digabung');
assert.strictEqual(mergeSamePeriod([c(1, 1), c(2, 2)], '5m').length, 2, 'intraday tidak disentuh');

// ADRO.JK: harga IDR, laporan USD → PBV Yahoo 14857 harus jadi ±0.9
const pr = await profile('ADRO.JK');
assert.strictEqual(pr.financialCurrency, 'USD'); assert.strictEqual(pr.fx, 16500);
assert.ok(Math.abs(pr.pbv - 2600 / (0.175 * 16500)) < 1e-9, `PBV ${pr.pbv}`);
assert.strictEqual(pr.revenue, 2.4e9 * 16500);
const bb = await profile('BBCA.JK');
assert.strictEqual(bb.pbv, 2.6); assert.strictEqual(bb.fx, 1);

// semua bagian cek berjalan tanpa gagal untuk saham normal
const run = async q => (await cekApi(new URLSearchParams(q))).checks;
const fails = [];
for (const q of ['part=pasar', 'part=banyak', 'part=saring', ...['BBCA.JK', 'ADRO.JK', 'AAPL', '^JKSE'].flatMap(s => ['harga', 'fundamental', 'lain'].map(p => `part=${p}&symbol=${encodeURIComponent(s)}`))]) {
  const ch = await run(q);
  assert.ok(ch.length, q);
  ch.filter(x => x.status === 'fail').forEach(x => fails.push(`${q} ${x.name}: ${x.detail}`));
}
assert.deepStrictEqual(fails, []);
const adro = await run('part=fundamental&symbol=ADRO.JK');
assert.ok(adro.every(x => x.status === 'ok'), JSON.stringify(adro));
// simbol yang tidak ada → gagal dengan pesan Yahoo, bukan crash
const bad = await run('part=harga&symbol=XXXX.JK');
assert.ok(bad.every(x => x.status === 'fail') && /No data found/.test(bad[0].detail));
// data terlalu pendek (saham baru IPO) → gagal yang jelas
assert.match((await run('part=harga&symbol=BARU.JK'))[0].detail, /hanya 3 candle/);
await assert.rejects(() => cekApi(new URLSearchParams('part=apa')), /part harus/);
// berita: kueri gabungan kosong → dicoba lagi dengan kueri sederhana; sumber ikut dilaporkan
const { news } = await import('../worker/stockextra.js');
const realFetch = globalThis.fetch, gq = [];
globalThis.fetch = async (u, init) => {
  const url = new URL(typeof u === 'string' ? u : u.url);
  if (url.hostname === 'news.google.com') {
    const q = url.searchParams.get('q'); gq.push(q);
    if (q.includes(' OR ')) return new Response('<rss><channel></channel></rss>');
    return new Response('<rss><channel><item><title>Alamtri bagikan dividen - Kontan</title><link>https://k.co/2</link><pubDate>Fri, 04 Dec 2026 01:00:00 GMT</pubDate><source url="x">Kontan</source></item></channel></rss>');
  }
  if (url.pathname === '/v1/finance/search') return J({ quotes: [], news: [] });
  return realFetch(u, init);
};
const nw = await news('ADRO.JK', 'PT Alamtri Resources Indonesia Tbk');
assert.strictEqual(gq.length, 2, gq.join(' | '));
assert.strictEqual(gq[1], '"Alamtri Resources Indonesia" when:30d');
assert.strictEqual(nw.items.length, 1); assert.strictEqual(nw.items[0].tone, 'positif');
assert.deepStrictEqual(nw.sources, { google: 1, bing: 0, yahoo: 0, googleStatus: 200, bingStatus: null });
// Google menolak (503) → tidak diulang ke Google, langsung Bing News; tautan apiclick Bing dibuka ke tautan asli
gq.length = 0;
const bingRss = `<rss><channel><item><title>Saham TLKM menguat</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=1&amp;url=https%3a%2f%2fwww.viva.co.id%2fberita%2f1&amp;c=1&amp;mkt=id-id</link><pubDate>${new Date().toUTCString()}</pubDate><News:Source>Viva.co.id</News:Source></item>
<item><title>Berita lama</title><link>https://x.co/old</link><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate></item></channel></rss>`;
globalThis.fetch = async (u, init) => {
  const url = new URL(typeof u === 'string' ? u : u.url);
  if (url.hostname === 'news.google.com') { gq.push(url.searchParams.get('q')); return new Response('Service Unavailable', { status: 503 }); }
  if (url.hostname === 'www.bing.com') return new Response(bingRss);
  if (url.pathname === '/v1/finance/search') return J({ quotes: [], news: [] });
  return realFetch(u, init);
};
const nb = await news('TLKM.JK', 'Telkom Indonesia');
assert.strictEqual(gq.length, 1, 'Google yang menolak tidak diulang');
assert.strictEqual(nb.items.length, 1, 'berita > 30 hari dibuang');
assert.strictEqual(nb.items[0].link, 'https://www.viva.co.id/berita/1');
assert.strictEqual(nb.items[0].publisher, 'Viva.co.id');
assert.strictEqual(nb.items[0].tone, 'positif');
assert.deepStrictEqual(nb.sources, { google: 0, bing: 1, yahoo: 0, googleStatus: 503, bingStatus: 200 });
globalThis.fetch = realFetch;

console.log('cek.test.mjs: semua uji lolos');
