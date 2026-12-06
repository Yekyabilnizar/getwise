/**
 * GetStock – akun, sinkronisasi cloud, dan alert harga lewat Telegram/email.
 *
 * Penyimpanan: Cloudflare D1 (binding DB). Tabel dibuat otomatis saat pertama dipakai.
 * Login: (1) Telegram – situs membuat kode, pengguna menekan Start di bot, bot menautkan chat ke akun;
 *        (2) email magic link (opsional, butuh RESEND_API_KEY).
 * Sesi: token acak di localStorage browser (header Authorization: Bearer), disimpan di D1 sebagai hash SHA-256.
 *
 * Pengaturan Worker (Settings → Variables and secrets):
 *   TG_BOT_TOKEN    (Secret)  token bot dari @BotFather. Webhook dipasang otomatis.
 *   RESEND_API_KEY  (Secret)  opsional, untuk login & alert lewat email (resend.com).
 *   MAIL_FROM       (Text)    opsional, mis. "GetStock <alert@getcomput.com>" (domain harus terverifikasi di Resend).
 *
 *   GET  /api/akun/config            fitur yang aktif di server
 *   POST /api/akun/tg/start          buat kode login/tautan Telegram -> { code, url }
 *   GET  /api/akun/tg/poll?code=     { status: 'pending' | 'ok' | 'expired', token?, user? }
 *   POST /api/akun/tg/webhook        dipanggil Telegram
 *   POST /api/akun/email/start       { email } -> kirim tautan masuk
 *   POST /api/akun/email/verify      { code } -> { token, user }
 *   POST /api/akun/email/daftar      { email, password } -> buat akun (atau tambahkan email + kata sandi ke akun yang sedang masuk)
 *   POST /api/akun/email/masuk       { email, password } -> { token, user }
 *   POST /api/akun/email/lupa        { email } -> kirim tautan atur ulang kata sandi lewat Telegram (atau email bila Resend aktif)
 *   POST /api/akun/email/reset       { code, password } -> atur kata sandi baru, lalu masuk
 *   POST /api/akun/password          { old?, password } -> atur / ubah kata sandi akun yang sedang masuk
 *   PATCH /api/akun/profil           { username?, avatar? (data URL JPEG/PNG/WebP ≤ 60 KB, null = hapus) }
 *   GET  /api/akun/foto/<id>?v=      foto profil (disimpan di D1, di-cache browser 1 tahun; v berganti tiap foto baru)
 *   GET  /api/akun/me                profil;  PATCH: { notif_tg, notif_email, digest };  DELETE: hapus akun & semua data
 *   POST /api/akun/logout
 *   GET  /api/akun/data              { items: { key: { v, t } }, hits: [...] }
 *   PUT  /api/akun/data              { items: { key: { v, t } } }  (yang lebih baru menang)
 *   POST /api/akun/alert-hit         alert tercapai saat halaman terbuka -> kirim notifikasi sekarang
 *   /api/akun/push/*                 notifikasi push aplikasi HP (PWA), lihat worker/push.js
 *
 * Cron (wrangler.jsonc → triggers.crons) memanggil runAlerts(): cek harga alert aktif semua pengguna dan kirim notifikasi.
 * Ringkasan watchlist pagi lewat Telegram (users.digest, tabel digest_sym): worker/ringkasan.js.
 */
import { chart } from './getstock.js';
import { digestCommand } from './ringkasan.js';
import { PUSH_SCHEMA, PUSH_CRON_MAX, pushUser, pushRoute } from './push.js';

export const SYNC_KEYS = ['watch_id', 'watch_us', 'pf', 'alerts', 'screeners', 'tx'];
const MAX_VALUE = 60000;           // byte per kunci
const MAX_TX = 250000;             // riwayat transaksi boleh lebih besar (±1.500 transaksi)
const SESSION_DAYS = 365;
const CODE_MIN = { tg: 10, email: 20 };
const CRON_MAX_SYMBOLS = 30;       // batas 50 subrequest eksternal per eksekusi (paket gratis)
const CRON_MAX_SENDS = 15;
const CRON_EXT_BUDGET = 44;        // subrequest eksternal (Yahoo + Telegram/email) untuk alert; sisanya untuk ringkasan pagi
const SYM = /^[A-Za-z0-9.^=\-]{1,20}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ ok: false, error }, status);
const now = () => Date.now();
const enc = new TextEncoder();

