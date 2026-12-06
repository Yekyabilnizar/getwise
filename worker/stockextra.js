/**
 * GetStock – data tambahan: kalender aksi korporasi dan berita + sentimen.
 * Dipanggil dari handleGetStock (worker/getstock.js).
 */
import { chart, profile, yahoo, err, SYM, UA } from './getstock.js';

const EV_MAX = 4; // tiap simbol memakai ±10 subrequest saat cache kosong; batas Workers gratis 50
const cacheOf = () => (typeof caches !== 'undefined' ? caches.default : null);
async function cached(keyUrl, ttl, ctx, make) {
  const cache = cacheOf(), key = new Request(keyUrl);
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  const data = await make();
  if (typeof ttl === 'function') ttl = ttl(data);
  if (cache) {
    const p = cache.put(key, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } }));
    ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
  }
  return data;
}

/* ---------- aksi korporasi ---------- */
export async function corpEvents(symbols, ctx) {
  const list = [...new Set(symbols.map(s => s.trim().toUpperCase()).filter(s => SYM.test(s)))].slice(0, EV_MAX);
  if (!list.length) throw err('Simbol kosong', 400);
  const items = await Promise.all(list.map(s => cached(`https://getstock.cache/events1/${encodeURIComponent(s)}`, 21600, ctx, async () => {
    const [c, p] = await Promise.all([
      chart(s, '5y', '1mo', ctx, 21600).catch(() => null),
      profile(s, ctx).catch(() => null),
    ]);
    if (!c && !p) return { symbol: s, error: 'Data tidak tersedia' };
    return {
      symbol: s, name: (p && p.name) || (c && c.name) || s, currency: (c && c.currency) || (p && p.currency) || '',
      price: c ? c.price : null,
      dividends: c ? c.dividends : [], splits: c ? c.splits : [],
      exDividendDate: p ? p.exDividendDate : null, dividendDate: p ? p.dividendDate : null, dividendRate: p ? p.dividendRate : null,
      earningsDates: p ? p.earningsDates || [] : [],
    };
  }).catch(e => ({ symbol: s, error: e.message }))));
  return { fetchedAt: Date.now(), items };
}

/* ---------- berita & sentimen ---------- */
// Kamus kata sederhana (Indonesia + Inggris). Skor judul = jumlah kata positif - negatif.
const POS = ['naik', 'menguat', 'melonjak', 'melesat', 'meroket', 'untung', 'laba', 'cuan', 'tumbuh', 'pertumbuhan', 'rekor', 'tertinggi', 'positif', 'optimis', 'optimistis', 'dividen', 'ekspansi', 'akuisisi', 'borong', 'rebound', 'pulih', 'surplus', 'kinclong', 'moncer', 'apik', 'solid', 'kuat', 'lonjakan', 'buyback', 'upgrade', 'bullish',
  'rise', 'rises', 'rising', 'gain', 'gains', 'jump', 'jumps', 'surge', 'surges', 'soar', 'soars', 'rally', 'rallies', 'record', 'beat', 'beats', 'profit', 'growth', 'strong', 'upgrade', 'upgraded', 'outperform', 'buy', 'bullish', 'boost', 'boosts', 'higher', 'tops', 'raises', 'expands', 'wins'];
const NEG = ['turun', 'melemah', 'anjlok', 'ambles', 'ambruk', 'merosot', 'jatuh', 'rugi', 'kerugian', 'negatif', 'pesimis', 'tertekan', 'koreksi', 'longsor', 'lesu', 'gagal', 'utang', 'gugatan', 'denda', 'suspensi', 'suspend', 'pailit', 'phk', 'defisit', 'downgrade', 'bearish', 'terendah', 'arb', 'skandal', 'korupsi', 'tersangka', 'anjloknya',
  'fall', 'falls', 'falling', 'drop', 'drops', 'plunge', 'plunges', 'slump', 'slumps', 'tumble', 'tumbles', 'loss', 'losses', 'miss', 'misses', 'weak', 'downgrade', 'downgraded', 'sell', 'bearish', 'lawsuit', 'probe', 'cut', 'cuts', 'lower', 'decline', 'declines', 'warning', 'layoffs', 'fraud', 'crash'];
