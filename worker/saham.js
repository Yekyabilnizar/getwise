/**
 * GetStock – halaman SEO per saham di stock.getcomput.com
 *   /saham/            daftar semua saham (per pasar dan sektor)
 *   /saham/BBCA        ringkasan harga, teknikal, fundamental, dan profil (dirender di server)
 * Daftar saham dibaca dari aset /getstock/symbols.json (dibuat oleh src/build.py dari features.js).
 * HTML disimpan di cache Cloudflare 15 menit supaya hemat panggilan ke Yahoo Finance.
 */
import { chart, profile } from './getstock.js';

const PAGE_TTL = 900;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// symbols.json hanya berubah saat deploy: simpan di memori isolate 10 menit supaya tidak dibaca & di-parse
// ulang di setiap permintaan Screener/Beranda/halaman saham dan setiap putaran cron (hemat CPU)
let SYMS = null, SYMS_AT = 0;
export async function symbolList(env, url) {
  if (SYMS && Date.now() - SYMS_AT < 600e3) return SYMS;
  try {
    const r = await env.ASSETS.fetch(new Request(new URL('/getstock/symbols.json', url)));
    if (!r.ok) return SYMS || [];
    SYMS = await r.json(); SYMS_AT = Date.now();
    return SYMS;
  } catch { return SYMS || []; }
}

const nf = (d) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d });
function money(v, cur) {
  if (v == null || !Number.isFinite(v)) return '–';
  return cur === 'IDR' ? 'Rp' + nf(0).format(v) : (cur === 'USD' ? '$' : '') + nf(2).format(v);
}
function big(v, cur) {
  if (v == null || !Number.isFinite(v)) return '–';
  const p = cur === 'IDR' ? 'Rp' : cur === 'USD' ? '$' : '';
  const units = cur === 'IDR' ? [[1e12, ' T'], [1e9, ' M'], [1e6, ' jt']] : [[1e12, ' T'], [1e9, ' B'], [1e6, ' M']];
  for (const [n, u] of units) if (Math.abs(v) >= n) return p + nf(2).format(v / n) + u;
  return p + nf(0).format(v);
}
const pct = (v, mult = 1) => (v == null || !Number.isFinite(v) ? '–' : (v * mult > 0 ? '+' : '') + nf(2).format(v * mult) + '%');
const cpct = (v) => (v == null || !Number.isFinite(v) ? '–' : `<span class="${v >= 0 ? 'up' : 'dn'}">${pct(v, 100)}</span>`);
const num = (v, d = 2) => (v == null || !Number.isFinite(v) ? '–' : nf(d).format(v));

function sma(c, n) { if (c.length < n) return null; let s = 0; for (let i = c.length - n; i < c.length; i++) s += c[i]; return s / n; }
function rsi(c, n = 14) {
  if (c.length <= n) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; d > 0 ? (g += d) : (l -= d); }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
const ret = (c, k) => (c.length > k ? c.at(-1) / c[c.length - 1 - k] - 1 : null);

