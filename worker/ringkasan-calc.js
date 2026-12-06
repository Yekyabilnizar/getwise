/**
 * GetStock – ringkasan watchlist harian: bagian murni (tanpa jaringan/D1), bisa diuji di Node.
 *
 * analyzeSymbol(): dari candle harian/mingguan/bulanan (+ laporan keuangan bila ada) membuat ringkasan satu saham:
 *   sinyal multi-timeframe (src/getstock/pola.js), pola baru, pergerakan besar, nilai wajar (src/getstock/valuasi-calc.js).
 * buildMessage(): menyusun pesan Telegram (HTML) dari ringkasan semua saham watchlist.
 * Bagian yang mengambil data dan mengirim pesan ada di worker/ringkasan.js.
 */
import Pola from '../src/getstock/pola.js';
import V from '../src/getstock/valuasi-calc.js';

export const MAX_SYMBOLS = 15;          // saham per pengguna yang diringkas
export const FAIR_DAYS = 7;             // nilai wajar dihitung ulang seminggu sekali (laporan keuangan jarang berubah)
export const MOVE = { day: 0.05, week: 0.1, vol: 2.5 }; // ambang "pergerakan besar"
const PAT_WINDOW = 10;                  // pola dalam 10 candle terakhir yang dibandingkan dengan kemarin
const MAX_LEN = 3900;                   // batas pesan Telegram 4096 karakter

export const short = s => String(s).replace(/\.JK$/, '');
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ok = v => v != null && Number.isFinite(v);

/** Waktu WIB (UTC+7): tanggal (YYYY-MM-DD), menit sejak tengah malam, hari (0 = Minggu). */
export function wib(t = Date.now()) {
  const d = new Date(t + 7 * 3600e3);
  return { day: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay(), date: d };
}

/** Daftar saham watchlist pengguna dari data sinkron (watch_id lalu watch_us), unik, maks. MAX_SYMBOLS. */
export function watchSymbols(watchId, watchUs) {
  const out = [];
  for (const list of [watchId, watchUs]) {
    if (!Array.isArray(list)) continue;
    for (const s of list) {
      const u = String(s || '').trim().toUpperCase();
      if (/^[A-Z0-9.^=\-]{1,20}$/.test(u) && !out.includes(u)) out.push(u);
    }
  }
  return out.slice(0, MAX_SYMBOLS);
}

// sesuaikan candle terakhir minggu/bulan dengan harga terbaru (sama seperti pola-ui.js)
function withLive(cs, px) {
  if (!cs || !cs.length || px == null) return cs;
  const l = cs.at(-1);
  return [...cs.slice(0, -1), { ...l, close: px, high: Math.max(l.high, px), low: Math.min(l.low, px) }];
}
const sigOf = s => s && s.summary && s.summary.n ? { label: s.summary.label, level: s.summary.level } : null;

/** Saham yang punya laporan keuangan (bukan indeks, valas, kripto, komoditas). */
export const hasFundamentals = s => !/^\^|=|-USD$|-IDR$/.test(s);
const isFin = d => /financial/i.test(d.sector || '') || /bank|insurance|asuransi|credit|capital markets/i.test(d.industry || '');

/** Nilai wajar per metode (Graham, DCF dengan asumsi bawaan, PER & PBV historis), sama seperti menu Valuasi. */
export function fairValues(fin, sym) {
  const rows = V.annual(fin);
  if (!rows.length) return null;
  const L = rows.filter(r => r.eps != null || r.bvps != null).at(-1) || rows.at(-1);
  const m = V.multiples(fin.prices || [], rows);
  const df = V.dcfDefaults(rows, /\.JK$/.test(sym) ? 'id' : 'us', isFin(fin));
  const base = df.basis === 'fcf' ? df.fcfAvg : L.eps;
  const dc = base > 0 ? V.dcf({ base, g: df.g / 100, gT: df.gT / 100, r: df.r / 100 }) : null;
  const vals = {
    graham: V.graham(L.eps, L.bvps),
    dcf: dc ? dc.value : null,
    pe: m.pe && L.eps > 0 ? m.pe.median * L.eps : null,
    pbv: m.pbv && L.bvps > 0 ? m.pbv.median * L.bvps : null,
  };
  for (const k in vals) if (!ok(vals[k]) || vals[k] <= 0) vals[k] = null;
  return vals;
}
export const fairVerdict = (vals, price) => vals ? V.verdict(Object.values(vals), price) : null;

/**
 * Ringkasan satu saham.
 *   d, w, m : hasil chart() harian (±2 tahun), mingguan (10 tahun), bulanan (maks.); w/m boleh null
 *   old     : ringkasan sebelumnya (dari D1) atau null, untuk "pola baru" & "sinyal berubah"
 *   fair    : { vals, t } nilai wajar baru (atau null untuk memakai old.fair)
 */