function randomId(bytes = 18) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sha256(s) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}
export const hostOf = env => env.STOCK_HOST || 'stock.getcomput.com';
const short = s => String(s).replace(/\.JK$/, '');
const escHtml = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, cur) => {
  if (v == null || !isFinite(v)) return '-';
  const d = cur === 'IDR' || Math.abs(v) >= 10000 ? 0 : 2;
  return Number(v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
};

/* ---------------- database ---------------- */
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, tg_chat TEXT UNIQUE, tg_name TEXT, notif_tg INTEGER NOT NULL DEFAULT 1, notif_email INTEGER NOT NULL DEFAULT 1, created INTEGER)',
  'CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER, expires INTEGER)',
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)',
  'CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT, user_id TEXT, status TEXT NOT NULL, created INTEGER, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS kv (user_id TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (user_id, k))',
  'CREATE INDEX IF NOT EXISTS kv_k ON kv(k)',
  'CREATE TABLE IF NOT EXISTS hits (user_id TEXT NOT NULL, alert_id INTEGER NOT NULL, armed INTEGER NOT NULL, price REAL, t INTEGER, PRIMARY KEY (user_id, alert_id, armed))',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)',
  'CREATE TABLE IF NOT EXISTS digest_sym (sym TEXT PRIMARY KEY, day TEXT NOT NULL, data TEXT NOT NULL, t INTEGER)',
  ...PUSH_SCHEMA,
];
// kolom yang ditambahkan setelah tabel users dibuat (ringkasan pagi): ditambahkan sekali bila belum ada
const USER_COLS = { digest: 'INTEGER NOT NULL DEFAULT 0', digest_day: 'TEXT', digest_req: 'INTEGER', pw: 'TEXT', username: 'TEXT', avatar: 'TEXT', avatar_v: 'INTEGER' };
async function migrate(D) {
  const have = new Set(((await D.prepare('PRAGMA table_info(users)').all()).results || []).map(c => c.name));
  for (const [c, def] of Object.entries(USER_COLS)) if (!have.has(c)) await D.prepare(`ALTER TABLE users ADD COLUMN ${c} ${def}`).run();
  await D.prepare('CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username)').run(); // username disimpan huruf kecil
}
let schemaReady = null;
export function db(env) {
  if (!env.DB) throw Object.assign(new Error('Akun belum aktif di server (database belum terpasang).'), { status: 503 });
  if (!schemaReady) schemaReady = env.DB.batch(SCHEMA.map(q => env.DB.prepare(q))).then(() => migrate(env.DB)).catch(e => { schemaReady = null; throw e; });
  return schemaReady.then(() => env.DB);
}
export const one = (D, q, ...a) => D.prepare(q).bind(...a).first();
export const all = async (D, q, ...a) => (await D.prepare(q).bind(...a).all()).results || [];
export const run = (D, q, ...a) => D.prepare(q).bind(...a).run();
async function metaGet(D, k) { const r = await one(D, 'SELECT v FROM meta WHERE k = ?', k); return r ? r.v : null; }
const metaSet = (D, k, v) => run(D, 'INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v);

const publicUser = u => u && ({
  id: u.id, email: u.email || null, telegram: u.tg_chat ? (u.tg_name || 'Telegram') : null,
  notif_tg: !!u.notif_tg, notif_email: !!u.notif_email, digest: !!u.digest, password: !!u.pw,
  username: u.username || null, avatar: u.avatar_v ? `/api/akun/foto/${u.id}?v=${u.avatar_v}` : null,
});

async function newSession(D, userId) {
  const token = randomId(32);
  await run(D, 'INSERT INTO sessions (hash, user_id, created, expires) VALUES (?, ?, ?, ?)', await sha256(token), userId, now(), now() + SESSION_DAYS * 864e5);
  return token;
}
async function authUser(D, request) {
  const m = (request.headers.get('authorization') || '').match(/^Bearer\s+([\w-]{20,80})$/);
  if (!m) return null;
  const hash = await sha256(m[1]);
  const u = await one(D, 'SELECT u.*, s.hash AS shash FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ?', hash, now());
  return u || null;
}
async function createUser(D, fields) {
  const id = randomId(12);
  await run(D, 'INSERT INTO users (id, email, tg_chat, tg_name, created) VALUES (?, ?, ?, ?, ?)', id, fields.email || null, fields.tg_chat || null, fields.tg_name || null, now());
  return one(D, 'SELECT * FROM users WHERE id = ?', id);
}
// gabungkan akun `from` ke `into` (data `into` diutamakan bila kunci sama)
async function mergeUsers(D, from, into) {
  await D.batch([
    D.prepare('INSERT OR IGNORE INTO kv (user_id, k, v, t) SELECT ?, k, v, t FROM kv WHERE user_id = ?').bind(into, from),
    D.prepare('DELETE FROM kv WHERE user_id = ?').bind(from),
    D.prepare('INSERT OR IGNORE INTO hits (user_id, alert_id, armed, price, t) SELECT ?, alert_id, armed, price, t FROM hits WHERE user_id = ?').bind(into, from),
    D.prepare('DELETE FROM hits WHERE user_id = ?').bind(from),
    D.prepare('UPDATE sessions SET user_id = ? WHERE user_id = ?').bind(into, from),
    D.prepare('UPDATE push_subs SET user_id = ? WHERE user_id = ?').bind(into, from),
    D.prepare('DELETE FROM users WHERE id = ?').bind(from),
  ]);
}

/* ---------------- Telegram ---------------- */
const tgSecret = token => sha256('getstock-webhook:' + token).then(h => h.slice(0, 48));
async function tgApi(env, method, body) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) console.log('telegram', method, r.status, j.description);
    return j;
  } catch (e) { console.log('telegram', method, e && e.message); return { ok: false }; }
}
export const tgSend = (env, chat, html) => tgApi(env, 'sendMessage', { chat_id: chat, text: html, parse_mode: 'HTML', disable_web_page_preview: true });

const TG_CMDS = [
  { command: 'ringkasan', description: 'Ringkasan watchlist sekarang' },
  { command: 'alert', description: 'Lihat alert harga yang aktif' },
  { command: 'ringkasan_nyala', description: 'Kirim ringkasan watchlist tiap pagi 08:00 WIB' },
  { command: 'ringkasan_mati', description: 'Berhenti kirim ringkasan pagi' },
  { command: 'mati', description: 'Matikan notifikasi alert Telegram' },
  { command: 'nyala', description: 'Nyalakan lagi notifikasi alert Telegram' },
];
// Pasang webhook & ambil username bot (sekali per token). Dipanggil dari config dan cron.
async function ensureTelegram(env, D) {
  if (!env.TG_BOT_TOKEN) return null;
  const tokHash = (await sha256(env.TG_BOT_TOKEN)).slice(0, 16);
  const url = `https://${hostOf(env)}/api/akun/tg/webhook`;
  let m = null;
  try { m = JSON.parse((await metaGet(D, 'tg')) || 'null'); } catch {}
  if (m && m.tokHash === tokHash && m.url === url && m.username && m.cmds === TG_CMDS.length) return m.username;
  const me = await tgApi(env, 'getMe');
  if (!me.ok) return null;
  const set = await tgApi(env, 'setWebhook', { url, secret_token: await tgSecret(env.TG_BOT_TOKEN), allowed_updates: ['message'], drop_pending_updates: true });
  if (!set.ok) return me.result.username;
  await tgApi(env, 'setMyCommands', { commands: TG_CMDS });
  await metaSet(D, 'tg', JSON.stringify({ tokHash, url, username: me.result.username, cmds: TG_CMDS.length }));
  return me.result.username;
}

