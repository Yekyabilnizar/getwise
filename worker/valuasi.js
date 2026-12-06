/**
 * GetStock – data laporan keuangan tahunan untuk menu "Valuasi & keuangan".
 *
 *   GET /api/getstock/financials?symbol=BBCA.JK
 *
 * Sumber: Yahoo Finance fundamentals-timeseries (laporan tahunan ±4–5 tahun terakhir), ditambah
 * harga bulanan 10 tahun (untuk PER/PBV historis) dan profil (sektor, EPS TTM). Di-cache 12 jam.
 * Bila laporan memakai mata uang lain dari harga saham (mis. emiten IDX yang melapor dalam USD),
 * kurs ikut dikirim (`fx`) supaya angka per saham bisa dikonversi di browser.
 * Dipanggil dari handleGetStock (worker/getstock.js). Rumus valuasi ada di src/getstock/valuasi-calc.js.
 */
import { chart, profile, yahooSession, err, SYM, UA } from './getstock.js';

const YF = 'https://query1.finance.yahoo.com';
const TTL = 43200; // 12 jam: laporan keuangan jarang berubah

// nama field Yahoo (tanpa awalan "annual") -> nama pendek di respons
export const FIELDS = {
  TotalRevenue: 'revenue', GrossProfit: 'grossProfit', OperatingIncome: 'operatingIncome',
  NetIncomeCommonStockholders: 'netIncome', NetIncome: 'netIncomeAll',
  StockholdersEquity: 'equity', TotalAssets: 'assets', TotalDebt: 'debt', LongTermDebt: 'ltDebt',
  CurrentAssets: 'currentAssets', CurrentLiabilities: 'currentLiabilities',
  OperatingCashFlow: 'cfo', CapitalExpenditure: 'capex', FreeCashFlow: 'fcf',
  OrdinarySharesNumber: 'shares', ShareIssued: 'sharesIssued', DilutedAverageShares: 'avgShares',
  DilutedEPS: 'eps', CashAndCashEquivalents: 'cash',
};

/** Ubah respons timeseries Yahoo menjadi daftar tahun (lama -> baru). */
export function parseTimeseries(j) {
  const res = (j && j.timeseries && j.timeseries.result) || [];
  const byDate = new Map();
  let currency = '';
  for (const r of res) {
    const type = r && r.meta && r.meta.type && r.meta.type[0];
    if (!type || !type.startsWith('annual')) continue;
    const key = FIELDS[type.slice(6)];
    if (!key) continue;
    for (const x of r[type] || []) {
      if (!x || !x.asOfDate || !x.reportedValue || x.reportedValue.raw == null) continue;
      if (!byDate.has(x.asOfDate)) byDate.set(x.asOfDate, { date: x.asOfDate });
      byDate.get(x.asOfDate)[key] = x.reportedValue.raw;
      if (!currency && x.currencyCode) currency = x.currencyCode;
    }
  }
  const years = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map(y => {
    if (y.netIncome == null && y.netIncomeAll != null) y.netIncome = y.netIncomeAll;
    delete y.netIncomeAll;
    if (y.shares == null) y.shares = y.sharesIssued ?? y.avgShares ?? null;
    delete y.sharesIssued;
    if (y.fcf == null && y.cfo != null && y.capex != null) y.fcf = y.cfo + y.capex; // capex Yahoo bertanda negatif
    return y;
  });
  // buang tahun yang hampir kosong (Yahoo kadang mengirim tanggal tanpa data inti)
  return { currency, years: years.filter(y => y.revenue != null || y.netIncome != null || y.equity != null).slice(-6) };
}

async function timeseries(symbol) {
  const types = Object.keys(FIELDS).map(k => 'annual' + k).join(',');
  const p2 = Math.floor(Date.now() / 1000) + 86400;
  const path = `/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?symbol=${encodeURIComponent(symbol)}&type=${types}&merge=false&padTimeSeries=true&period1=1262304000&period2=${p2}&lang=en-US&region=US`;
  // biasanya tanpa crumb; bila Yahoo meminta, ulangi dengan cookie + crumb (sama seperti /profile)
  for (let attempt = 0; attempt < 3; attempt++) {
    const ses = attempt ? await yahooSession(attempt > 1) : null;
    const url = YF + path + (ses ? `&crumb=${encodeURIComponent(ses.crumb)}` : '');
    let r;
    try { r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json', ...(ses ? { cookie: ses.cookie } : {}) } }); } catch { continue; }
    if (r.status === 401 || r.status === 403 || r.status === 429) continue;
    if (r.status === 404) throw err('Laporan keuangan tidak ditemukan', 404);
    if (!r.ok) throw err(`Yahoo ${r.status}`, 502);
    return r.json();
  }
  throw err('Yahoo sedang menolak permintaan laporan keuangan, coba lagi sebentar', 502);
}

export async function financials(symbol, ctx) {
  symbol = String(symbol || '').trim().toUpperCase();
  if (!SYM.test(symbol) || symbol.startsWith('^')) throw err('Simbol tidak valid (indeks tidak punya laporan keuangan)', 400);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`https://getstock.cache/financials1/${encodeURIComponent(symbol)}`);
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }

  const [ts, px, prof] = await Promise.all([
    timeseries(symbol),
    chart(symbol, '10y', '1mo', ctx, TTL).catch(() => null),
    profile(symbol, ctx).catch(() => null),
  ]);
  const { currency, years } = parseTimeseries(ts);
  if (!years.length) throw err('Laporan keuangan tahunan belum tersedia untuk saham ini', 404);
  const priceCurrency = (px && px.currency) || (prof && prof.currency) || currency;
  let fx = 1;
  if (currency && priceCurrency && currency !== priceCurrency) {
    const f = await chart(`${currency}${priceCurrency}=X`, '5d', '1d', ctx, 3600).catch(() => null);
    fx = f && f.price ? f.price : null; // null = kurs tidak tersedia; nilai per saham tidak dikonversi
  }
  const data = {
    symbol, name: (prof && prof.name) || (px && px.name) || symbol,
    currency, priceCurrency, fx,
    price: px ? px.price : null,
    sector: (prof && prof.sector) || '', industry: (prof && prof.industry) || '',
    ttm: prof ? { pe: prof.pe, pbv: prof.pbv, eps: prof.eps, bookValue: prof.bookValue, shares: prof.shares, marketCap: prof.marketCap } : null,
    years,
    prices: px ? px.candles.map(c => [c.time, c.close]) : [],
    splits: px ? px.splits : [],
    fetchedAt: Date.now(),
  };
  if (cache) {
    const p = cache.put(key, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${TTL}` } }));
    ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
  }
  return data;
}
