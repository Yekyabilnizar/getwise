/**
 * GetStock – ringkasan watchlist harian lewat bot Telegram (opt-in per pengguna).
 *
 * Jadwal (WIB, Senin–Jumat), dijalankan oleh cron 5 menit yang sama dengan alert (worker/index.js → runDigest):
 *   05:00–08:45  siapkan data per saham, 2 saham per putaran (batas 50 subrequest & 10 ms CPU paket gratis).
 *                Hasil disimpan di D1 (tabel digest_sym) dan dipakai bersama oleh semua pengguna.
 *   08:00–10:00  kirim ringkasan ke pengguna yang menyalakannya (users.digest = 1) dan belum dikirimi hari ini.
 *                Pengguna dikirimi begitu semua sahamnya siap; mulai 08:45 dikirim apa adanya.
 * Perintah bot: /ringkasan (kirim sekarang), /ringkasan_nyala, /ringkasan_mati. Pengaturan juga di menu Akun.
 * Analisis & teks pesan: worker/ringkasan-calc.js.
 */
import { chart } from './getstock.js';
import { financials } from './valuasi.js';
import { db, all, run, tgSend, hostOf } from './akun.js';
import { wib, watchSymbols, analyzeSymbol, fairValues, fairStale, hasFundamentals, buildMessage } from './ringkasan-calc.js';

const PREP_FROM = 5 * 60, SEND_FROM = 8 * 60, SEND_FORCE = 8 * 60 + 45, SEND_UNTIL = 10 * 60; // menit WIB
const BUDGET = 40;          // perkiraan subrequest per putaran cron (sisakan untuk alert & Telegram)
const COST_TECH = 9;        // 3 grafik × (cache match + fetch + cache put)
const COST_FAIR = 12;       // laporan keuangan (timeseries, grafik bulanan, profil, cache)
const PREP_PER_TICK = 2;  // ±3 ms CPU per saham; paket gratis dibatasi 10 ms CPU per eksekusi
const SEND_PER_TICK = 8;
const MAX_FAILS = 2;
const REQ_GAP = 2 * 60e3;   // jeda minimal /ringkasan per pengguna
const TTL = 3600;

const parse = s => { try { return JSON.parse(s); } catch { return null; } };

async function loadStates(D, syms) {
  const out = {};
  for (let i = 0; i < syms.length; i += 80) {
    const part = syms.slice(i, i + 80);
    const rows = await all(D, `SELECT sym, data FROM digest_sym WHERE sym IN (${part.map(() => '?').join(',')})`, ...part);
    for (const r of rows) { const d = parse(r.data); if (d) out[r.sym] = d; }
  }
  return out;
}
const save = (D, sym, data) => run(D, 'INSERT INTO digest_sym (sym, day, data, t) VALUES (?, ?, ?, ?) ON CONFLICT(sym) DO UPDATE SET day = excluded.day, data = excluded.data, t = excluded.t',
  sym, data.day || '', JSON.stringify(data), Date.now());

/** Siap untuk hari ini: sudah dihitung hari ini, atau sudah gagal berkali-kali hari ini. */
const ready = (st, day) => !!st && (st.day === day || (st.failDay === day && st.fails >= MAX_FAILS));

/** Hitung satu saham lalu simpan. Mengembalikan perkiraan subrequest yang terpakai. */
async function prepare(D, sym, old, day, { fair: allowFair, ttl = TTL } = {}) {
  const wantFair = allowFair && hasFundamentals(sym) && fairStale(old);
  try {
    const [d, w, m, fin] = await Promise.all([
      chart(sym, '2y', '1d', null, ttl),
      chart(sym, '10y', '1wk', null, TTL).catch(() => null),
      chart(sym, 'max', '1mo', null, TTL).catch(() => null),
      wantFair ? financials(sym, null).catch(e => ({ error: e.message })) : null,
    ]);
    let fair = null;
    if (wantFair) {
      let vals = null;
      try { vals = fin && !fin.error ? fairValues(fin, sym) : null; } catch (e) { console.log('ringkasan fair', sym, e && e.message); }
      fair = { vals, t: Date.now() };
    }
    const a = analyzeSymbol({ d, w, m, old, fair, day });
    await save(D, sym, a);
    return { a, st: a, cost: COST_TECH + (wantFair ? COST_FAIR : 0) };
  } catch (e) {
    console.log('ringkasan', sym, e && e.message);
    const fails = old && old.failDay === day ? (old.fails || 0) + 1 : 1;
    const st = { ...(old || {}), day: old ? old.day : '', failDay: day, fails, err: String(e && e.message || e).slice(0, 120) };
    await save(D, sym, st);
    return { a: null, st, cost: COST_TECH };
  }
}

