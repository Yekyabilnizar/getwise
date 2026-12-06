/* GetStock – aplikasi HP (PWA): pasang ke layar utama + notifikasi push alert harga di perangkat ini.
   - Mendaftarkan service worker /sw.js (src/getstock/sw.js).
   - Tombol "Pasang aplikasi" di header saat browser menawarkan pemasangan (Android/desktop Chrome/Edge).
   - Kartu "Aplikasi & notifikasi HP" di menu Portofolio & alert: pasang aplikasi, nyalakan/matikan notifikasi, kirim tes.
   Notifikasi dikirim server (worker/push.js) bersama Telegram/email saat alert tercapai, walau aplikasi ditutup.
   Butuh akun karena alert dicek server dari data akun. */
(() => {
const G = window.GS;
const $ = id => document.getElementById(id);
const API = '/api/akun/push';
const SUBKEY = 'gs_push'; // { ep, tok, t } langganan terakhir yang sudah dikirim ke server
const raw = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const swOK = 'serviceWorker' in navigator && isSecureContext;
const pushOK = swOK && 'PushManager' in window && 'Notification' in window;

let reg = null, sub = null, installEvt = null, busy = false, msg = null;
const toast = m => { const t = $('toast'); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 6000); };
const token = () => (G.akun && G.akun.token) || null;
async function call(path, method, body) {
  const r = await fetch(API + path, { method, cache: 'no-store', headers: { 'content-type': 'application/json', ...(token() ? { authorization: 'Bearer ' + token() } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
const keyBytes = b64 => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };

/* ---------- notifikasi di halaman (dipakai features.js saat alert tercapai) ---------- */
// lewat service worker bila ada (wajib di Android), tag sama dengan notifikasi server supaya tidak dobel
G.notify = (title, body, tag) => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opt = { body, tag, icon: '/static/img/brand/getstock-192.png', badge: '/static/img/brand/getstock-badge-96.png', data: { url: location.pathname + location.hash } };
  if (reg) reg.showNotification(title, opt).catch(() => {});
  else try { new Notification(title, opt); } catch {}
};

/* ---------- langganan push ---------- */
async function sendSub(s) {
  const j = s.toJSON();
  await call('/sub', 'POST', { endpoint: j.endpoint, keys: j.keys });
  raw.set(SUBKEY, JSON.stringify({ ep: j.endpoint, tok: (token() || '').slice(-12), t: Date.now() }));
}
async function enable() {
  if (!token()) { G.akun && G.akun.open('masuk'); return say('Masuk atau buat akun dulu, lalu tekan Aktifkan lagi.'); }
  busy = true; render();
  try {
    const p = await Notification.requestPermission();
    if (p !== 'granted') throw new Error(p === 'denied' ? 'Izin notifikasi ditolak. Buka pengaturan situs/aplikasi di HP, izinkan Notifikasi, lalu coba lagi.' : 'Izin notifikasi belum diberikan.');
    reg = reg || await navigator.serviceWorker.ready;
    sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await call('/key', 'GET');
      const late = new Promise((_, no) => setTimeout(() => no(new Error('Layanan notifikasi browser tidak menjawab. Periksa koneksi lalu coba lagi.')), 20000));
      sub = await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }), late]);
    }
    await sendSub(sub);
    say('✅ Notifikasi aktif di perangkat ini.');
  } catch (e) { say(e.message || 'Notifikasi belum bisa diaktifkan.', true); }
  busy = false; render();
}
async function disable(quiet) {
  const s = sub || (reg && await reg.pushManager.getSubscription().catch(() => null));
  if (s) {
    if (token()) await call('/sub', 'DELETE', { endpoint: s.endpoint }).catch(() => {});
    await s.unsubscribe().catch(() => {});
  }
  sub = null; raw.set(SUBKEY, null);
  if (!quiet) { say('Notifikasi di perangkat ini dimatikan. Telegram/email tetap jalan sesuai pengaturan akun.'); render(); }
}
G.beforeLogout = () => disable(true); // keluar akun: perangkat ini tidak menerima alert akun itu lagi
async function test() {
  busy = true; render();
  try { await call('/test', 'POST'); say('Notifikasi uji dikirim. Kalau tidak muncul dalam 1 menit, cek pengaturan notifikasi HP.'); }
  catch (e) { say(e.message, true); }
  busy = false; render();
}
// langganan yang sudah ada: kirim ulang ke server bila akun berganti atau sudah lama (≥ 7 hari), bukan tiap kunjungan
async function resync() {
  if (!reg || !token() || !pushOK || Notification.permission !== 'granted') return;
  sub = await reg.pushManager.getSubscription().catch(() => null);
  if (!sub) return render();
  let m = {}; try { m = JSON.parse(raw.get(SUBKEY) || '{}'); } catch {}
  if (m.ep !== sub.endpoint || m.tok !== token().slice(-12) || Date.now() - (m.t || 0) > 7 * 864e5) await sendSub(sub).catch(() => {});
  render();
}

/* ---------- tampilan ---------- */
const PHONE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>';
const hb = document.createElement('button');
hb.type = 'button'; hb.className = 'app-inst'; hb.hidden = true; hb.title = 'Pasang GetStock sebagai aplikasi'; hb.innerHTML = PHONE + '<span>Pasang aplikasi</span>';
const themeBtn = $('themeBtn');
if (themeBtn) themeBtn.before(hb);