export function analyzeSymbol({ d, w, m, old, fair, day, now = Date.now() }) {
  const cs = (d && d.candles) || [];
  const n = cs.length;
  if (n < 2) throw new Error('Data harga belum cukup');
  const last = cs[n - 1], price = ok(d.price) ? d.price : last.close;
  const out = { sym: d.symbol, cur: d.currency || '', price, at: last.time, day, t: now };

  out.chg1 = cs[n - 2].close > 0 ? last.close / cs[n - 2].close - 1 : null;
  out.chg5 = n > 5 && cs[n - 6].close > 0 ? last.close / cs[n - 6].close - 1 : null;
  const vols = cs.slice(Math.max(0, n - 21), n - 1).map(c => c.volume || 0).filter(v => v > 0);
  const vAvg = vols.length >= 10 ? vols.reduce((a, b) => a + b, 0) / vols.length : 0;
  out.volX = vAvg && last.volume ? last.volume / vAvg : null;
  const yr = cs.slice(Math.max(0, n - 253), n - 1);
  if (yr.length >= 200) {
    out.hi52 = last.close >= Math.max(...yr.map(c => c.high));
    out.lo52 = last.close <= Math.min(...yr.map(c => c.low));
  }

  // sinyal multi-timeframe
  const sD = n >= 30 ? Pola.signals(cs) : null;
  const sW = w && w.candles && w.candles.length >= 15 ? Pola.signals(withLive(w.candles, price)) : null;
  const sM = m && m.candles && m.candles.length >= 15 ? Pola.signals(withLive(m.candles, price)) : null;
  const all = Pola.combine([sD, sW, sM]);
  out.sig = { d: sigOf(sD), w: sigOf(sW), m: sigOf(sM), all: all ? { label: all.label, level: all.level, agree: all.agree } : null };
  // level sinyal hari sebelumnya, untuk "sinyal berubah"
  out.prev = old ? (old.day !== day ? (old.sig && old.sig.all ? old.sig.all.level : null) : old.prev ?? null) : null;

  // pola dalam 10 candle terakhir; "baru" = belum ada di ringkasan hari sebelumnya
  const pats = n >= 30 ? Pola.detect(cs).filter(p => p.i >= n - PAT_WINDOW) : [];
  out.pats = pats.map(p => ({ k: p.type + ':' + p.time, name: p.name, dir: p.dir, i: n - 1 - p.i }));
  const prevPats = old && old.day !== day ? old.pats : old ? old.prevPats : null;
  out.prevPats = prevPats || null;
  const seen = new Set((prevPats || []).map(p => p.k));
  out.fresh = out.pats.filter(p => prevPats ? !seen.has(p.k) : p.i <= 2).map(p => ({ name: p.name, dir: p.dir }));

  // nilai wajar: dihitung ulang paling sering seminggu sekali
  out.fair = fair || (old && old.fair) || null;
  const v = out.fair ? fairVerdict(out.fair.vals, price) : null;
  out.val = v ? { label: v.label, tone: v.tone, mos: v.mos, fair: v.fair } : null;
  return out;
}

/** Perlu menghitung ulang nilai wajar? */
export const fairStale = (old, now = Date.now()) => !old || !old.fair || now - old.fair.t > FAIR_DAYS * 864e5;

