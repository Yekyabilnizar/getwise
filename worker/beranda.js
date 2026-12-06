/**
 * GetStock – ringkasan untuk Beranda (stock.getcomput.com tanpa #menu).
 *
 *   GET /api/getstock/beranda?market=id|us
 *
 * Isinya diambil dari tabel D1 `screen` milik Screener gabungan (worker/gabungan.js, diperbarui cron tiap 10 menit),
 * jadi tidak ada panggilan ke Yahoo sama sekali: sinyal harian yang baru berubah, pola baru 1–2 hari terakhir,
 * sinyal terkuat searah 3 timeframe, suasana teknikal pasar, dan hasil teratas kombinasi screener siap pakai.
 * Harga IHSG dan top gainers/losers tetap diambil halaman dari /quote (sama seperti menu Pasar).
 *
 * Hasilnya disimpan di cache Cloudflare 5 menit per pasar, jadi berapa pun pengunjungnya D1 hanya dibaca
 * sekitar 12 kali per jam per pasar (aman untuk batas baca D1 paket gratis).
 */
import { db, universe, merge } from './gabungan.js';
import GF from '../src/getstock/gabungan-filter.js';

const CACHE_TTL = 300; // detik
const BROWSER_TTL = 120;
const PRESET_IDS = ['murah-naik', 'kualitas-momentum', 'pemimpin', 'rebound'];
const ok = v => v != null && Number.isFinite(v);

const slim = r => ({ s: r.s, code: r.code, name: r.name, price: r.price ?? null, cur: r.cur || '', d1: r.d1 ?? null });
const byValue = (a, b) => (b.value || 0) - (a.value || 0);

/** Ringkasan murni dari baris hasil merge() (diuji di tests/beranda.test.mjs). */
export function summarize(rows, market) {
  const tech = rows.filter(r => r.sig && r.sig.all);

  // 1. sinyal harian yang berubah dibanding sehari sebelumnya (mis. Netral → Beli)
  const changed = rows
    .filter(r => r.sig && r.sig.d && r.sig.dPrev && r.sig.d.level !== r.sig.dPrev.level)
    .map(r => ({ ...slim(r), from: r.sig.dPrev.label, to: r.sig.d.label, fromL: r.sig.dPrev.level, toL: r.sig.d.level, dir: Math.sign(r.sig.d.level - r.sig.dPrev.level) }))
    .sort((a, b) => Math.abs(b.toL) - Math.abs(a.toL) || Math.abs(b.toL - b.fromL) - Math.abs(a.toL - a.fromL));
  const valueOf = Object.fromEntries(rows.map(r => [r.s, r.value || 0]));
  const pickChanged = dir => changed.filter(c => c.dir === dir).sort((a, b) => Math.abs(b.toL) - Math.abs(a.toL) || valueOf[b.s] - valueOf[a.s]).slice(0, 6);

  // 2. pola baru: muncul di candle harian terakhir atau sehari sebelumnya, saham paling likuid dulu
  const patterns = [];
  for (const r of rows.slice().sort(byValue)) for (const p of r.pats || []) if (p.age <= 1) patterns.push({ ...slim(r), type: p.type, pattern: p.name, dir: p.dir, age: p.age });
  patterns.sort((a, b) => a.age - b.age || (b.dir !== 0) - (a.dir !== 0));

  // 3. sinyal terkuat: Beli/Jual kuat dan searah di harian, mingguan, bulanan
  const strong = dir => tech
    .filter(r => r.sig.all.agree && r.sig.all.n === 3 && r.sig.all.level === 2 * dir)
    .sort((a, b) => dir * (b.sig.all.score - a.sig.all.score) || byValue(a, b))
    .slice(0, 6).map(r => ({ ...slim(r), label: r.sig.all.label, rs: r.rs && r.rs.rating }));

  // 4. suasana teknikal: berapa saham bersinyal beli / netral / jual (gabungan 3 timeframe)
  const mood = { buy: 0, neutral: 0, sell: 0, n: tech.length };
  for (const r of tech) mood[r.sig.all.level > 0 ? 'buy' : r.sig.all.level < 0 ? 'sell' : 'neutral']++;
  const up = rows.filter(r => r.trend === 1).length, down = rows.filter(r => r.trend === -1).length;

  // 5. kombinasi screener gabungan siap pakai, 5 hasil teratas
  const presets = PRESET_IDS.map(id => GF.PRESETS.find(p => p.id === id)).filter(Boolean).map(p => {
    const res = GF.runPreset(rows, p, market);
    return {
      id: p.id, ic: p.ic, name: p.name, desc: p.desc, count: res.count,
      rows: res.rows.slice(0, 5).map(r => ({ ...slim(r), mos: r.mos ?? null, rs: (r.rs && r.rs.rating) || null, f: r.fund && r.fund.fN >= 5 ? r.fund.f : null })),
    };
  });

  const techAt = rows.reduce((m, r) => Math.max(m, r.techAt || 0), 0);
  return {
    market, total: rows.length, withTech: tech.length, techAt: techAt || null,
    mood: { ...mood, uptrend: up, downtrend: down },
    changed: { up: pickChanged(1), down: pickChanged(-1), nUp: changed.filter(c => c.dir > 0).length, nDown: changed.filter(c => c.dir < 0).length },
    patterns: { list: patterns.slice(0, 10), n: patterns.length, bull: patterns.filter(p => p.dir > 0).length, bear: patterns.filter(p => p.dir < 0).length },
    strong: { buy: strong(1), sell: strong(-1) },
    presets,
  };
}

const send = (body, status = 200, maxAge = 0) => new Response(body, {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
});

export async function handleBeranda(request, env, ctx, url) {
  if (request.method !== 'GET') return send(JSON.stringify({ error: 'Metode tidak diizinkan.' }), 405);
  const market = url.searchParams.get('market') === 'us' ? 'us' : 'id';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`https://${url.hostname}/api/getstock/beranda?market=${market}&v=1`);
  try {
    if (cache) {
      const hit = await cache.match(key);
      if (hit) return send(await hit.text(), 200, BROWSER_TTL);
    }
    const D = await db(env);
    const uni = await universe(env, url), info = Object.fromEntries(uni.map(u => [u.symbol, u]));
    const res = await D.prepare('SELECT * FROM screen WHERE market = ?').bind(market).all();
    const rows = merge((res.results || []).filter(r => info[r.symbol]), info);
    const body = JSON.stringify({ ...summarize(rows, market), fetchedAt: Date.now() });
    if (cache) {
      const p = cache.put(key, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${CACHE_TTL}` } }));
      ctx && ctx.waitUntil ? ctx.waitUntil(p) : await p;
    }
    return send(body, 200, BROWSER_TTL);
  } catch (e) {
    if (!e.status) console.log('beranda error', e && e.stack);
    return send(JSON.stringify({ error: e.status ? e.message : 'Ringkasan belum bisa dimuat.' }), e.status || 500);
  }
}
