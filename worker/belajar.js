/**
 * GetStock – artikel edukasi saham di stock.getcomput.com
 *   /belajar/            daftar artikel per kategori
 *   /belajar/<slug>      satu artikel (dirender di server, data Article + FAQPage + BreadcrumbList)
 *
 * Isi artikel ada di worker/artikel/*.js. Tiap artikel:
 *   slug, kat (kategori), title (judul SEO), h1, desc (meta description), published/updated (YYYY-MM-DD),
 *   tools [[href, label]] alat GetStock terkait, stocks [kode] contoh halaman saham,
 *   body (HTML: <h2>, <h3>, <p>, <ul>/<ol>, <table>), faq [[tanya, jawab]].
 * Tambah artikel baru cukup dengan menambah objek ke salah satu file itu; sitemap ikut otomatis.
 */
import { TEKNIKAL } from './artikel/teknikal.js';
import { FUNDAMENTAL } from './artikel/fundamental.js';
import { shell, html, esc, symbolList } from './saham.js';

// urutan kategori di halaman daftar (dasar dulu)
const KATS = ['Dasar investasi', 'Analisis fundamental', 'Analisis teknikal', 'Alat GetStock'];
export const ARTIKEL = [...FUNDAMENTAL, ...TEKNIKAL].sort((a, b) => KATS.indexOf(a.kat) - KATS.indexOf(b.kat));
const BY_SLUG = new Map(ARTIKEL.map((a) => [a.slug, a]));

const words = (s) => s.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
const minutes = (a) => Math.max(3, Math.round(words(a.body) / 200));
const tgl = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const updated = (a) => a.updated || a.published;

const CSS = `
.art{max-width:760px}.art h2{font-size:1.3rem;margin:34px 0 10px}.art h3{font-size:1.05rem;margin:22px 0 6px}
.art p,.art li{line-height:1.75}.art ul,.art ol{padding-left:22px}.art li{margin:4px 0}
.art table{width:100%;border-collapse:collapse;margin:14px 0;font-size:14.5px;display:block;overflow-x:auto}
.art th,.art td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}.art th{background:var(--panel)}
.meta{color:var(--mut);font-size:13.5px;margin:0 0 18px}
.tools{margin:18px 0 6px}.tools h2{font-size:1rem;margin:0 0 8px}.tools ul{margin:0;padding-left:20px}
.warn{border-left:3px solid var(--acc)}
.alist{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
.alist a{display:block;text-decoration:none;color:var(--ink)}.alist a:hover{border-color:var(--acc)}
.alist b{display:block;font-size:1.02rem;margin-bottom:4px}.alist span{color:var(--mut);font-size:13.5px}
`;
const DISCLAIMER = `<div class="card warn" style="margin-top:30px"><b>Catatan penting</b><p style="margin:6px 0 0">Artikel ini adalah materi edukasi umum, bukan rekomendasi untuk membeli, menjual, atau menahan saham tertentu. Saham yang disebut hanya contoh untuk menjelaskan konsep. Investasi saham mengandung risiko, termasuk kehilangan sebagian atau seluruh modal. Pertimbangkan tujuan dan kondisi keuangan Anda, dan bila perlu, konsultasikan dengan penasihat investasi berizin OJK.</p></div>`;

const crumbLd = (h, items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `https://${h.stock}${path}` })),
});
const org = (h) => ({ '@type': 'Organization', name: 'GetStock', url: `https://${h.stock}/`, logo: { '@type': 'ImageObject', url: `https://${h.stock}/static/img/brand/getstock-180.png` } });

