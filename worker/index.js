/**
 * GetWise – Worker kecil untuk menerima masukan pengunjung.
 * POST /api/masukan  ->  membuat issue di repo GitHub PRIVAT milik Anda.
 * Semua halaman lain tetap disajikan langsung dari folder dist/ (aset statis).
 *
 * Pengaturan (Cloudflare → Worker getwise → Settings → Variables and secrets, bagian Runtime):
 *   GITHUB_TOKEN   (Secret)  fine-grained token, akses Issues: Read and write, hanya ke repo masukan
 *   FEEDBACK_REPO  (Text)    contoh: Yekyabilnizar/getwise-masukan   (sudah diisi di wrangler.jsonc)
 *
 * GET /api/getstock/*  ->  data saham untuk halaman /getstock/ (lihat worker/getstock.js).
 */
import { handleGetStock } from './getstock.js';
import { stockIndex, stockPage, stockSitemap, symbolList } from './saham.js';
import { belajarIndex, belajarPage, belajarUrls } from './belajar.js';
import { handleAkun, runAlerts } from './akun.js';
import { runDigest } from './ringkasan.js';
import { handleGabungan, refreshGabungan, CRON as CRON_GABUNGAN } from './gabungan.js';
import { handleBeranda } from './beranda.js';

const JENIS = {
  saran: 'Saran / ide fitur',
  kesalahan: 'Laporan kesalahan hitung',
  kalkulator: 'Usulan kalkulator atau artikel baru',
  tampilan: 'Masalah tampilan / teknis',
  lainnya: 'Lainnya',
};
const LIMIT = { pesan: 3000, nama: 80, email: 120, halaman: 200 };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// cegah mention/tautan otomatis di GitHub dan potong panjang
const clean = (s, max) => String(s == null ? '' : s).replace(/\r/g, '').replace(/@/g, '@​').replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;')).trim().slice(0, max);

async function handleMasukan(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Metode tidak diizinkan.' }, 405);
  if (!env.GITHUB_TOKEN || !env.FEEDBACK_REPO) return json({ ok: false, error: 'Layanan masukan belum dikonfigurasi.' }, 503);

  // hanya terima dari situs sendiri
  const origin = request.headers.get('origin') || '';
  const host = new URL(request.url).host;
  if (origin && new URL(origin).host !== host) return json({ ok: false, error: 'Asal permintaan tidak valid.' }, 403);

  const len = +(request.headers.get('content-length') || 0);
  if (len > 20000) return json({ ok: false, error: 'Pesan terlalu panjang.' }, 413);

  let d;
  try { d = await request.json(); } catch (e) { return json({ ok: false, error: 'Format data tidak valid.' }, 400); }

  // jebakan bot: kolom tersembunyi harus kosong dan formulir tidak diisi terlalu cepat
  if (d.website) return json({ ok: true });
  if (typeof d.t === 'number' && d.t < 3000) return json({ ok: false, error: 'Terlalu cepat. Coba lagi beberapa detik lagi.' }, 429);

  const pesan = clean(d.pesan, LIMIT.pesan);
  if (pesan.length < 10) return json({ ok: false, error: 'Tulis masukan minimal 10 karakter.' }, 400);
  const jenis = JENIS[d.jenis] ? d.jenis : 'lainnya';
  const nama = clean(d.nama, LIMIT.nama);
  const email = clean(d.email, LIMIT.email);
  if (email && !/^[^\s]+@​[^\s]+\.[^\s]+$/.test(email)) return json({ ok: false, error: 'Format email tidak valid.' }, 400);
  const halaman = clean(d.halaman, LIMIT.halaman);

  const ringkas = pesan.split('\n')[0].slice(0, 60) + (pesan.length > 60 ? '…' : '');
  const waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
  const negara = (request.cf && request.cf.country) || '-';
  const body = [
    `**Jenis:** ${JENIS[jenis]}`,
    `**Halaman terkait:** ${halaman || '-'}`,
    `**Nama:** ${nama || '-'}`,
    `**Email:** ${email ? email.replace('@​', ' [at] ') : '-'}`,
    `**Waktu:** ${waktu} WIB · **Negara:** ${negara}`,
    '',
    '---',
    '',
    pesan.split('\n').map((l) => '> ' + l).join('\n'),
  ].join('\n');

  const res = await fetch(`https://api.github.com/repos/${env.FEEDBACK_REPO}/issues`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'getwise-masukan',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ title: `[${JENIS[jenis]}] ${ringkas}`, body }),
  });
  if (!res.ok) {
    console.log('GitHub error', res.status, (await res.text()).slice(0, 300));
    return json({ ok: false, error: 'Masukan belum bisa dikirim. Silakan coba lagi nanti.' }, 502);
  }
  return json({ ok: true });
}

// Alamat resmi (bisa diubah lewat vars di wrangler.jsonc)
const hosts = (env) => ({ wise: env.WISE_HOST || 'wise.getcomput.com', stock: env.STOCK_HOST || 'stock.getcomput.com', comput: env.COMPUT_HOST || 'getcomput.com' });
const moved = (to) => new Response(null, { status: 301, headers: { location: to, 'cache-control': 'public, max-age=86400' } });