const CSS = `
:root{--bg:#0C0F22;--panel:#171B36;--line:#2A2F57;--ink:#E7E9F6;--mut:#9AA0C3;--acc:#E8A90C;--up:#34D399;--dn:#F87171;--lnk:#A5A1FF}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
a{color:var(--lnk)}.wrap{max-width:1040px;margin:0 auto;padding:0 18px}
.top{border-bottom:1px solid var(--line);background:var(--panel)}.top .wrap{display:flex;align-items:center;gap:14px;padding:12px 18px}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:18px;color:#fff;text-decoration:none}.brand b{color:var(--acc)}
.top nav{margin-left:auto;display:flex;gap:16px;font-size:14px;overflow-x:auto;white-space:nowrap}.top nav a{color:var(--mut);text-decoration:none}.top nav a:hover{color:#fff}
.crumb{font-size:13px;color:var(--mut);margin:18px 0 4px}.crumb a{color:var(--mut)}
h1{font-size:clamp(1.5rem,3.6vw,2.1rem);line-height:1.2;margin:4px 0 6px}h2{font-size:1.2rem;margin:30px 0 10px}
.sub{color:var(--mut);margin:0 0 16px}
.px{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin:10px 0 6px}.px .p{font-size:2.2rem;font-weight:800}
.up{color:var(--up)}.dn{color:var(--dn)}.muted{color:var(--mut);font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.kv{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 14px}.kv span{display:block;color:var(--mut);font-size:12.5px}.kv b{font-size:1.05rem}
.cta{display:inline-block;background:var(--acc);color:#1B1300;font-weight:800;text-decoration:none;padding:11px 18px;border-radius:12px;margin:14px 0 4px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px 18px}
.tags{display:flex;flex-wrap:wrap;gap:8px}.tags a{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:5px 12px;text-decoration:none;color:var(--ink);font-size:14px}.tags a:hover{border-color:var(--acc)}
.tags a small{color:var(--mut)}
.note{font-size:13px;color:var(--mut);border-top:1px solid var(--line);margin-top:34px;padding:16px 0 40px}
.spark{width:100%;height:120px;display:block}
.faq{margin:0 0 8px;padding:12px 16px}.faq summary{cursor:pointer}.faq p{margin:8px 0 0;color:var(--ink)}
.pn{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:28px 0 0;font-size:14px}.pn a{text-decoration:none}
/* bilah keluarga GetComput (sama di getcomput.com, wise., stock.) */
.gcfam{background:#0E1626;color:#B8C2D3;font:600 12px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;position:relative;z-index:60}
.gcfam-in{max-width:1200px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;justify-content:center;gap:6px;overflow-x:auto;white-space:nowrap;scrollbar-width:none}
.gcfam-k{opacity:.65;letter-spacing:.08em;text-transform:uppercase;font-size:10.5px;margin-right:6px}
.gcfam a{display:inline-flex;align-items:center;gap:6px;color:#DDE4EE;text-decoration:none;padding:4px 9px;border-radius:999px;transition:background .15s}
.gcfam a:hover{background:rgba(255,255,255,.08)}
.gcfam a.on{background:rgba(255,255,255,.13);color:#fff}
.gcfam a small{font-weight:500;opacity:.65;font-size:11px}
.gcfam img{width:16px;height:16px;border-radius:4px;display:block}
@media (max-width:560px){.gcfam-k,.gcfam a small{display:none}}
`;

function famBar(h) {
  return `<div class="gcfam"><div class="gcfam-in"><span class="gcfam-k">Keluarga GetComput</span><a href="https://${h.comput}/"><img src="/static/img/brand/getcomput.svg" alt="">GetComput <small>statistika</small></a><a href="https://${h.wise}/"><img src="/static/img/brand/getwise.svg" alt="">GetWise <small>keuangan</small></a><a href="https://${h.stock}/" class="on" aria-current="true"><img src="/static/img/brand/getstock.svg" alt="">GetStock <small>saham</small></a><a href="https://chat.getcomput.com/"><span aria-hidden="true">💬</span> Chatbot <small>tanya</small></a></div></div>`;
}

export function shell({ h, title, desc, path, body, jsonld = [], noindex = false, css = '', ogType = 'website' }) {
  const canon = `https://${h.stock}${path}`;
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canon}">${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="${ogType}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canon}"><meta property="og:locale" content="id_ID">
<meta name="theme-color" content="#1B1748"><link rel="icon" type="image/svg+xml" href="/static/img/brand/getstock.svg"><link rel="apple-touch-icon" href="/static/img/brand/getstock-180.png">
<style>${CSS}${css}</style>${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('')}
</head><body>
<header class="top"><div class="wrap"><a class="brand" href="/"><img src="/static/img/brand/getstock.svg" alt="" width="30" height="30"><span>Get<b>Stock</b></span></a>
<nav><a href="/#pasar">Pasar</a><a href="/saham/">Daftar saham</a><a href="/#screener">Screener</a><a href="/belajar/">Belajar</a></nav></div></header>
<main class="wrap">${body}
<p class="note">Data dari Yahoo Finance; harga saham IDX biasanya tertunda sekitar 10 menit. Halaman ini hanya informasi, bukan ajakan membeli atau menjual saham. Keputusan investasi sepenuhnya tanggung jawab Anda. · <a href="https://${h.wise}/">GetWise</a> · <a href="https://${h.comput}/">GetComput</a></p>
</main>${famBar(h)}</body></html>`;
}

export const html = (s, status = 200, maxAge = 300) => new Response(s, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${maxAge}` } });