/* ---------------- pesan Telegram ---------------- */
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const tgl = (t, withDay) => { const d = wib(t).date; return `${withDay ? HARI[d.getUTCDay()] + ', ' : ''}${d.getUTCDate()} ${BULAN[d.getUTCMonth()]}`; };
export function fmtPx(v, cur) {
  if (!ok(v)) return '-';
  const dgt = cur === 'IDR' || Math.abs(v) >= 10000 ? 0 : 2;
  return Number(v).toLocaleString('id-ID', { minimumFractionDigits: dgt, maximumFractionDigits: dgt });
}
const pct = (v, sign = true) => ok(v) ? `${sign && v > 0 ? '+' : ''}${(v * 100).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : '-';
const dot = lv => lv == null ? '⚪' : lv > 0 ? '🟢' : lv < 0 ? '🔴' : '⚪';
const LEVEL = { 2: 'Beli kuat', 1: 'Beli', 0: 'Netral', '-1': 'Jual', '-2': 'Jual kuat' };

/** Hal penting satu saham (untuk bagian Sorotan). */
export function highlights(a) {
  const h = [];
  const lv = a.sig && a.sig.all ? a.sig.all.level : null;
  if (lv != null && a.prev != null && lv !== a.prev) h.push(`sinyal ${lv > a.prev ? '⬆️' : '⬇️'} ${LEVEL[a.prev]} → <b>${LEVEL[lv]}</b>`);
  else if (lv != null && Math.abs(lv) === 2 && a.sig.all.agree) h.push(`sinyal <b>${LEVEL[lv]}</b> di semua timeframe`);
  for (const p of a.fresh || []) h.push(`pola ${dot(p.dir)} ${esc(p.name)}`);
  if (a.val && a.val.tone === 'up') h.push(`💰 ${pct(a.val.mos, false)} di bawah nilai wajar`);
  if (ok(a.chg1) && Math.abs(a.chg1) >= MOVE.day) h.push(`${a.chg1 > 0 ? '🚀 naik' : '📉 turun'} ${pct(Math.abs(a.chg1), false)} di sesi terakhir`);
  else if (ok(a.chg5) && Math.abs(a.chg5) >= MOVE.week) h.push(`${a.chg5 > 0 ? 'naik' : 'turun'} ${pct(Math.abs(a.chg5), false)} dalam 5 hari`);
  if (ok(a.volX) && a.volX >= MOVE.vol) h.push(`volume ${a.volX.toLocaleString('id-ID', { maximumFractionDigits: 1 })}× rata-rata`);
  if (a.hi52) h.push('tertinggi 52 minggu');
  if (a.lo52) h.push('terendah 52 minggu');
  return h;
}

/**
 * Pesan ringkasan. list = [{ sym, a }] dengan a = hasil analyzeSymbol atau null (data tidak tersedia).
 * opt: { site, now, morning } – morning = kiriman terjadwal pagi (teks penutup berbeda).
 */
export function buildMessage(list, opt = {}) {
  const site = opt.site || 'https://stock.getcomput.com/';
  const now = opt.now || Date.now();
  const okList = list.filter(x => x.a);
  const lastAt = Math.max(0, ...okList.map(x => x.a.at || 0));
  const head = `${opt.morning ? '☀️' : '📊'} <b>Ringkasan watchlist GetStock</b>\n${tgl(now, true)}${lastAt ? ` · harga penutupan/terakhir ${tgl(lastAt * 1000)}` : ''}`;

  const sorot = [];
  for (const { sym, a } of okList) {
    const h = highlights(a);
    if (h.length) sorot.push(`• <b>${esc(short(sym))}</b>: ${h.join(', ')}`);
  }
  const rows = list.map(({ sym, a }) => {
    const link = `<a href="${site}#${encodeURIComponent(sym)}">${esc(short(sym))}</a>`;
    if (!a) return `${link} <i>data belum tersedia</i>`;
    const s = a.sig && a.sig.all;
    const val = a.val ? (a.val.tone === 'up' ? ' · murah' : a.val.tone === 'dn' ? ' · mahal' : ' · wajar') : '';
    return `${dot(s && s.level)} ${link} ${fmtPx(a.price, a.cur)} (${pct(a.chg1)}) · ${s ? esc(s.label) : 'sinyal -'}${val}`;
  });

  const buy = okList.filter(x => x.a.sig && x.a.sig.all && x.a.sig.all.level > 0).length;
  const sell = okList.filter(x => x.a.sig && x.a.sig.all && x.a.sig.all.level < 0).length;
  const cheap = okList.filter(x => x.a.val && x.a.val.tone === 'up').length;
  const stat = okList.length ? `\n${okList.length} saham: ${buy} sinyal beli, ${sell} sinyal jual, ${cheap} di bawah nilai wajar.` : '';

  const foot = `\n<i>Sinyal = gabungan harian/mingguan/bulanan (8 MA + 6 osilator). Murah/mahal = harga vs median nilai wajar (Graham, DCF, PER & PBV historis), selisih ±15% dianggap wajar. Data Yahoo Finance, bisa tertunda atau keliru. Ini bukan rekomendasi beli/jual.</i>\n\n<a href="${site}">Buka GetStock</a>${opt.morning ? ' · /ringkasan_mati untuk berhenti' : ''}`;

  let body = `${head}${stat}\n\n` + (sorot.length ? `🔎 <b>Sorotan</b>\n${sorot.join('\n')}\n\n` : '🔎 Tidak ada perubahan sinyal, pola baru, atau pergerakan besar.\n\n') + `📋 <b>Watchlist</b>\n${rows.join('\n')}\n`;
  if (body.length + foot.length > MAX_LEN) {
    // potong di batas baris supaya tag HTML tidak terbelah
    const lines = body.split('\n');
    while (lines.length && lines.join('\n').length + foot.length + 40 > MAX_LEN) lines.pop();
    body = lines.join('\n') + '\n… (dipotong, lihat lengkapnya di GetStock)\n';
  }
  return body + foot;
}