async function digestUsers(D, day) {
  const rows = await all(D, `SELECT u.id, u.tg_chat, kv.k, kv.v FROM users u LEFT JOIN kv ON kv.user_id = u.id AND kv.k IN ('watch_id', 'watch_us')
    WHERE u.digest = 1 AND u.tg_chat IS NOT NULL AND (u.digest_day IS NULL OR u.digest_day <> ?)`, day);
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.id)) by.set(r.id, { id: r.id, chat: r.tg_chat, watch_id: null, watch_us: null });
    if (r.k) by.get(r.id)[r.k] = parse(r.v);
  }
  return [...by.values()].map(u => ({ ...u, syms: symbolsOf(u) }));
}
// watchlist IDX bawaan aplikasi dipakai bila pengguna belum pernah mengubah/menyinkronkan watchlist
const DEFAULT_WATCH = ['^JKSE', 'BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK', 'ASII.JK', 'GOTO.JK', 'ADRO.JK', 'ANTM.JK', 'UNVR.JK'];
const symbolsOf = u => u.watch_id == null && u.watch_us == null ? DEFAULT_WATCH : watchSymbols(u.watch_id, u.watch_us);

/** Dipanggil cron tiap 5 menit. Tidak melakukan apa-apa di luar jendela pagi hari bursa. */
export async function runDigest(env, t = wib(), spent = 0) {
  if (!env.DB || !env.TG_BOT_TOKEN) return;
  if (t.dow === 0 || t.dow === 6 || t.min < PREP_FROM || t.min >= SEND_UNTIL) return;
  const D = await db(env);
  const users = await digestUsers(D, t.day);
  if (!users.length) return;

  // 1) siapkan saham yang belum dihitung hari ini (yang dibutuhkan paling banyak pengguna lebih dulu)
  const need = new Map();
  users.forEach(u => u.syms.forEach(s => need.set(s, (need.get(s) || 0) + 1)));
  const syms = [...need.keys()];
  const st = await loadStates(D, syms);
  const todo = syms.filter(s => !ready(st[s], t.day)).sort((a, b) => need.get(b) - need.get(a) || a.localeCompare(b));
  // `spent` = subrequest yang sudah dipakai cek alert di putaran cron yang sama (batas 50 dibagi berdua)
  let used = +spent || 0;
  for (const s of todo.slice(0, PREP_PER_TICK)) {
    const full = COST_TECH + (hasFundamentals(s) && fairStale(st[s]) ? COST_FAIR : 0);
    if (used && used + COST_TECH > BUDGET) break;
    const r = await prepare(D, s, st[s], t.day, { fair: used + full <= BUDGET });
    used += r.cost;
    st[s] = r.st;
  }
  if (used > spent) console.log('ringkasan: disiapkan', used - spent, 'perkiraan subrequest');
  if (t.min < SEND_FROM) return;

  // 2) kirim
  let sent = 0;
  const site = `https://${hostOf(env)}/`;
  for (const u of users) {
    if (sent >= SEND_PER_TICK || used + sent >= BUDGET + 8) break;
    if (t.min < SEND_FORCE && !u.syms.every(s => ready(st[s], t.day))) continue;
    // tandai dulu supaya tidak terkirim dua kali bila putaran berikutnya tumpang tindih
    const claim = await run(D, 'UPDATE users SET digest_day = ? WHERE id = ? AND (digest_day IS NULL OR digest_day <> ?)', t.day, u.id, t.day);
    if (!claim.meta || !claim.meta.changes) continue;
    const list = u.syms.map(sym => ({ sym, a: st[sym] && st[sym].sig ? st[sym] : null }));
    const res = await tgSend(env, u.chat, buildMessage(list, { site, morning: true }));
    sent++;
    // bot diblokir / chat tidak ada: matikan ringkasan supaya tidak dicoba terus
    if (!res.ok && /blocked|not found|deactivated/i.test(res.description || '')) await run(D, 'UPDATE users SET digest = 0 WHERE id = ?', u.id);
  }
  if (sent) console.log('ringkasan terkirim', sent);
}