export function belajarIndex(h) {
  const card = (a) => `<a class="card" href="/belajar/${a.slug}"><b>${esc(a.h1)}</b><span>${esc(a.desc)}</span></a>`;
  const body = `<p class="crumb"><a href="/">GetStock</a> › Belajar saham</p>
<h1>Belajar saham: panduan analisis untuk investor Indonesia</h1>
<p class="sub">Panduan berbahasa Indonesia tentang dasar membeli saham, analisis fundamental (PER, PBV, dividen, laporan keuangan), analisis teknikal (RSI, MACD, moving average, support dan resistance), dan cara memakai alat GetStock. Setiap artikel menautkan ke grafik, screener, dan halaman saham yang relevan.</p>
${KATS.map((k) => { const l = ARTIKEL.filter((a) => a.kat === k); return l.length ? `<h2>${esc(k)}</h2><div class="alist">${l.map(card).join('')}</div>` : ''; }).join('')}
<h2>Mulai praktik</h2><div class="tags"><a href="/saham/">Daftar saham</a><a href="/#saham">Grafik &amp; analisis</a><a href="/#screener">Screener</a><a href="/#backtest">Backtest</a><a href="/#kalender">Kalender dividen</a></div>
${DISCLAIMER}`;
  return html(shell({ h, title: 'Belajar Saham: Panduan PER, PBV, RSI, MACD, Dividen | GetStock', path: '/belajar/', body, css: CSS,
    desc: 'Kumpulan panduan belajar saham berbahasa Indonesia: cara membeli saham, PER, PBV, dividen yield, laporan keuangan, RSI, MACD, moving average, screener, dan backtest.',
    jsonld: [{
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Belajar saham GetStock', url: `https://${h.stock}/belajar/`, inLanguage: 'id-ID',
      mainEntity: { '@type': 'ItemList', itemListElement: ARTIKEL.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `https://${h.stock}/belajar/${a.slug}`, name: a.h1 })) },
    }, crumbLd(h, [['GetStock', '/'], ['Belajar saham', '/belajar/']])] }), 200, 3600);
}

export async function belajarPage(env, url, h, slug) {
  const a = BY_SLUG.get(slug);
  if (!a) {
    return html(shell({ h, title: 'Artikel tidak ditemukan | GetStock', desc: 'Artikel tidak ditemukan.', path: '/belajar/', noindex: true,
      body: '<h1>Artikel tidak ditemukan</h1><p>Lihat <a href="/belajar/">semua artikel belajar saham</a>.</p>' }), 404, 60);
  }
  const list = await symbolList(env, url);
  const name = (c) => (list.find((s) => s.code === c) || {}).name || '';
  const related = [...ARTIKEL.filter((x) => x.kat === a.kat && x !== a), ...ARTIKEL.filter((x) => x.kat !== a.kat)].slice(0, 4);
  const path = `/belajar/${a.slug}`;
  const body = `<article class="art"><p class="crumb"><a href="/">GetStock</a> › <a href="/belajar/">Belajar saham</a> › ${esc(a.kat)}</p>
<h1>${esc(a.h1)}</h1>
<p class="meta">${esc(a.kat)} · Diperbarui ${tgl(updated(a))} · ${minutes(a)} menit baca · Tim GetStock</p>
<div class="card tools"><h2>Praktikkan di GetStock</h2><ul>${a.tools.map(([href, label]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join('')}</ul></div>
${a.body}
${a.faq && a.faq.length ? `<h2>Pertanyaan umum</h2>${a.faq.map(([q, ans]) => `<details class="card faq" open><summary><b>${esc(q)}</b></summary><p>${esc(ans)}</p></details>`).join('')}` : ''}
${a.stocks && a.stocks.length ? `<h2>Contoh halaman saham</h2><p class="muted">Lihat penerapan konsep di atas pada data terbaru (contoh, bukan rekomendasi):</p><div class="tags">${a.stocks.map((c) => `<a href="/saham/${c}">${c} <small>${esc(name(c))}</small></a>`).join('')}</div>` : ''}
<h2>Artikel lainnya</h2><div class="alist">${related.map((x) => `<a class="card" href="/belajar/${x.slug}"><b>${esc(x.h1)}</b><span>${esc(x.kat)}</span></a>`).join('')}</div>
${DISCLAIMER}
<nav class="pn"><a href="/belajar/">← Semua artikel</a><a href="/">Buka GetStock →</a></nav></article>`;
  return html(shell({ h, title: `${a.title} | GetStock`, desc: a.desc, path, body, css: CSS, ogType: 'article',
    jsonld: [{
      '@context': 'https://schema.org', '@type': 'Article', headline: a.h1.slice(0, 110), description: a.desc, inLanguage: 'id-ID',
      datePublished: a.published, dateModified: updated(a), articleSection: a.kat, wordCount: words(a.body),
      mainEntityOfPage: `https://${h.stock}${path}`, image: `https://${h.stock}/static/img/brand/getstock-180.png`,
      author: org(h), publisher: org(h),
    }, ...(a.faq && a.faq.length ? [{
      '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: a.faq.map(([q, ans]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } })),
    }] : []), crumbLd(h, [['GetStock', '/'], ['Belajar saham', '/belajar/'], [a.h1, path]])] }), 200, 3600);
}

// untuk sitemap stock.
export const belajarUrls = () => [['/belajar/', ARTIKEL.map(updated).sort().at(-1)], ...ARTIKEL.map((a) => [`/belajar/${a.slug}`, updated(a)])];