async function tgWebhook(request, env, D) {
  if (!env.TG_BOT_TOKEN) return fail('Telegram belum dikonfigurasi.', 503);
  if (request.headers.get('x-telegram-bot-api-secret-token') !== await tgSecret(env.TG_BOT_TOKEN)) return fail('Tidak diizinkan.', 403);
  const upd = await request.json().catch(() => null);
  const msg = upd && upd.message;
  if (!msg || !msg.chat || msg.chat.type !== 'private' || typeof msg.text !== 'string') return json({ ok: true });
  const chat = String(msg.chat.id);
  const from = msg.from || {};
  const name = from.username ? '@' + from.username : [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 60) || 'Telegram';
  const site = `https://${hostOf(env)}/`;
  const text = msg.text.trim();
  const user = await one(D, 'SELECT * FROM users WHERE tg_chat = ?', chat);

  const start = text.match(/^\/start(?:@\w+)?(?:\s+([\w-]{8,40}))?$/);
  if (start && start[1]) {
    const c = await one(D, "SELECT * FROM codes WHERE code = ? AND kind = 'tg'", start[1]);
    if (!c || c.status !== 'pending' || c.expires < now()) {
      await tgSend(env, chat, `Kode masuk sudah kedaluwarsa atau sudah dipakai. Buka <a href="${site}">GetStock</a> lalu tekan <b>Masuk dengan Telegram</b> lagi.`);
      return json({ ok: true });
    }
    let uid;
    if (c.user_id) { // menautkan Telegram ke akun yang sedang masuk (mis. akun email)
      if (user && user.id !== c.user_id) {
        if (user.email) {
          await run(D, "UPDATE codes SET status = 'conflict' WHERE code = ?", c.code);
          await tgSend(env, chat, 'Telegram ini sudah terhubung ke akun GetStock lain yang memakai email. Keluar dari akun itu dulu, atau hapus akunnya, lalu coba lagi.');
          return json({ ok: true });
        }
        await mergeUsers(D, user.id, c.user_id);
      }
      await run(D, 'UPDATE users SET tg_chat = ?, tg_name = ?, notif_tg = 1 WHERE id = ?', chat, name, c.user_id);
      uid = c.user_id;
      await tgSend(env, chat, `✅ Telegram terhubung ke akun GetStock kamu. Alert harga akan dikirim ke sini walau browser ditutup.\n\nKetik /alert untuk melihat alert aktif.`);
    } else {
      const u = user || await createUser(D, { tg_chat: chat, tg_name: name });
      if (user && user.tg_name !== name) await run(D, 'UPDATE users SET tg_name = ? WHERE id = ?', name, user.id);
      uid = u.id;
      await tgSend(env, chat, `✅ Berhasil masuk ke GetStock${user ? '' : ' (akun baru dibuat)'}. Kembali ke browser, halaman akan lanjut sendiri.\n\nAlert harga akan dikirim ke chat ini walau browser ditutup. Ketik /alert untuk melihat alert aktif.`);
    }
    await run(D, "UPDATE codes SET status = 'ok', user_id = ? WHERE code = ?", uid, c.code);
    return json({ ok: true });
  }
  if (!user) {
    await tgSend(env, chat, `Halo! Ini bot notifikasi <b>GetStock</b>.\n\nUntuk menghubungkan, buka <a href="${site}">${escHtml(hostOf(env))}</a>, tekan <b>Akun</b> → <b>Masuk dengan Telegram</b>.`);
    return json({ ok: true });
  }
  if (/^\/ringkasan/i.test(text)) {
    await digestCommand(env, D, user, chat, text);
  } else if (/^\/mati\b/.test(text)) {
    await run(D, 'UPDATE users SET notif_tg = 0 WHERE id = ?', user.id);
    await tgSend(env, chat, '🔕 Notifikasi alert Telegram dimatikan. Ketik /nyala untuk menyalakan lagi. (Ringkasan pagi diatur terpisah lewat /ringkasan_mati.)');
  } else if (/^\/nyala\b/.test(text)) {
    await run(D, 'UPDATE users SET notif_tg = 1 WHERE id = ?', user.id);
    await tgSend(env, chat, '🔔 Notifikasi Telegram menyala lagi.');
  } else if (/^\/alert\b/.test(text)) {
    const act = await activeAlerts(D, user.id);
    await tgSend(env, chat, act.length
      ? '<b>Alert aktif</b>\n' + act.map(a => `• ${escHtml(short(a.s))} ${a.dir === 'above' ? 'naik ke ≥' : 'turun ke ≤'} ${fmt(a.px, a.s.endsWith('.JK') ? 'IDR' : '')}`).join('\n') + `\n\nUbah alert di <a href="${site}#portofolio">GetStock</a>.`
      : `Belum ada alert aktif. Pasang alert di <a href="${site}#portofolio">GetStock → Portofolio &amp; alert</a>.`);
  } else {
    await tgSend(env, chat, `Akun ini terhubung ke GetStock${user.notif_tg ? '' : ' (notifikasi sedang dimatikan)'}.\n\n/ringkasan – ringkasan watchlist sekarang\n/ringkasan_nyala – kirim ringkasan tiap pagi 08:00 WIB${user.digest ? ' (sedang aktif)' : ''}\n/ringkasan_mati – berhenti ringkasan pagi\n/alert – lihat alert aktif\n/mati – matikan notifikasi alert\n/nyala – nyalakan notifikasi alert`);
  }
  return json({ ok: true });
}

