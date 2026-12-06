/**
 * GetStock – notifikasi push web (aplikasi HP / PWA) untuk alert harga, di samping Telegram & email.
 *
 * Tanpa layanan berbayar dan tanpa pengaturan: kunci VAPID dibuat otomatis sekali dan disimpan di tabel D1 `meta`.
 * Isi notifikasi dienkripsi sesuai RFC 8291 (aes128gcm) dan ditandatangani VAPID (RFC 8292) memakai WebCrypto.
 * Tiap kiriman = 1 subrequest ke layanan push browser (Google/Mozilla/Apple/Microsoft) per perangkat.
 *
 * Dipanggil dari worker/akun.js (rute /api/akun/push/*, sudah lewat cek sesi):
 *   GET    /api/akun/push/key   { key }  kunci publik VAPID untuk pushManager.subscribe (tanpa login)
 *   POST   /api/akun/push/sub   { endpoint, keys: { p256dh, auth } }  simpan langganan perangkat ini
 *   DELETE /api/akun/push/sub   { endpoint }  hapus langganan perangkat ini
 *   POST   /api/akun/push/test  kirim notifikasi uji ke semua perangkat akun
 */

export const PUSH_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created INTEGER)',
  'CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs(user_id)',
];
const MAX_SUBS = 10;            // perangkat per akun (yang terlama dihapus)
export const PUSH_CRON_MAX = 3; // perangkat terbaru yang dikirimi per alert saat cron (hemat subrequest)
// hanya layanan push resmi browser, supaya Worker tidak bisa disuruh mengirim ke alamat sembarang
const PUSH_HOST = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;

const enc = new TextEncoder();
export const b64u = u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ ok: false, error }, status);

/* ---------------- kunci VAPID (dibuat sekali, disimpan di meta) ---------------- */
let vapidCache = null;
export async function vapid(D) {
  if (vapidCache) return vapidCache;
  let row = await D.prepare("SELECT v FROM meta WHERE k = 'vapid'").first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const pub = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
    // INSERT OR IGNORE: bila dua permintaan membuat kunci bersamaan, yang pertama tersimpan yang dipakai
    await D.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('vapid', ?)").bind(JSON.stringify({ pub, jwk })).run();
    row = await D.prepare("SELECT v FROM meta WHERE k = 'vapid'").first();
  }
  const { pub, jwk } = JSON.parse(row.v);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidCache = { pub, key, jwt: {} };
  return vapidCache;
}

// JWT ES256 untuk satu layanan push (aud), dipakai ulang ±12 jam
export async function vapidAuth(v, endpoint, sub) {
  const aud = new URL(endpoint).origin, t = Math.floor(Date.now() / 1000);
  const c = v.jwt[aud];
  if (c && c.exp - t > 3600) return c.h;
  const exp = t + 12 * 3600;
  const unsigned = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64u(enc.encode(JSON.stringify({ aud, exp, sub })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, enc.encode(unsigned)));
  const h = `vapid t=${unsigned}.${b64u(sig)}, k=${v.pub}`;
  v.jwt[aud] = { h, exp };
  return h;
}