// HP: header sudah penuh, jadi tawaran pasang muncul sebagai pita kecil di atas menu bawah (bisa ditutup, muncul lagi 30 hari kemudian)
const BANKEY = 'gs_app_ban';
const ban = document.createElement('div');
ban.className = 'app-ban'; ban.hidden = true;
ban.innerHTML = '<img src="/static/img/brand/getstock-192.png" alt="" width="36" height="36"><div><b>Pasang GetStock di HP</b><span>Buka dari layar utama, plus notifikasi alert harga.</span></div><button type="button" class="btn-s" data-b="ok">Pasang</button><button type="button" class="app-ban-x" data-b="x" aria-label="Tutup">×</button>';
document.body.append(ban);
ban.addEventListener('click', e => {
  const b = e.target.closest('[data-b]'); if (!b) return;
  if (b.dataset.b === 'ok') install(); else { raw.set(BANKEY, String(Date.now())); render(); }
});

const card = document.createElement('section');
card.className = 'card app-card'; card.id = 'appCard';
const alCard = $('alList') && $('alList').closest('section');
if (alCard) alCard.after(card);

function say(t, err) { msg = { t, err }; render(); }
async function install() {
  if (!installEvt) return;
  installEvt.prompt();
  const r = await installEvt.userChoice.catch(() => ({}));
  installEvt = null;
  if (r.outcome === 'accepted') toast('📲 GetStock sedang dipasang di layar utama.');
  render();
}

function render() {
  hb.hidden = !installEvt || standalone();
  ban.hidden = hb.hidden || Date.now() - (+raw.get(BANKEY) || 0) < 30 * 864e5;
  if (!alCard) return;
  const tok = token(), perm = 'Notification' in window ? Notification.permission : 'unsupported';
  let h = '<h2>Aplikasi &amp; notifikasi HP</h2>';
  if (msg) h += `<p class="app-msg${msg.err ? ' err' : ''}" role="status">${G.esc(msg.t)}</p>`;
  // pasang aplikasi
  h += '<div class="app-row"><div><b>Aplikasi di layar utama</b>';
  if (standalone()) h += '<span class="muted small">✅ Kamu sedang memakai aplikasi GetStock.</span></div>';
  else if (installEvt) h += '<span class="muted small">Buka GetStock langsung dari ikon di HP, layar penuh tanpa bilah alamat.</span></div><button type="button" class="btn-s" data-x="install">Pasang</button>';
  else if (isIOS) h += '<span class="muted small">Di Safari, tekan tombol <b>Bagikan</b> (kotak dengan panah ke atas), lalu pilih <b>Tambah ke Layar Utama</b>.</span></div>';
  else h += '<span class="muted small">Buka menu browser (⋮) lalu pilih <b>Pasang aplikasi</b> atau <b>Tambahkan ke layar utama</b>. Di laptop: ikon pasang di ujung kanan bilah alamat.</span></div>';
  h += '</div>';
  // notifikasi push
  h += '<div class="app-row"><div><b>Notifikasi alert harga</b>';
  if (!pushOK) {
    h += `<span class="muted small">${isIOS && !standalone() ? 'Di iPhone/iPad, notifikasi hanya bisa setelah GetStock dipasang ke layar utama (iOS 16.4 ke atas). Pasang dulu, lalu buka dari ikonnya.' : 'Browser ini belum mendukung notifikasi push. Coba Chrome, Edge, Firefox, atau Safari terbaru.'}</span></div>`;
  } else if (!tok) {
    h += '<span class="muted small">Masuk ke akun supaya alert harga muncul di HP ini walau GetStock ditutup.</span></div><button type="button" class="btn-s" data-x="login">Masuk</button>';
  } else if (sub && perm === 'granted') {
    h += '<span class="muted small">✅ Aktif di perangkat ini. Server mengecek alert tiap 5 menit selama jam bursa.</span></div><div class="app-acts"><button type="button" class="btn-s ghost2" data-x="test"' + (busy ? ' disabled' : '') + '>Kirim tes</button><button type="button" class="btn-s ghost2" data-x="off"' + (busy ? ' disabled' : '') + '>Matikan</button></div>';
  } else if (perm === 'denied') {
    h += '<span class="muted small">Izin notifikasi untuk GetStock diblokir. Buka pengaturan situs (ikon gembok di bilah alamat) atau pengaturan aplikasi di HP, izinkan Notifikasi, lalu muat ulang halaman.</span></div>';
  } else {
    h += '<span class="muted small">Alert harga muncul sebagai notifikasi di HP ini walau GetStock ditutup, di samping Telegram/email.</span></div><button type="button" class="btn-s" data-x="on"' + (busy ? ' disabled' : '') + '>Aktifkan</button>';
  }
  h += '</div>';
  card.innerHTML = h;
}
card.addEventListener('click', e => {
  const b = e.target.closest('[data-x]'); if (!b || busy) return;
  const x = b.dataset.x; msg = null;
  if (x === 'install') install();
  else if (x === 'login') G.akun && G.akun.open('masuk');
  else if (x === 'on') enable();
  else if (x === 'off') disable();
  else if (x === 'test') test();
});
hb.addEventListener('click', install);

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; render(); });
window.addEventListener('appinstalled', () => { installEvt = null; render(); });
let lastTok = token();
window.addEventListener('gs:akun', () => { const t = token(); if (t !== lastTok) { lastTok = t; resync(); } render(); });

/* ---------- mulai ---------- */
render();
if (swOK && location.pathname === '/') {
  navigator.serviceWorker.register('/sw.js').then(async r => {
    reg = r;
    if (pushOK) sub = await r.pushManager.getSubscription().catch(() => null);
    render(); resync();
  }).catch(e => console.log('service worker', e && e.message));
  // klik notifikasi saat aplikasi sudah terbuka (cadangan bila navigate() tidak bisa)
  navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.gs === 'open' && e.data.url) location.href = e.data.url; });
}
})();