/* ---------------- email (Resend) ---------------- */
/* ---------- kata sandi (PBKDF2-SHA256; iterasi disimpan di hash supaya bisa dinaikkan nanti) ---------- */
// 25.000 iterasi ≈ 5 ms CPU: aman untuk batas CPU Workers gratis (10 ms). Percobaan salah dibatasi per email.
const PW_ITER = 25000, PW_MIN = 8, PW_MAX = 200;
const b64 = u8 => btoa(String.fromCharCode(...u8));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(password, salt, iter) {
  const k = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256));
}
async function hashPw(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PW_ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, PW_ITER))}`;
}
async function checkPw(password, stored) {
  const [alg, iter, salt, hash] = String(stored || '').split('$');
  if (alg !== 'pbkdf2' || !hash) { await pbkdf2(password, new Uint8Array(16), PW_ITER); return false; } // waktu sama walau akun tidak ada
  const a = await pbkdf2(password, unb64(salt), +iter), b = unb64(hash);
  let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a[i] ^ (b[i] || 0);
  return d === 0;
}
function pwError(pw) {
  if (typeof pw !== 'string' || pw.length < PW_MIN) return `Kata sandi minimal ${PW_MIN} karakter.`;
  if (pw.length > PW_MAX) return 'Kata sandi terlalu panjang.';
  return null;
}
const failsOf = async (D, email) => (await one(D, "SELECT COUNT(*) AS n FROM codes WHERE kind = 'fail' AND email = ? AND created > ?", email, now() - 15 * 6e4)).n;
const addFail = (D, email) => run(D, "INSERT INTO codes (code, kind, email, status, created, expires) VALUES (?, 'fail', ?, 'x', ?, ?)", randomId(12), email, now(), now() + 36e5);

const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
async function sendEmail(env, to, subject, html, text) {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM || 'GetStock <alert@getcomput.com>', to: [to], subject, html, text }),
    });
    if (!r.ok) console.log('resend', r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.log('resend', e && e.message); return false; }
}
const mailWrap = (title, body) => `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:20px;color:#1B1748"><h2 style="margin:0 0 12px">${title}</h2>${body}<p style="color:#888;font-size:12px;margin-top:24px">GetStock · keluarga GetComput</p></div>`;

/* ---------------- alert ---------------- */
const validAlert = a => a && SYM.test(a.s || '') && (a.dir === 'above' || a.dir === 'below') && isFinite(a.px) && Number.isFinite(+a.id);
const armedOf = a => +(a.armed || a.id);
async function activeAlerts(D, userId) {
  const row = await one(D, "SELECT v FROM kv WHERE user_id = ? AND k = 'alerts'", userId);
  let list = []; try { list = JSON.parse(row ? row.v : '[]'); } catch {}
  if (!Array.isArray(list)) return [];
  const hits = new Set((await all(D, 'SELECT alert_id, armed FROM hits WHERE user_id = ?', userId)).map(h => h.alert_id + ':' + h.armed));
  return list.filter(a => validAlert(a) && a.on !== false && !hits.has(+a.id + ':' + armedOf(a)));
}
function alertText(a, price, cur) {
  return `${short(a.s)} ${a.dir === 'above' ? 'naik ke' : 'turun ke'} ${fmt(price, cur)} (target ${a.dir === 'above' ? '≥' : '≤'} ${fmt(a.px, cur)})`;
}
// catat alert tercapai (sekali per alert per kali diaktifkan) lalu kirim notifikasi.
// Return false bila sudah pernah terkirim, selain itu jumlah permintaan keluar (Telegram/email/push) + 1.
async function fire(env, D, user, a, price, cur, pushMax) {
  const r = await run(D, 'INSERT OR IGNORE INTO hits (user_id, alert_id, armed, price, t) VALUES (?, ?, ?, ?, ?)', user.id, +a.id, armedOf(a), price, now());
  if (!r.meta || !r.meta.changes) return false;
  const msg = alertText(a, price, cur);
  const link = `https://${hostOf(env)}/#${encodeURIComponent(a.s)}`;
  const jobs = [];
  if (user.tg_chat && user.notif_tg && env.TG_BOT_TOKEN) jobs.push(tgSend(env, user.tg_chat, `🔔 <b>Alert GetStock</b>\n${escHtml(msg)}\n\n<a href="${link}">Buka grafik ${escHtml(short(a.s))}</a>`));
  if (user.email && user.notif_email && env.RESEND_API_KEY) jobs.push(sendEmail(env, user.email, `🔔 Alert ${short(a.s)}: ${msg}`,
    mailWrap('Alert harga tercapai', `<p style="font-size:16px">${escHtml(msg)}</p><p><a href="${link}">Buka grafik ${escHtml(short(a.s))} di GetStock</a></p><p style="color:#888;font-size:12px">Harga dari Yahoo Finance; saham IDX bisa tertunda sekitar 10 menit. Atur notifikasi di menu Akun GetStock.</p>`),
    `${msg}\n\n${link}`));
  // notifikasi aplikasi HP (PWA); tag sama dengan notifikasi di halaman supaya tidak dobel
  const push = pushUser(env, D, user.id, { title: `🔔 Alert ${short(a.s)}`, body: msg, url: `/#${encodeURIComponent(a.s)}`, tag: `alert-${+a.id}-${armedOf(a)}` }, pushMax ? { max: pushMax } : undefined)
    .then(r => r.n, e => { console.log('push alert', e && e.message); return 0; });
  const [, n] = await Promise.all([Promise.allSettled(jobs), push]);
  return 1 + jobs.length + n;
}

// Jam bursa (UTC) dengan sedikit kelonggaran. IDX 09:00–16:15 WIB; AS 09:30–16:00 New York (EDT/EST).
function marketOpen(sym, d = new Date()) {
  const day = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const wk = day >= 1 && day <= 5;
  if (/\.JK$|^\^JK/.test(sym)) return wk && m >= 115 && m <= 560;
  if (/^[A-Z]{1,5}([.-][AB])?$/.test(sym) || /^\^(GSPC|IXIC|DJI|RUT|NDX|VIX)$/.test(sym)) return wk && m >= 805 && m <= 1265;
  return true; // kripto, valas, dll.
}