const POS_SET = new Set(POS), NEG_SET = new Set(NEG);
export function sentiment(text) {
  const words = String(text || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);
  let pos = 0, neg = 0;
  words.forEach((w, i) => {
    const not = i > 0 && ['tidak', 'tak', 'belum', 'not', 'no', 'without', 'gagal'].includes(words[i - 1]);
    if (POS_SET.has(w)) not ? neg++ : pos++;
    else if (NEG_SET.has(w)) not ? pos++ : neg++;
  });
  const score = pos - neg;
  return { score, tone: score > 0 ? 'positif' : score < 0 ? 'negatif' : 'netral' };
}
const decode = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/<[^>]+>/g, '').trim();
export function parseRss(xml) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const g = tag => { const r = m[1].match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return r ? decode(r[1]) : ''; };
    let title = g('title'); const source = g('source') || g('News:Source');
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    let link = g('link');
    // Bing News membungkus tautan dengan bing.com/news/apiclick.aspx?...&url=<tautan asli>
    try { const u = new URL(link); if (/(^|\.)bing\.com$/.test(u.hostname) && u.searchParams.get('url')) link = u.searchParams.get('url'); } catch { /* biarkan */ }
    return { title, link, time: Math.floor((Date.parse(g('pubDate')) || 0) / 1000), publisher: source };
  }).filter(x => x.title && /^https?:\/\//.test(x.link));
}
export async function news(symbol, name, ctx) {
  symbol = String(symbol || '').trim().toUpperCase();
  if (!SYM.test(symbol)) throw err('Simbol tidak valid', 400);
  name = String(name || '').replace(/[^\p{L}\p{N} .&-]/gu, '').replace(/\b(PT|Tbk|Inc|Corp|Corporation|Ltd)\b\.?/gi, '').trim().slice(0, 60);
  // hasil kosong (Google/Yahoo sedang menolak) hanya disimpan 2 menit supaya cepat dicoba lagi
  return cached(`https://getstock.cache/news3/${encodeURIComponent(symbol)}`, d => (d.items.length ? 900 : 120), ctx, async () => {
    const id = symbol.endsWith('.JK'), code = symbol.replace(/\.JK$/, '').replace(/^\^/, '');
    const word = id ? 'saham' : 'stock', src = { google: 0, bing: 0, yahoo: 0, googleStatus: null, bingStatus: null };
    const rss = async (kind, url) => {
      try {
        const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, text/xml' } });
        src[kind + 'Status'] = r.status;
        return r.ok ? parseRss(await r.text()) : null; // null = sumber menolak (mis. 503), [] = memang kosong
      } catch { src[kind + 'Status'] = 'error'; return null; }
    };
    const google = q => rss('google', `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:30d')}&hl=${id ? 'id&gl=ID&ceid=ID:id' : 'en-US&gl=US&ceid=US:en'}`);
    const bing = q => rss('bing', `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&${id ? 'setlang=id&cc=ID' : 'setlang=en-US&cc=US'}`);
    const googleNews = async () => {
      let g = await google(`${code} ${word}${name ? ' OR "' + name + '"' : ''}`);
      // kueri gabungan kadang kosong: coba sekali lagi dengan nama perusahaan (tidak diulang bila Google menolak)
      if (g && !g.length && name) g = await google(`"${name}"`);
      // Google sering menolak IP Cloudflare (503): pakai Bing News sebagai cadangan
      if (!g || !g.length) {
        const cutoff = Date.now() / 1000 - 30 * 86400;
        const b = ((await bing(`${code} ${word}`)) || []).filter(x => x.time >= cutoff);
        src.bing = b.length;
        return b;
      }
      src.google = g.length;
      return g;
    };
    const [g, y] = await Promise.all([
      googleNews(),
      yahoo(`/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=0&newsCount=10&listsCount=0`, ctx, 900)
        .then(j => (j.news || []).map(n => ({ title: n.title, link: n.link, time: n.providerPublishTime || 0, publisher: n.publisher || '' }))).catch(() => []),
    ]);
    src.yahoo = y.length;
    const seen = new Set(), items = [];
    [...g, ...y].sort((a, b) => b.time - a.time).forEach(n => {
      const k = n.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
      if (!k || seen.has(k)) return; seen.add(k);
      items.push({ ...n, ...sentiment(n.title) });
    });
    const top = items.slice(0, 20);
    const sum = top.reduce((a, n) => ({ pos: a.pos + (n.score > 0), neg: a.neg + (n.score < 0), neu: a.neu + (n.score === 0) }), { pos: 0, neg: 0, neu: 0 });
    return { symbol, fetchedAt: Date.now(), items: top, summary: sum, sources: src };
  });
}