/* ---------------- enkripsi isi (RFC 8291, aes128gcm) ---------------- */
async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bytes * 8));
}
// test: { asKeys: CryptoKeyPair ECDH, salt } supaya bisa dicek dengan vektor uji RFC 8291
export async function encrypt(payload, p256dh, auth, test = {}) {
  const ua = unb64u(p256dh), secret = unb64u(auth);
  if (ua.length !== 65 || secret.length !== 16) throw new Error('kunci langganan tidak valid');
  const as = test.asKeys || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(enc.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = test.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = typeof payload === 'string' ? enc.encode(payload) : payload;
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(data, new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
  return cat(head, asPub, ct);
}

/* ---------------- kirim ---------------- */
const subOf = env => `https://${env.STOCK_HOST || 'stock.getcomput.com'}/`;
// kirim ke satu langganan; true = terkirim. Langganan yang sudah tidak berlaku (404/410) dihapus.
async function sendOne(env, D, v, s, body, ttl) {
  try {
    const r = await fetch(s.endpoint, {
      method: 'POST',
      headers: { authorization: await vapidAuth(v, s.endpoint, subOf(env)), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' },
      body: await encrypt(body, s.p256dh, s.auth),
    });
    if (r.status === 404 || r.status === 410) { await D.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(s.endpoint).run(); return false; }
    if (!r.ok) console.log('push', new URL(s.endpoint).host, r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.log('push', e && e.message); return false; }
}
/**
 * Kirim notifikasi ke perangkat milik pengguna. msg: { title, body, url, tag }.
 * Return { n: jumlah permintaan keluar (untuk hitungan subrequest cron), ok: jumlah yang diterima layanan push }.
 */
export async function pushUser(env, D, userId, msg, { max = MAX_SUBS, ttl = 4 * 3600 } = {}) {
  const subs = (await D.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE user_id = ? ORDER BY created DESC LIMIT ?').bind(userId, max).all()).results || [];
  if (!subs.length) return { n: 0, ok: 0 };
  const v = await vapid(D);
  const body = JSON.stringify(msg).slice(0, 3000);
  const res = await Promise.all(subs.map(s => sendOne(env, D, v, s, body, ttl)));
  return { n: subs.length, ok: res.filter(Boolean).length };
}

/* ---------------- HTTP ---------------- */
// p: bagian setelah /api/akun/push/ ; user boleh null (hanya untuk 'key')
export async function pushRoute(p, request, env, D, user, read) {
  const M = request.method;
  if (p === 'key' && M === 'GET') return json({ ok: true, key: (await vapid(D)).pub });
  if (!user) return fail('Masuk dulu untuk mengaktifkan notifikasi di perangkat ini.', 401);
  if (p === 'sub' && (M === 'POST' || M === 'DELETE')) {
    const d = await read(request);
    const endpoint = String(d.endpoint || '');
    let u; try { u = new URL(endpoint); } catch { return fail('Alamat langganan tidak valid.'); }
    if (u.protocol !== 'https:' || !PUSH_HOST.test(u.hostname) || endpoint.length > 1000) return fail('Layanan push browser ini belum didukung.');
    if (M === 'DELETE') { await D.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(endpoint, user.id).run(); return json({ ok: true }); }
    const k = d.keys || {};
    const p256dh = String(k.p256dh || ''), auth = String(k.auth || '');
    try { if (unb64u(p256dh).length !== 65 || unb64u(auth).length !== 16) throw 0; } catch { return fail('Kunci langganan tidak valid.'); }
    const ua = String(request.headers.get('user-agent') || '').slice(0, 160);
    await D.batch([
      D.prepare('INSERT INTO push_subs (endpoint, user_id, p256dh, auth, ua, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, created = excluded.created')
        .bind(endpoint, user.id, p256dh, auth, ua, Date.now()),
      D.prepare('DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY created DESC LIMIT ?)').bind(user.id, user.id, MAX_SUBS),
    ]);
    const n = await D.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(user.id).first();
    return json({ ok: true, devices: n.n });
  }
  if (p === 'test' && M === 'POST') {
    const r = await pushUser(env, D, user.id, { title: 'GetStock', body: '✅ Notifikasi aktif. Alert harga akan muncul seperti ini walau GetStock ditutup.', url: '/#portofolio', tag: 'gs-test' }, { ttl: 600 });
    if (!r.n) return fail('Belum ada perangkat yang terdaftar. Aktifkan notifikasi dulu.', 404);
    if (!r.ok) return fail('Notifikasi belum bisa dikirim ke perangkat ini. Matikan lalu aktifkan lagi.', 502);
    return json({ ok: true, devices: r.ok });
  }
  return fail('Tidak ditemukan.', 404);
}