export async function runAlerts(env) {
  if (!env.DB) return 0;
  const D = await db(env);
  try { await ensureTelegram(env, D); } catch (e) { console.log('tg setup', e && e.message); }
  // bersih-bersih kode & sesi kedaluwarsa cukup sejam sekali (tiap kali dijalankan, kedua tabel dibaca penuh)
  if (new Date().getUTCMinutes() < 5) {
    await run(D, 'DELETE FROM codes WHERE expires < ?', now() - 864e5);
    await run(D, 'DELETE FROM sessions WHERE expires < ?', now());
  }

  const rows = await all(D, `SELECT u.id, u.email, u.tg_chat, u.notif_tg, u.notif_email, kv.v FROM kv JOIN users u ON u.id = kv.user_id
    WHERE kv.k = 'alerts' AND ((u.tg_chat IS NOT NULL AND u.notif_tg = 1) OR (u.email IS NOT NULL AND u.notif_email = 1)
      OR EXISTS (SELECT 1 FROM push_subs ps WHERE ps.user_id = u.id))`);
  if (!rows.length) return 0;
  // hanya riwayat alert milik pengguna di atas (lewat indeks), bukan seluruh tabel hits
  const hitRows = await all(D, "SELECT user_id, alert_id, armed FROM hits WHERE user_id IN (SELECT user_id FROM kv WHERE k = 'alerts')");
  const hit = new Set(hitRows.map(h => `${h.user_id}:${h.alert_id}:${h.armed}`));
  const jobs = []; // { user, a }
  for (const r of rows) {
    let list; try { list = JSON.parse(r.v); } catch { continue; }
    if (!Array.isArray(list)) continue;
    for (const a of list) if (validAlert(a) && a.on !== false && !hit.has(`${r.id}:${+a.id}:${armedOf(a)}`)) jobs.push({ user: r, a: { ...a, s: a.s.toUpperCase(), px: +a.px } });
  }
  const d = new Date();
  let syms = [...new Set(jobs.map(j => j.a.s))].filter(s => marketOpen(s, d)).sort();
  if (!syms.length) return 0;
  if (syms.length > CRON_MAX_SYMBOLS) { // bergiliran supaya semua simbol kebagian
    const off = (+(await metaGet(D, 'cron_off')) || 0) % syms.length;
    syms = [...syms.slice(off), ...syms.slice(0, off)].slice(0, CRON_MAX_SYMBOLS);
    await metaSet(D, 'cron_off', String(off + CRON_MAX_SYMBOLS));
  }
  const px = {};
  await Promise.all(syms.map(async s => {
    try { const q = await chart(s, '5d', '1d', null, 60); if (q.price != null) px[s] = { price: q.price, cur: q.currency }; }
    catch (e) { console.log('cron price', s, e && e.message); }
  }));
  let sent = 0, used = 0;
  for (const { user, a } of jobs) {
    const q = px[a.s];
    if (!q) continue;
    if ((a.dir === 'above' && q.price >= a.px) || (a.dir === 'below' && q.price <= a.px)) {
      // sisanya dikirim pada putaran berikutnya (tiap alert = Telegram + email + push ke maks. 3 perangkat)
      if (sent >= CRON_MAX_SENDS || syms.length + used + 2 + PUSH_CRON_MAX > CRON_EXT_BUDGET) break;
      const n = await fire(env, D, user, a, q.price, q.cur, PUSH_CRON_MAX);
      if (n) { sent++; used += n - 1; }
    }
  }
  if (sent) console.log('alert terkirim', sent);
  return syms.length + used; // subrequest terpakai, diteruskan ke runDigest
}

/* ---------------- HTTP ---------------- */
async function body(request) {
  if (+(request.headers.get('content-length') || 0) > 700000) throw Object.assign(new Error('Data terlalu besar.'), { status: 413 });
  try { return await request.json(); } catch { throw Object.assign(new Error('Format data tidak valid.'), { status: 400 }); }
}