async function api(request, env, ctx, url) {
  if (url.pathname === '/api/getstock/beranda') return handleBeranda(request, env, ctx, url);
  if (url.pathname === '/api/getstock/gabungan' || url.pathname.startsWith('/api/getstock/gabungan/')) return handleGabungan(request, env, ctx, url);
  if (url.pathname.startsWith('/api/getstock/')) return handleGetStock(request, url, ctx);
  if (url.pathname.startsWith('/api/akun/')) return handleAkun(request, env, ctx, url);
  if (url.pathname === '/api/masukan') {
    try { return await handleMasukan(request, env); }
    catch (e) { console.log('error', e && e.stack); return json({ ok: false, error: 'Terjadi kesalahan. Silakan coba lagi.' }, 500); }
  }
  return null;
}

// berkas PWA dari dist/getstock/, tanpa cache panjang supaya pembaruan service worker cepat sampai
async function pwaFile(request, env, url, name) {
  const r = await env.ASSETS.fetch(new Request(new URL('/getstock/' + name, url), request));
  if (!r.ok) return r;
  const h = new Headers(r.headers);
  h.set('cache-control', 'no-cache');
  h.set('content-type', 'text/javascript; charset=utf-8');
  return new Response(r.body, { status: r.status, headers: h });
}

// stock.getcomput.com: GetStock di root; aset /getstock/* dan /static/* disajikan langsung, halaman lain dialihkan ke GetWise
async function serveStock(request, env, url, h, ctx) {
  const p = url.pathname;
  if (p === '/saham') return moved(`https://${h.stock}/saham/`);
  if (p === '/belajar') return moved(`https://${h.stock}/belajar/`);
  if (p === '/belajar/') return belajarIndex(h);
  const bm = p.match(/^\/belajar\/([a-z0-9-]{1,80})\/?$/);
  if (bm) return p.endsWith('/') ? moved(`https://${h.stock}/belajar/${bm[1]}`) : belajarPage(env, url, h, bm[1]);
  if (p === '/cek' || p === '/cek/') return (await import('./cek.js')).cekPage();
  if (p === '/saham/') return stockIndex(env, url, h);
  const m = p.match(/^\/saham\/([A-Za-z0-9.]{1,10})\/?$/);
  if (m) return stockPage(request, env, url, ctx, h, m[1]);
  if (p === '/' || p === '/index.html' || p === '/getstock' || p === '/getstock/' || p === '/getstock/index.html') {
    if (p !== '/') return moved(`https://${h.stock}/${url.search}`);
    return env.ASSETS.fetch(new Request(new URL('/getstock/' + url.search, url), request));
  }
  // aplikasi HP (PWA): service worker harus di akar situs supaya mencakup seluruh stock.getcomput.com
  if (p === '/sw.js') return pwaFile(request, env, url, 'sw.js');
  if (p.startsWith('/getstock/') || p.startsWith('/static/') || p === '/favicon.ico') return env.ASSETS.fetch(request);
  if (p === '/robots.txt') return new Response(`User-agent: *\nAllow: /\n\nSitemap: https://${h.stock}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (p === '/sitemap.xml') return stockSitemap(env, url, h, belajarUrls());
  // alamat pendek: stock.getcomput.com/BBCA -> /saham/BBCA (4 huruf kapital = kode IDX, atau kode yang ada di daftar)
  const sm = p.match(/^\/([A-Za-z0-9]{1,6})\/?$/);
  if (sm) {
    const code = sm[1].toUpperCase();
    if (/^[A-Z]{4}$/.test(sm[1]) || (await symbolList(env, url)).some((s) => s.code === code)) return moved(`https://${h.stock}/saham/${code}`);
  }
  return moved(`https://${h.wise}${p}${url.search}`);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const h = hosts(env);
    const res = await api(request, env, ctx, url);
    if (res) return res;
    const p = url.pathname;
    // alamat lama *.workers.dev -> domain baru (301 permanen, aman untuk SEO)
    if (url.hostname.endsWith('.workers.dev')) {
      if (p === '/getstock' || p.startsWith('/getstock/')) return moved(`https://${h.stock}${p.replace(/^\/getstock\/?/, '/')}${url.search}`);
      return moved(`https://${h.wise}${p}${url.search}`);
    }
    if (url.hostname === h.stock) return serveStock(request, env, url, h, ctx);
    // GetWise: halaman /getstock/ pindah ke subdomain sendiri (aset /getstock/*.js tetap disajikan)
    if (url.hostname === h.wise && (p === '/getstock' || p === '/getstock/' || p === '/getstock/index.html')) return moved(`https://${h.stock}/${url.search}`);
    return env.ASSETS.fetch(request);
  },
  // Cron Trigger (wrangler.jsonc): cek alert harga GetStock dan kirim ke Telegram/email,
  // lalu (pagi hari bursa) siapkan & kirim ringkasan watchlist harian (worker/ringkasan.js)
  async scheduled(event, env, ctx) {
    // screener gabungan punya jadwal sendiri supaya batas subrequest tidak terbagi dengan alert
    if (event.cron === CRON_GABUNGAN) return ctx.waitUntil(refreshGabungan(env, ctx).catch((e) => console.log('cron gabungan error', e && e.stack)));
    ctx.waitUntil(runAlerts(env).catch((e) => console.log('cron error', e && e.stack))
      .then(used => runDigest(env, undefined, used)).catch((e) => console.log('ringkasan error', e && e.stack)));
  },
};