/** Perintah bot /ringkasan, /ringkasan_nyala, /ringkasan_mati (dipanggil dari tgWebhook di worker/akun.js). */
export async function digestCommand(env, D, user, chat, text) {
  const arg = (text.match(/^\/ringkasan(?:_(nyala|mati|on|off))?(?:@\w+)?(?:\s+(\w+))?/i) || []).slice(1).find(Boolean) || '';
  const site = `https://${hostOf(env)}/`;
  if (/^(nyala|on|aktif)$/i.test(arg)) {
    await run(D, 'UPDATE users SET digest = 1 WHERE id = ?', user.id);
    return tgSend(env, chat, '☀️ Ringkasan pagi dinyalakan. Setiap hari bursa sekitar pukul 08:00 WIB kamu akan menerima ringkasan watchlist: sinyal, pola baru, valuasi, dan pergerakan besar.\n\nKetik /ringkasan_mati untuk berhenti, atau /ringkasan untuk melihatnya sekarang.');
  }
  if (/^(mati|off)$/i.test(arg)) {
    await run(D, 'UPDATE users SET digest = 0 WHERE id = ?', user.id);
    return tgSend(env, chat, '🌙 Ringkasan pagi dimatikan. Ketik /ringkasan_nyala untuk menyalakan lagi.');
  }
  if (user.digest_req && Date.now() - user.digest_req < REQ_GAP) return tgSend(env, chat, 'Ringkasan baru saja dibuat. Coba lagi 2 menit lagi ya.');
  await run(D, 'UPDATE users SET digest_req = ? WHERE id = ?', Date.now(), user.id);

  const rows = await all(D, "SELECT k, v FROM kv WHERE user_id = ? AND k IN ('watch_id', 'watch_us')", user.id);
  const u = { watch_id: null, watch_us: null };
  rows.forEach(r => { u[r.k] = parse(r.v); });
  const syms = symbolsOf(u);
  if (!syms.length) return tgSend(env, chat, `Watchlist kamu masih kosong. Tambahkan saham di <a href="${site}">GetStock</a> (pastikan sudah masuk akun supaya tersinkron).`);

  // pakai data yang dihitung kurang dari 30 menit lalu; sisanya dihitung ulang sebanyak batas subrequest
  const t = wib(), st = await loadStates(D, syms);
  let used = 0, n = 0;
  for (const s of syms) {
    const cur = st[s];
    if (cur && cur.sig && Date.now() - cur.t < 30 * 60e3) continue;
    if (used + COST_TECH > BUDGET || n++ >= PREP_PER_TICK) break;
    const fairCost = hasFundamentals(s) && fairStale(cur) ? COST_FAIR : 0;
    const r = await prepare(D, s, cur, t.day, { fair: used + COST_TECH + fairCost <= BUDGET, ttl: 300 });
    used += r.cost;
    if (r.a) st[s] = r.a;
  }
  const list = syms.map(sym => ({ sym, a: st[sym] && st[sym].sig ? st[sym] : null }));
  let msg = buildMessage(list, { site });
  if (list.some(x => !x.a)) msg += '\n\n⏳ Sebagian saham belum sempat dihitung. Ketik /ringkasan lagi 2 menit lagi untuk melengkapinya.';
  if (!user.digest) msg += '\n\n💡 Mau dikirimi otomatis tiap pagi 08:00 WIB? Ketik /ringkasan_nyala';
  return tgSend(env, chat, msg);
}