async function route(request, env, url) {
  const p = url.pathname.replace(/^\/api\/akun\/?/, '');
  const M = request.method;
  if (p === 'config') {
    const out = { ok: true, db: !!env.DB, telegram: null, email: !!(env.DB && env.RESEND_API_KEY), password: !!env.DB };
    if (env.DB && env.TG_BOT_TOKEN) { try { out.telegram = await ensureTelegram(env, await db(env)); } catch (e) { console.log('tg config', e && e.message); } }
    return json(out);
  }
  const D = await db(env);
  if (p === 'tg/webhook' && M === 'POST') return tgWebhook(request, env, D);
  if (p === 'push/key' && M === 'GET') return pushRoute('key', request, env, D, null, body);
  const foto = p.match(/^foto\/([\w-]{6,40})$/);
  if (foto && M === 'GET') {
    const r = await one(D, 'SELECT avatar FROM users WHERE id = ?', foto[1]);
    const m = r && r.avatar && r.avatar.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) return new Response('Tidak ditemukan', { status: 404, headers: { 'cache-control': 'no-store' } });
    return new Response(Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)), { headers: { 'content-type': m[1], 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  }

  // hanya terima permintaan tulis dari situs sendiri
  const origin = request.headers.get('origin');
  if (M !== 'GET' && origin && new URL(origin).host !== url.host) return fail('Asal permintaan tidak valid.', 403);
  const user = await authUser(D, request);
  if (p.startsWith('push/')) return pushRoute(p.slice(5), request, env, D, user, body);

  if (p === 'tg/start' && M === 'POST') {
    if (!env.TG_BOT_TOKEN) return fail('Login Telegram belum aktif di server.', 503);
    const bot = await ensureTelegram(env, D);
    if (!bot) return fail('Bot Telegram belum siap. Coba lagi sebentar.', 503);
    const code = randomId(15);
    await run(D, "INSERT INTO codes (code, kind, user_id, status, created, expires) VALUES (?, 'tg', ?, 'pending', ?, ?)", code, user ? user.id : null, now(), now() + CODE_MIN.tg * 6e4);
    return json({ ok: true, code, url: `https://t.me/${bot}?start=${code}`, expiresIn: CODE_MIN.tg * 60 });
  }
  if (p === 'tg/poll' && M === 'GET') {
    const code = url.searchParams.get('code') || '';
    const c = await one(D, "SELECT * FROM codes WHERE code = ? AND kind = 'tg'", code);
    if (!c) return fail('Kode tidak ditemukan.', 404);
    if (c.status === 'conflict') { await run(D, "UPDATE codes SET status = 'used' WHERE code = ?", code); return json({ ok: false, status: 'conflict', error: 'Telegram itu sudah terhubung ke akun lain.' }); }
    if (c.status === 'pending') return json({ ok: true, status: c.expires < now() ? 'expired' : 'pending' });
    if (c.status !== 'ok') return json({ ok: false, status: 'expired' });
    const done = await run(D, "UPDATE codes SET status = 'used' WHERE code = ? AND status = 'ok'", code);
    if (!done.meta || !done.meta.changes) return json({ ok: false, status: 'expired' });
    const u = await one(D, 'SELECT * FROM users WHERE id = ?', c.user_id);
    if (!u) return json({ ok: false, status: 'expired' });
    const token = user && user.id === u.id ? null : await newSession(D, u.id); // sudah masuk: cukup tautkan
    return json({ ok: true, status: 'ok', token, user: publicUser(u) });
  }
  if (p === 'email/start' && M === 'POST') {
    if (!env.RESEND_API_KEY) return fail('Login email belum aktif di server.', 503);
    const d = await body(request);
    const email = String(d.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return fail('Format email tidak valid.');
    const hour = await one(D, "SELECT COUNT(*) AS n FROM codes WHERE kind = 'email' AND email = ? AND created > ?", email, now() - 36e5);
    const day = await one(D, "SELECT COUNT(*) AS n FROM codes WHERE kind = 'email' AND created > ?", now() - 864e5);
    if (hour.n >= 3) return fail('Terlalu sering. Cek kotak masuk (dan folder spam), atau coba lagi 1 jam lagi.', 429);
    if (day.n >= 80) return fail('Batas kirim email hari ini tercapai. Coba lagi besok atau masuk dengan Telegram.', 429);
    const code = randomId(24);
    await run(D, "INSERT INTO codes (code, kind, email, user_id, status, created, expires) VALUES (?, 'email', ?, ?, 'pending', ?, ?)", code, email, user ? user.id : null, now(), now() + CODE_MIN.email * 6e4);
    const link = `https://${hostOf(env)}/?masuk=${code}`;
    const ok = await sendEmail(env, email, user ? 'Konfirmasi email untuk GetStock' : 'Tautan masuk GetStock',
      mailWrap(user ? 'Konfirmasi email' : 'Masuk ke GetStock', `<p>Klik tombol di bawah untuk ${user ? 'menghubungkan email ini ke akun GetStock kamu' : 'masuk'}. Tautan berlaku ${CODE_MIN.email} menit dan hanya bisa dipakai sekali.</p><p><a href="${link}" style="display:inline-block;background:#4F46E5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${user ? 'Hubungkan email' : 'Masuk ke GetStock'}</a></p><p style="color:#888;font-size:12px">Kalau kamu tidak meminta ini, abaikan saja email ini.</p>`),
      `Buka tautan ini untuk ${user ? 'menghubungkan email' : 'masuk ke GetStock'} (berlaku ${CODE_MIN.email} menit):\n${link}`);
    if (!ok) return fail('Email belum bisa dikirim. Coba lagi nanti.', 502);
    return json({ ok: true });
  }
  if (p === 'email/verify' && M === 'POST') {
    const d = await body(request);
    const code = String(d.code || '');
    const c = await one(D, "SELECT * FROM codes WHERE code = ? AND kind = 'email'", code);
    if (!c || c.status !== 'pending' || c.expires < now()) return fail('Tautan sudah kedaluwarsa atau sudah dipakai. Minta tautan baru.', 410);
    await run(D, "UPDATE codes SET status = 'used' WHERE code = ?", code);
    const owner = await one(D, 'SELECT * FROM users WHERE email = ?', c.email);
    let u;
    if (c.user_id) { // tautkan email ke akun yang meminta
      if (owner && owner.id !== c.user_id) {
        if (owner.tg_chat) return fail('Email itu sudah dipakai akun GetStock lain.', 409);
        await mergeUsers(D, owner.id, c.user_id);
      }
      await run(D, 'UPDATE users SET email = ?, notif_email = 1 WHERE id = ?', c.email, c.user_id);
      u = await one(D, 'SELECT * FROM users WHERE id = ?', c.user_id);
    } else u = owner || await createUser(D, { email: c.email });
    if (!u) return fail('Akun tidak ditemukan.', 404);
    const token = user && user.id === u.id ? null : await newSession(D, u.id);
    return json({ ok: true, token, user: publicUser(u) });
  }

  /* ---------- email + kata sandi ---------- */
  if (p === 'email/daftar' && M === 'POST') {
    const d = await body(request);
    const email = String(d.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return fail('Format email tidak valid.');
    const bad = pwError(d.password); if (bad) return fail(bad);
    const owner = await one(D, 'SELECT * FROM users WHERE email = ?', email);
    if (owner && (!user || owner.id !== user.id)) return fail(owner.pw ? 'Email ini sudah terdaftar. Silakan masuk, atau pakai "Lupa kata sandi".' : 'Email ini sudah terhubung ke akun lain. Masuk lewat akun itu (mis. Telegram), lalu atur kata sandi di menu Akun.', 409);
    const pw = await hashPw(d.password);
    if (user) { // tambahkan email + kata sandi ke akun yang sedang masuk (mis. akun Telegram)
      if (user.email && user.email !== email) return fail('Akun ini sudah punya email lain.', 409);
      await run(D, 'UPDATE users SET email = ?, pw = ? WHERE id = ?', email, pw, user.id);
      return json({ ok: true, token: null, user: publicUser(await one(D, 'SELECT * FROM users WHERE id = ?', user.id)) });
    }
    const day = await one(D, 'SELECT COUNT(*) AS n FROM users WHERE created > ?', now() - 864e5);
    if (day.n >= 500) return fail('Pendaftaran hari ini sedang ramai. Coba lagi besok atau masuk dengan Telegram.', 429);
    const u = await createUser(D, { email });
    await run(D, 'UPDATE users SET pw = ? WHERE id = ?', pw, u.id);
    return json({ ok: true, token: await newSession(D, u.id), user: publicUser({ ...u, pw }) });
  }
  if (p === 'email/masuk' && M === 'POST') {
    const d = await body(request);
    const email = String(d.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email) || typeof d.password !== 'string' || d.password.length > PW_MAX) return fail('Email atau kata sandi salah.', 401);
    if (await failsOf(D, email) >= 8) return fail('Terlalu banyak percobaan. Tunggu 15 menit, atau pakai "Lupa kata sandi".', 429);
    const u = await one(D, 'SELECT * FROM users WHERE email = ?', email);
    if (!(await checkPw(d.password, u && u.pw))) {
      await addFail(D, email);
      return fail(u && !u.pw ? 'Akun ini belum punya kata sandi. Masuk dengan Telegram, lalu atur kata sandi di menu Akun.' : 'Email atau kata sandi salah.', 401);
    }
    return json({ ok: true, token: await newSession(D, u.id), user: publicUser(u) });
  }
  if (p === 'email/lupa' && M === 'POST') {
    const d = await body(request);
    const email = String(d.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return fail('Format email tidak valid.');
    const generic = 'Kalau email itu terdaftar dan terhubung ke Telegram' + (env.RESEND_API_KEY ? ' atau bisa menerima email' : '') + ', tautan atur ulang kata sandi sudah dikirim (berlaku 30 menit).';
    const u = await one(D, 'SELECT * FROM users WHERE email = ?', email);
    if (!u) return json({ ok: true, message: generic });
    const recent = await one(D, "SELECT COUNT(*) AS n FROM codes WHERE kind = 'reset' AND user_id = ? AND created > ?", u.id, now() - 36e5);
    if (recent.n >= 3) return fail('Terlalu sering. Coba lagi 1 jam lagi.', 429);
    const canTg = u.tg_chat && env.TG_BOT_TOKEN, canMail = !!env.RESEND_API_KEY;
    if (!canTg && !canMail) return json({ ok: true, message: generic });
    const code = randomId(24);
    await run(D, "INSERT INTO codes (code, kind, email, user_id, status, created, expires) VALUES (?, 'reset', ?, ?, 'pending', ?, ?)", code, email, u.id, now(), now() + 30 * 6e4);
    const link = `https://${hostOf(env)}/?reset=${code}`;
    if (canTg) await tgSend(env, u.tg_chat, `🔑 Ada permintaan atur ulang kata sandi GetStock untuk <b>${escHtml(email)}</b>.\n\n<a href="${link}">Atur kata sandi baru</a> (berlaku 30 menit).\n\nKalau bukan kamu yang meminta, abaikan pesan ini.`);
    else await sendEmail(env, email, 'Atur ulang kata sandi GetStock', mailWrap('Atur ulang kata sandi', `<p>Klik tombol di bawah untuk membuat kata sandi baru. Tautan berlaku 30 menit dan hanya bisa dipakai sekali.</p><p><a href="${link}" style="display:inline-block;background:#4F46E5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Atur kata sandi baru</a></p><p style="color:#888;font-size:12px">Kalau kamu tidak meminta ini, abaikan saja email ini.</p>`), `Atur kata sandi baru (berlaku 30 menit):\n${link}`);
    return json({ ok: true, message: generic });
  }
  if (p === 'email/reset' && M === 'POST') {
    const d = await body(request);
    const bad = pwError(d.password); if (bad) return fail(bad);
    const c = await one(D, "SELECT * FROM codes WHERE code = ? AND kind = 'reset'", String(d.code || ''));
    if (!c || c.status !== 'pending' || c.expires < now()) return fail('Tautan sudah kedaluwarsa atau sudah dipakai. Minta tautan baru lewat "Lupa kata sandi".', 410);
    await run(D, "UPDATE codes SET status = 'used' WHERE code = ?", c.code);
    await run(D, 'UPDATE users SET pw = ? WHERE id = ?', await hashPw(d.password), c.user_id);
    await run(D, 'DELETE FROM sessions WHERE user_id = ?', c.user_id); // keluarkan sesi lama di perangkat lain
    const u = await one(D, 'SELECT * FROM users WHERE id = ?', c.user_id);
    if (!u) return fail('Akun tidak ditemukan.', 404);
    return json({ ok: true, token: await newSession(D, u.id), user: publicUser(u) });
  }

  if (!user) return fail('Silakan masuk dulu.', 401);

  if (p === 'password' && M === 'POST') {
    const d = await body(request);
    const bad = pwError(d.password); if (bad) return fail(bad);
    if (!user.email) return fail('Tambahkan email dulu.');
    if (user.pw && !(await checkPw(String(d.old || ''), user.pw))) return fail('Kata sandi lama salah.', 401);
    await run(D, 'UPDATE users SET pw = ? WHERE id = ?', await hashPw(d.password), user.id);
    await run(D, 'DELETE FROM sessions WHERE user_id = ? AND hash != ?', user.id, user.shash); // sesi lain dikeluarkan
    return json({ ok: true, user: publicUser({ ...user, pw: 'x' }) });
  }

  if (p === 'me') {
    if (M === 'GET') return json({ ok: true, user: publicUser(user) });
    if (M === 'PATCH') {
      const d = await body(request);
      if ('notif_tg' in d) await run(D, 'UPDATE users SET notif_tg = ? WHERE id = ?', d.notif_tg ? 1 : 0, user.id);
      if ('notif_email' in d) await run(D, 'UPDATE users SET notif_email = ? WHERE id = ?', d.notif_email ? 1 : 0, user.id);
      if ('digest' in d) await run(D, 'UPDATE users SET digest = ? WHERE id = ?', d.digest ? 1 : 0, user.id);
      return json({ ok: true, user: publicUser(await one(D, 'SELECT * FROM users WHERE id = ?', user.id)) });
    }
    if (M === 'DELETE') {
      await D.batch(['kv', 'hits', 'sessions', 'push_subs'].map(t => D.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(user.id))
        .concat([D.prepare('DELETE FROM codes WHERE user_id = ?').bind(user.id), D.prepare('DELETE FROM users WHERE id = ?').bind(user.id)]));
      return json({ ok: true });
    }
  }
  if (p === 'profil' && M === 'PATCH') {
    const d = await body(request);
    if ('username' in d) {
      const un = String(d.username || '').trim().replace(/^@/, '').toLowerCase();
      if (un && !/^[a-z0-9_.]{3,24}$/.test(un)) return fail('Username 3–24 karakter: huruf, angka, titik, atau garis bawah.');
      if (un) {
        const taken = await one(D, 'SELECT id FROM users WHERE username = ? AND id != ?', un, user.id);
        if (taken) return fail('Username itu sudah dipakai. Coba yang lain.', 409);
      }
      await run(D, 'UPDATE users SET username = ? WHERE id = ?', un || null, user.id);
    }
    if ('avatar' in d) {
      if (d.avatar === null || d.avatar === '') await run(D, 'UPDATE users SET avatar = NULL, avatar_v = NULL WHERE id = ?', user.id);
      else {
        const a = String(d.avatar);
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a)) return fail('Format foto tidak didukung.');
        if (a.length > 80000) return fail('Foto terlalu besar. Coba foto lain.', 413);
        await run(D, 'UPDATE users SET avatar = ?, avatar_v = ? WHERE id = ?', a, now(), user.id);
      }
    }
    return json({ ok: true, user: publicUser(await one(D, 'SELECT * FROM users WHERE id = ?', user.id)) });
  }
  if (p === 'logout' && M === 'POST') { await run(D, 'DELETE FROM sessions WHERE hash = ?', user.shash); return json({ ok: true }); }
  if (p === 'unlink' && M === 'POST') {
    const d = await body(request);
    if (d.what === 'telegram' && user.tg_chat) {
      if (!user.email || (!user.pw && !env.RESEND_API_KEY)) return fail('Atur email dan kata sandi dulu sebelum memutus Telegram, supaya tetap bisa masuk.');
      await run(D, 'UPDATE users SET tg_chat = NULL, tg_name = NULL WHERE id = ?', user.id);
    } else if (d.what === 'email' && user.email) {
      if (!user.tg_chat) return fail('Hubungkan Telegram dulu sebelum menghapus email, supaya tetap bisa masuk.');
      await run(D, 'UPDATE users SET email = NULL, pw = NULL WHERE id = ?', user.id);
    }
    return json({ ok: true, user: publicUser(await one(D, 'SELECT * FROM users WHERE id = ?', user.id)) });
  }
  if (p === 'data') {
    if (M === 'PUT') {
      const d = await body(request);
      const items = d && typeof d.items === 'object' ? d.items : {};
      const stmts = [];
      for (const k of Object.keys(items)) {
        if (!SYNC_KEYS.includes(k)) continue;
        const it = items[k] || {};
        const v = JSON.stringify(it.v ?? null), t = Math.min(+it.t || 0, now() + 6e4);
        if (!Array.isArray(it.v) || v.length > (k === 'tx' ? MAX_TX : MAX_VALUE) || !t) return fail(`Data ${k} tidak valid atau terlalu besar.`);
        stmts.push(D.prepare('INSERT INTO kv (user_id, k, v, t) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, k) DO UPDATE SET v = excluded.v, t = excluded.t WHERE excluded.t > kv.t').bind(user.id, k, v, t));
      }
      if (stmts.length) await D.batch(stmts);
    } else if (M !== 'GET') return fail('Metode tidak diizinkan.', 405);
    const rows = await all(D, 'SELECT k, v, t FROM kv WHERE user_id = ?', user.id);
    const out = {};
    rows.forEach(r => { try { out[r.k] = { v: JSON.parse(r.v), t: r.t }; } catch {} });
    const hits = await all(D, 'SELECT alert_id AS id, armed, price, t FROM hits WHERE user_id = ? ORDER BY t DESC LIMIT 300', user.id);
    return json({ ok: true, items: out, hits, user: publicUser(user) });
  }
  if (p === 'alert-hit' && M === 'POST') {
    const d = await body(request);
    const a = { id: +d.id, armed: +d.armed || +d.id, s: String(d.s || '').toUpperCase(), dir: d.dir, px: +d.px };
    const price = +d.price;
    if (!validAlert(a) || !isFinite(price)) return fail('Data alert tidak valid.');
    const recent = await one(D, 'SELECT COUNT(*) AS n FROM hits WHERE user_id = ? AND t > ?', user.id, now() - 36e5);
    if (recent.n >= 60) return fail('Terlalu banyak alert dalam 1 jam.', 429);
    const sent = await fire(env, D, user, a, price, a.s.endsWith('.JK') ? 'IDR' : '');
    return json({ ok: true, sent: !!sent });
  }
  return fail('Tidak ditemukan.', 404);
}

export async function handleAkun(request, env, ctx, url) {
  try { return await route(request, env, url); }
  catch (e) {
    if (!e.status) console.log('akun error', e && e.stack);
    return fail(e.status ? e.message : 'Terjadi kesalahan. Silakan coba lagi.', e.status || 500);
  }
}