function sparkline(closes, up) {
  const c = closes.slice(-180);
  if (c.length < 2) return '';
  const lo = Math.min(...c), hi = Math.max(...c), w = 600, hh = 120, pad = 6;
  const pts = c.map((v, i) => `${((i / (c.length - 1)) * w).toFixed(1)},${(pad + (1 - (v - lo) / (hi - lo || 1)) * (hh - 2 * pad)).toFixed(1)}`).join(' ');
  const col = up ? '#34D399' : '#F87171';
  return `<svg class="spark" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" role="img" aria-label="Grafik harga 6 bulan terakhir"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>`;
}

export async function stockIndex(env, url, h) {
  const list = await symbolList(env, url);
  const groups = {};
  for (const s of list) ((groups[s.market] ||= {})[s.sector] ||= []).push(s);
  const sec = (m, label) => groups[m] ? `<h2>${label}</h2>` + Object.entries(groups[m]).map(([k, v]) =>
    `<h3 class="muted" style="margin:16px 0 8px;font-size:14px">${esc(k)}</h3><div class="tags">${v.map((s) => `<a href="/saham/${s.code}">${s.code} <small>${esc(s.name)}</small></a>`).join('')}</div>`).join('') : '';
  const nId = list.filter((s) => s.market === 'id').length, nUs = list.filter((s) => s.market === 'us').length;
  const body = `<p class="crumb"><a href="/">GetStock</a> › Daftar saham</p><h1>Daftar saham: harga, grafik, dan fundamental</h1>
<p class="muted">${nId} saham Indonesia dan ${nUs} saham AS. Saham BEI lain tetap bisa dibuka langsung di alamat <b>stock.getcomput.com/KODE</b>, misalnya <a href="/saham/BBCA">/BBCA</a>.</p>
<p class="sub">Pilih saham untuk melihat harga terbaru, kinerja, indikator teknikal (MA, RSI), rasio fundamental (PER, PBV, ROE, dividen), dan profil perusahaan.</p>
<p class="muted">Baru belajar saham? Baca <a href="/belajar/">panduan belajar saham</a>, misalnya <a href="/belajar/apa-itu-per-saham">apa itu PER</a> atau <a href="/belajar/cara-membaca-rsi">cara membaca RSI</a>.</p>
${sec('id', 'Saham Indonesia (BEI/IDX)')}${sec('us', 'Saham Amerika Serikat')}`;
  return html(shell({ h, title: 'Daftar Saham Indonesia & AS: Harga dan Fundamental | GetStock', desc: 'Daftar saham BEI dan AS di GetStock: harga terbaru, grafik, indikator teknikal, PER, PBV, ROE, dividen, dan profil perusahaan.', path: '/saham/', body,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Daftar saham GetStock', url: `https://${h.stock}/saham/` }] }), 200, 3600);
}

export async function stockPage(request, env, url, ctx, h, rawCode) {
  const code = rawCode.toUpperCase();
  if (code !== rawCode) return Response.redirect(`https://${h.stock}/saham/${code}`, 301);
  if (!/^[A-Z0-9]{1,6}$/.test(code)) return notFound(h);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`https://getstock.cache/page/v3/${code}`);
  if (cache) { const hit = await cache.match(key); if (hit) return new Response(hit.body, hit); }

  const list = await symbolList(env, url);
  const meta = list.find((s) => s.code === code);
  const ysym = meta && meta.market === 'us' ? code : code + '.JK';
  let d;
  try { d = await chart(ysym, '1y', '1d', ctx); } catch { return notFound(h); }
  if (!d.candles.length) return notFound(h);
  let f = null;
  try { f = await profile(ysym, ctx); } catch { /* fundamental opsional */ }

  const cur = d.currency, closes = d.candles.map((c) => c.close), last = d.price ?? closes.at(-1);
  const prev = closes.length >= 2 ? closes.at(-2) : d.regularPrevClose;
  const chg = prev ? last / prev - 1 : null;
  const name = (f && f.name) || (meta && meta.name) || d.name;
  const isId = !meta || meta.market === 'id';
  const ma20 = sma(closes, 20), ma50 = sma(closes, 50), ma200 = sma(closes, 200), r14 = rsi(closes);
  const pos = (ma) => (ma == null ? '–' : last >= ma ? '<span class="up">di atas</span>' : '<span class="dn">di bawah</span>');
  const rsiTxt = r14 == null ? '–' : `${num(r14, 1)} (${r14 >= 70 ? 'jenuh beli' : r14 <= 30 ? 'jenuh jual' : 'netral'})`;
  const asOf = d.marketTime ? new Date(d.marketTime * 1000).toLocaleString('id-ID', { timeZone: isId ? 'Asia/Jakarta' : 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) : '';
  const kv = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;
  const peers = list.filter((s) => meta && s.market === meta.market && s.sector === meta.sector && s.code !== code).slice(0, 10);
  const r1y = ret(closes, closes.length - 1);
  const idxQuote = /jakarta|jkt/i.test(d.exchange || '') || ysym.endsWith('.JK');
  const same = list.filter((s) => s.market === (meta ? meta.market : 'id')).sort((a, b) => a.code.localeCompare(b.code));
  const at = same.findIndex((s) => s.code === code);
  const prevS = at > 0 ? same[at - 1] : null, nextS = at >= 0 && at < same.length - 1 ? same[at + 1] : null;
  const popular = list.filter((s) => s.pop && s.market === (meta ? meta.market : 'id') && s.code !== code && !peers.includes(s)).slice(0, 12);
  const divs = (d.dividends || []).filter((x) => x.date >= Date.now() / 1000 - 366 * 86400);
  const divSum = divs.reduce((a, x) => a + x.amount, 0);
  const dt = (t) => new Date(t * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
  const trend = ma50 == null || ma200 == null ? null : last > ma50 && ma50 > ma200 ? 'naik (harga di atas MA50 dan MA200)' : last < ma50 && ma50 < ma200 ? 'turun (harga di bawah MA50 dan MA200)' : 'mendatar / belum jelas';
  const faq = [
    [`Berapa harga saham ${code} hari ini?`, `Harga terakhir saham ${code} (${name}) adalah ${money(last, cur)}, ${chg == null ? '' : (chg >= 0 ? 'naik ' : 'turun ') + pct(Math.abs(chg), 100).replace('+', '') + ' dari penutupan sebelumnya'}${asOf ? ` (data per ${asOf}${isId ? ' WIB' : ' ET'})` : ''}.`],
    [`Bagaimana kinerja saham ${code} setahun terakhir?`, `Dalam 1 tahun terakhir saham ${code} ${r1y == null ? 'belum punya cukup data' : (r1y >= 0 ? 'naik ' : 'turun ') + pct(Math.abs(r1y), 100).replace('+', '')}. Rentang 52 minggu: ${d.low52 != null ? money(d.low52, cur) + ' – ' + money(d.high52, cur) : '–'}.${trend ? ' Tren teknikal saat ini ' + trend + '.' : ''}`],
    [`Apakah saham ${code} membagikan dividen?`, divs.length ? `Ya. Dalam 12 bulan terakhir ${code} membagikan dividen tunai ${divs.length} kali dengan total ${money(divSum, cur)} per saham${last ? ` (yield sekitar ${num((divSum / last) * 100)}%)` : ''}.` : `Tidak ada pembagian dividen tunai ${code} yang tercatat dalam 12 bulan terakhir di data kami.`],
  ];
  if (f && (f.pe != null || f.pbv != null)) faq.push([`Berapa PER dan PBV saham ${code}?`, `PER (price to earnings) ${code} sekitar ${num(f.pe)}× dan PBV (price to book) sekitar ${num(f.pbv)}×${f.roe != null ? `, dengan ROE ${pct(f.roe, 100).replace('+', '')}` : ''}. Bandingkan dengan saham lain di sektor yang sama sebelum menilai mahal atau murah.`]);

  const body = `<p class="crumb"><a href="/">GetStock</a> › <a href="/saham/">Daftar saham</a> › ${code}</p>
<h1>Saham ${code}: ${esc(name)}</h1>
<p class="sub">${isId ? 'Bursa Efek Indonesia' : esc(d.exchange || 'Bursa AS')}${meta ? ' · Sektor ' + esc(meta.sector) : ''}${f && f.industry ? ' · ' + esc(f.industry) : ''}</p>
<div class="px"><span class="p">${money(last, cur)}</span><b class="${chg >= 0 ? 'up' : 'dn'}">${pct(chg, 100)}</b><span class="muted">${asOf ? 'per ' + esc(asOf) + (isId ? ' WIB' : ' ET') : ''}</span></div>
${sparkline(closes, (r1y ?? 0) >= 0)}
<a class="cta" href="/#${encodeURIComponent(ysym)}">Buka grafik interaktif ${code} →</a>
<h2>Ringkasan harga</h2><div class="grid">
${kv('Penutupan sebelumnya', money(prev, cur))}${kv('Rentang hari ini', d.dayLow != null ? money(d.dayLow, cur) + ' – ' + money(d.dayHigh, cur) : '–')}
${kv('Rentang 52 minggu', d.low52 != null ? money(d.low52, cur) + ' – ' + money(d.high52, cur) : '–')}${kv('Volume', d.dayVolume != null ? nf(0).format(d.dayVolume) : '–')}
${kv('Kinerja 1 bulan', cpct(ret(closes, 21)))}${kv('Kinerja 3 bulan', cpct(ret(closes, 63)))}${kv('Kinerja 6 bulan', cpct(ret(closes, 126)))}${kv('Kinerja 1 tahun', cpct(r1y))}</div>
<h2>Sinyal teknikal</h2><div class="grid">
${kv('Harga vs MA20', pos(ma20))}${kv('Harga vs MA50', pos(ma50))}${kv('Harga vs MA200', pos(ma200))}${kv('RSI 14', rsiTxt)}</div>
${f ? `<h2>Fundamental</h2><div class="grid">
${kv('Kapitalisasi pasar', big(f.marketCap, cur))}${kv('PER', num(f.pe))}${kv('PBV', num(f.pbv))}${kv('EPS', money(f.eps, cur))}
${kv('ROE', pct(f.roe, 100))}${kv('ROA', pct(f.roa, 100))}${kv('DER', f.der != null ? num(f.der / 100) + '×' : '–')}${kv('Margin laba bersih', pct(f.npm, 100))}
${kv('Dividend yield', pct(f.dividendYield, 100))}${kv('Payout ratio', pct(f.payoutRatio, 100))}${kv('Beta', num(f.beta))}${kv('Pendapatan', big(f.revenue, cur))}</div>` : ''}
${f && f.summary ? `<h2>Profil perusahaan</h2><div class="card"><p style="margin:0">${esc(f.summary.length > 1200 ? f.summary.slice(0, 1200).replace(/\s+\S*$/, '') + '…' : f.summary)}</p>
<p class="muted" style="margin:8px 0 0">Sumber: Yahoo Finance (bahasa Inggris).${f.website ? ` Situs resmi: <a href="${esc(f.website)}" rel="nofollow noopener" target="_blank">${esc(f.website.replace(/^https?:\/\//, ''))}</a>` : ''}</p></div>` : ''}
${divs.length ? `<h2>Dividen 12 bulan terakhir</h2><div class="grid">${divs.slice().reverse().map((x) => kv('Ex-dividen ' + dt(x.date), money(x.amount, cur) + ' per saham')).join('')}${kv('Total 12 bulan', money(divSum, cur) + (last ? ` · yield ${num((divSum / last) * 100)}%` : ''))}</div>` : ''}
<h2>Pertanyaan umum tentang saham ${code}</h2>${faq.map(([q, a]) => `<details class="card faq" open><summary><b>${esc(q)}</b></summary><p>${esc(a)}</p></details>`).join('')}
<h2>Pelajari cara membaca data ini</h2><div class="tags"><a href="/belajar/apa-itu-per-saham">Apa itu PER</a><a href="/belajar/apa-itu-pbv-saham">Apa itu PBV</a><a href="/belajar/dividen-yield-saham">Dividen yield</a><a href="/belajar/cara-membaca-rsi">Cara membaca RSI</a><a href="/belajar/moving-average-golden-cross">Moving average</a><a href="/belajar/">Semua artikel</a></div>
<h2>Analisis lanjutan ${code} di GetStock</h2><div class="tags"><a href="/#${encodeURIComponent(ysym)}">Grafik &amp; indikator</a><a href="/#prediksi">Prediksi harga</a><a href="/#backtest">Backtest strategi</a><a href="/#kalender">Kalender dividen</a><a href="/#screener">Screener saham</a></div>
${peers.length ? `<h2>Saham lain di sektor ${esc(meta.sector)}</h2><div class="tags">${peers.map((s) => `<a href="/saham/${s.code}">${s.code} <small>${esc(s.name)}</small></a>`).join('')}</div>` : ''}
${popular.length ? `<h2>Saham populer</h2><div class="tags">${popular.map((s) => `<a href="/saham/${s.code}">${s.code} <small>${esc(s.name)}</small></a>`).join('')}</div>` : ''}
<nav class="pn">${prevS ? `<a href="/saham/${prevS.code}">← ${prevS.code} ${esc(prevS.name)}</a>` : '<span></span>'}<a href="/saham/">Semua saham</a>${nextS ? `<a href="/saham/${nextS.code}">${nextS.code} ${esc(nextS.name)} →</a>` : '<span></span>'}</nav>`;

  const title = `Saham ${code} (${name}): Harga Hari Ini, Grafik & Fundamental | GetStock`;
  const desc = `Harga saham ${code} ${name} ${money(last, cur)} (${pct(chg, 100)}). Lihat kinerja 1 tahun, MA, RSI${f ? ', PER, PBV, ROE, dividen' : ''}, dan profil perusahaan di GetStock.`;
  const res = html(shell({ h, title, desc, path: `/saham/${code}`, body, noindex: !meta && !idxQuote, jsonld: [{
    '@context': 'https://schema.org', '@type': 'Corporation', name, tickerSymbol: `${isId ? 'IDX' : (d.exchange || 'NASDAQ').toUpperCase().replace(/GS$|GM$|CM$/, '')}:${code}`,
    ...(f && f.website ? { url: f.website } : {}), ...(f && f.summary ? { description: f.summary.slice(0, 300) } : {}),
    ...(f && f.employees ? { numberOfEmployees: { '@type': 'QuantitativeValue', value: f.employees } } : {}),
  }, {
    '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'GetStock', item: `https://${h.stock}/` },
      { '@type': 'ListItem', position: 2, name: 'Daftar saham', item: `https://${h.stock}/saham/` },
      { '@type': 'ListItem', position: 3, name: code, item: `https://${h.stock}/saham/${code}` }] }] }), 200, 300);
  if (cache) {
    const copy = new Response(res.clone().body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${PAGE_TTL}` } });
    const p = cache.put(key, copy);
    ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
  }
  return res;
}

function notFound(h) {
  return html(shell({ h, title: 'Saham tidak ditemukan | GetStock', desc: 'Kode saham tidak ditemukan.', path: '/saham/', noindex: true,
    body: '<h1>Saham tidak ditemukan</h1><p>Kode saham tidak dikenal. Lihat <a href="/saham/">daftar saham</a> atau cari di <a href="/">GetStock</a>.</p>' }), 404, 60);
}

// extra: [[path, lastmod]] halaman lain di stock. (mis. artikel /belajar/)
export async function stockSitemap(env, url, h, extra = []) {
  const list = await symbolList(env, url);
  const today = new Date().toISOString().slice(0, 10);
  const urls = [['/', today], ['/saham/', today], ...list.map((s) => [`/saham/${s.code}`, today]), ...extra];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `<url><loc>https://${h.stock}${u}</loc><lastmod>${d}</lastmod></url>`).join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
