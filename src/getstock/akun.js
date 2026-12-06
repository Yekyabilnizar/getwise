/* GetStock – akun & sinkronisasi cloud.
   Masuk dengan Telegram (atau email bila aktif di server) supaya watchlist, portofolio, alert, dan screener pribadi
   tersimpan di cloud dan sama di semua perangkat. Alert juga dikirim ke Telegram/email oleh server walau browser ditutup.
   API: worker/akun.js (/api/akun/*). Data lokal tetap di localStorage; modul lain cukup memakai GS.store seperti biasa. */
{
const G = window.GS;
const { store, esc } = G;
const $ = id => document.getElementById(id);
const API = '/api/akun';
const KEYS = ['watch_id', 'watch_us', 'pf', 'alerts', 'screeners'];
const TKEY = 'gs_token', TS = 'gs_sync_t';
const raw = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };

let token = raw.get(TKEY), user = null, cfg = null, syncedAt = null, syncErr = null, pushTimer = null, pulling = false, tgPoll = null, busy = false;
const times = () => { try { return JSON.parse(raw.get(TS) || '{}'); } catch { return {}; } };
const setTime = (k, t) => { const m = times(); m[k] = t; raw.set(TS, JSON.stringify(m)); };

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 7000); }

async function call(path, opt = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetch(API + path, { method: opt.method || 'GET', headers, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && token) { signedOut(); }
  if (!r.ok || j.ok === false) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { status: r.status, data: j });
  return j;
}

/* ---------- catat perubahan lokal: semua modul menyimpan lewat GS.store.set ---------- */
const origSet = store.set.bind(store);
store.set = (k, v) => {
  origSet(k, v);
  if (KEYS.includes(k)) { setTime(k, Date.now()); if (token) schedulePush(); }
};
function schedulePush() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 1500); }

// tulis data dari server tanpa memicu unggah ulang, lalu beri tahu modul lain (event storage, sama seperti perubahan dari tab lain)
function applyLocal(k, v, t) {
  raw.set(k, JSON.stringify(v));
  if (t) setTime(k, t);
  try { window.dispatchEvent(new StorageEvent('storage', { key: k })); } catch {}
}

/* ---------- gabung data lokal + cloud saat pertama masuk di perangkat ini ---------- */
const byKey = (arr, f) => { const m = new Map(); arr.forEach(x => { if (x && !m.has(f(x))) m.set(f(x), x); }); return [...m.values()]; };
function merge(k, cloud, local) {
  if (!Array.isArray(local) || !local.length) return cloud;
  if (!Array.isArray(cloud) || !cloud.length) return local;
  if (k === 'pf') return byKey([...cloud, ...local], h => h.s);
  if (k === 'alerts' || k === 'screeners') return byKey([...cloud, ...local], x => x.id);
  return [...new Set([...cloud, ...local])]; // watchlist
}

// alert yang sudah dikirim server (cron) ditandai tercapai juga di browser ini
function applyHits(hits) {
  if (!hits || !hits.length) return;
  const al = store.get('alerts', []);
  let changed = false;
  al.forEach(a => {
    if (a.on === false) return;
    const h = hits.find(x => x.id === a.id && x.armed === (a.armed || a.id));
    if (h) { a.on = false; a.hit = h.t; changed = true; }
  });
  if (changed) applyLocal('alerts', al);
}

async function pull(first) {
  if (!token || pulling) return;
  pulling = true;
  try {
    const j = await call('/data');
    user = j.user;
    const lt = times(), up = {};
    KEYS.forEach(k => {
      const c = j.items[k], local = store.get(k, null);
      if (first && c && local) {
        const m = merge(k, c.v, local);
        if (JSON.stringify(m) !== JSON.stringify(c.v)) { const t = Date.now(); applyLocal(k, m, t); up[k] = { v: m, t }; }
        else applyLocal(k, c.v, c.t);
      } else if (c && (!lt[k] || c.t > lt[k] || local == null)) applyLocal(k, c.v, c.t);
      else if (local != null && (!c || lt[k] > c.t)) up[k] = { v: local, t: lt[k] || Date.now() };
    });
    applyHits(j.hits);
    if (Object.keys(up).length) await call('/data', { method: 'PUT', body: { items: up } });
    syncedAt = new Date(); syncErr = null;
  } catch (e) { syncErr = e.message; }
  finally { pulling = false; render(); }
}

async function push() {
  if (!token) return;
  const lt = times(), items = {};
  KEYS.forEach(k => { const v = store.get(k, null); if (v != null && lt[k]) items[k] = { v, t: lt[k] }; });
  if (!Object.keys(items).length) return;
  try { const j = await call('/data', { method: 'PUT', body: { items } }); applyHits(j.hits); syncedAt = new Date(); syncErr = null; }
  catch (e) { syncErr = e.message; }
  render();
}

/* ---------- alert tercapai saat halaman terbuka: minta server kirim ke Telegram/email sekarang ---------- */
G.onAlertHit = (a, price) => {
  if (!token || !user || (!user.telegram && !user.email)) return;
  call('/alert-hit', { method: 'POST', body: { id: a.id, armed: a.armed || a.id, s: a.s, dir: a.dir, px: a.px, price } }).catch(() => {});
};

/* ---------- masuk / keluar ---------- */
async function signedIn(j) {
  if (j.token) { token = j.token; raw.set(TKEY, token); }
  user = j.user;
  stopTg(); render();
  await pull(true);
  toast(j.token ? '✅ Berhasil masuk. Data kamu sekarang tersinkron ke cloud.' : '✅ Akun diperbarui.');
}
function signedOut() {
  token = null; user = null; raw.set(TKEY, null); raw.set(TS, null); syncedAt = null; render();
}

async function startTg() {
  if (busy) return; busy = true; render();
  try {
    const j = await call('/tg/start', { method: 'POST' });
    // jangan pakai window.open: fungsi open() di app.js (deklarasi di dalam blok) menimpa window.open dan membuka kode saham
    const link = Object.assign(document.createElement('a'), { href: j.url, target: '_blank', rel: 'noopener' });
    document.body.appendChild(link); link.click(); link.remove();
    tgPoll = { code: j.code, url: j.url, until: Date.now() + j.expiresIn * 1000 };
    pollTg();
  } catch (e) { toast(e.message); }
  busy = false; render();
}
function stopTg() { if (tgPoll) clearTimeout(tgPoll.timer); tgPoll = null; }
async function pollTg() {
  if (!tgPoll) return;
  if (Date.now() > tgPoll.until) { stopTg(); render(); return toast('Waktu habis. Tekan Masuk dengan Telegram lagi.'); }
  try {
    const j = await call('/tg/poll?code=' + encodeURIComponent(tgPoll.code));
    if (j.status === 'ok') return signedIn(j);
    if (j.status === 'expired') { stopTg(); render(); return; }
  } catch (e) { if (e.data && e.data.status === 'conflict') { stopTg(); render(); return toast(e.message); } }
  if (tgPoll) tgPoll.timer = setTimeout(pollTg, document.hidden ? 5000 : 2500);
}

async function startEmail(email) {
  if (busy) return; busy = true; render();
  try { await call('/email/start', { method: 'POST', body: { email } }); toast(`Tautan dikirim ke ${email}. Buka email itu di perangkat ini (cek juga folder spam).`); }
  catch (e) { toast(e.message); }
  busy = false; render();
}
async function verifyEmail(code) {
  history.replaceState(null, '', location.pathname + location.hash);
  try { await signedIn(await call('/email/verify', { method: 'POST', body: { code } })); }
  catch (e) { toast(e.message); }
}

/* ---------- tampilan ---------- */
const btn = document.createElement('button');
btn.type = 'button'; btn.id = 'akunBtn'; btn.className = 'akun-btn';
$('themeBtn').before(btn);
const dlg = document.createElement('dialog');
dlg.id = 'akunDlg'; dlg.className = 'akun-dlg';
document.body.appendChild(dlg);
btn.addEventListener('click', () => { render(); dlg.showModal(); if (token) pull(); });
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

// catatan di kartu Alert harga
const alNote = document.createElement('p');
alNote.className = 'muted small akun-alnote';
$('alList').after(alNote);
alNote.addEventListener('click', e => { if (e.target.closest('[data-akun]')) { render(); dlg.showModal(); } });

const timeStr = d => d ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';

function render() {
  const name = user ? (user.telegram || user.email) : '';
  btn.innerHTML = token
    ? `<span class="akun-dot${syncErr ? ' err' : ''}"></span><span class="akun-lab">${esc(name || 'Akun')}</span>`
    : '<span class="akun-lab">Masuk</span>';
  btn.title = token ? (syncErr ? 'Sinkronisasi gagal: ' + syncErr : 'Akun GetStock · tersinkron ' + timeStr(syncedAt)) : 'Masuk untuk sinkron antarperangkat & alert Telegram';

  const tgOn = cfg && cfg.telegram, emOn = cfg && cfg.email;
  alNote.innerHTML = !cfg || !cfg.db ? '' : user && (user.telegram || user.email)
    ? `📲 Alert juga dikirim ke ${[user.telegram && user.notif_tg ? 'Telegram ' + esc(user.telegram) : '', user.email && user.notif_email ? 'email' : ''].filter(Boolean).join(' dan ') || '— (notifikasi dimatikan)'} walau browser ditutup (dicek tiap 5 menit saat bursa buka). <button type="button" class="linkbtn" data-akun>Atur</button>`
    : tgOn || emOn ? `📲 Mau alert tetap masuk walau browser ditutup? <button type="button" class="linkbtn" data-akun>${tgOn ? 'Hubungkan Telegram' : 'Masuk dengan email'}</button>` : '';

  let h = '<form method="dialog" class="akun-x"><button aria-label="Tutup">×</button></form>';
  if (!cfg) h += '<p class="muted">Memuat…</p>';
  else if (!cfg.db) h += '<h2>Akun GetStock</h2><p class="muted">Fitur akun belum aktif di server. Data kamu tetap tersimpan di browser ini.</p>';
  else if (!token) {
    h += `<h2>Masuk ke GetStock</h2>
      <ul class="akun-why"><li>☁️ Watchlist, portofolio, alert, dan screener tersimpan di cloud, sama di HP dan laptop.</li>
      <li>📲 Alert harga dikirim ke Telegram${emOn ? ' atau email' : ''} walau browser ditutup.</li><li>🆓 Gratis, tanpa kata sandi.</li></ul>`;
    if (tgPoll) h += `<div class="akun-wait"><b>Menunggu konfirmasi dari Telegram…</b><p class="small">Di Telegram, tekan <b>Start</b> pada bot GetStock. Halaman ini lanjut otomatis.</p>
      <a class="btn-s" href="${esc(tgPoll.url)}" target="_blank" rel="noopener">Buka Telegram</a> <button type="button" class="linkbtn" data-a="cancel">Batal</button></div>`;
    else if (tgOn) h += `<button type="button" class="akun-tg" data-a="tg"${busy ? ' disabled' : ''}>${TG_ICON} Masuk dengan Telegram</button>`;
    if (emOn && !tgPoll) h += `${tgOn ? '<div class="akun-or"><span>atau</span></div>' : ''}<form class="akun-em" data-f="email"><input type="email" name="email" required placeholder="email@kamu.com" autocomplete="email" aria-label="Email"><button class="btn-s"${busy ? ' disabled' : ''}>Kirim tautan masuk</button></form>`;
    if (!tgOn && !emOn) h += '<p class="muted small">Metode masuk belum diatur di server.</p>';
    h += '<p class="muted small">Data yang sudah ada di browser ini ikut digabung ke akun saat pertama masuk.</p>';
  } else {
    h += `<h2>Akun GetStock</h2><p class="muted small">${syncErr ? '⚠️ Sinkronisasi gagal: ' + esc(syncErr) : syncedAt ? '✅ Tersinkron pukul ' + timeStr(syncedAt) : 'Menyinkronkan…'}</p>`;
    if (user) {
      h += '<div class="akun-rows">';
      h += `<div class="akun-row"><div><b>Telegram</b><span class="muted small">${user.telegram ? esc(user.telegram) : 'Belum terhubung'}</span></div>${
        user.telegram ? `<div class="akun-sws"><label class="akun-sw"><input type="checkbox" data-n="notif_tg"${user.notif_tg ? ' checked' : ''}> Kirim alert</label><label class="akun-sw" title="Tiap hari bursa ±08:00 WIB: sinyal, pola baru, valuasi, dan pergerakan besar saham di watchlist. Bisa juga lewat /ringkasan di bot."><input type="checkbox" data-n="digest"${user.digest ? ' checked' : ''}> Ringkasan pagi</label></div>`
        : tgOn ? (tgPoll ? `<a class="btn-s" href="${esc(tgPoll.url)}" target="_blank" rel="noopener">Buka Telegram…</a>` : `<button type="button" class="btn-s" data-a="tg">Hubungkan</button>`) : '<span class="muted small">Tidak aktif</span>'}</div>`;
      if (emOn || user.email) h += `<div class="akun-row"><div><b>Email</b><span class="muted small">${user.email ? esc(user.email) : 'Belum ditambahkan'}</span></div>${
        user.email ? (emOn ? `<label class="akun-sw"><input type="checkbox" data-n="notif_email"${user.notif_email ? ' checked' : ''}> Kirim alert</label>` : '')
        : `<form class="akun-em" data-f="email"><input type="email" name="email" required placeholder="email@kamu.com" aria-label="Email"><button class="btn-s"${busy ? ' disabled' : ''}>Tambah</button></form>`}</div>`;
      h += '</div>';
      if (user.telegram) h += `<p class="muted small">☀️ <b>Ringkasan pagi</b>${user.digest ? ' aktif' : ''}: tiap hari bursa sekitar 08:00 WIB bot mengirim ringkasan watchlist (sinyal multi-timeframe, pola baru, harga vs nilai wajar, pergerakan besar). Ketik /ringkasan di bot untuk melihatnya kapan saja. Bukan rekomendasi beli/jual.</p>`;
      h += '<p class="muted small">Yang tersinkron: watchlist (Indonesia & AS), portofolio, alert harga, dan screener pribadi. Server mengecek alert tiap 5 menit selama jam bursa; harga IDX dari Yahoo bisa tertunda ±10 menit.</p>';
    }
    h += `<div class="akun-acts"><button type="button" class="btn-s ghost2" data-a="sync">Sinkronkan sekarang</button><button type="button" class="btn-s ghost2" data-a="out">Keluar</button><button type="button" class="linkbtn akun-del" data-a="del">Hapus akun</button></div>`;
  }
  dlg.innerHTML = h;
}
const TG_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.8.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.4 13.1 1.7 11.6c-1-.3-1-1 .2-1.5L20.6 2.9c.9-.3 1.6.2 1.3 1.4z"/></svg>';

dlg.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'tg') startTg();
  else if (a === 'cancel') { stopTg(); render(); }
  else if (a === 'sync') { await push(); await pull(); toast(syncErr ? 'Sinkronisasi gagal: ' + syncErr : 'Data tersinkron.'); }
  else if (a === 'out') { try { await call('/logout', { method: 'POST' }); } catch {} signedOut(); toast('Kamu sudah keluar. Data di browser ini tetap ada.'); }
  else if (a === 'del') {
    if (!confirm('Hapus akun GetStock beserta semua data cloud-nya? Data di browser ini tetap ada. Tindakan ini tidak bisa dibatalkan.')) return;
    try { await call('/me', { method: 'DELETE' }); signedOut(); toast('Akun dan data cloud sudah dihapus.'); } catch (err) { toast(err.message); }
  }
});
dlg.addEventListener('change', async e => {
  const n = e.target.dataset.n; if (!n) return;
  try { user = (await call('/me', { method: 'PATCH', body: { [n]: e.target.checked } })).user; } catch (err) { toast(err.message); }
  render();
});
dlg.addEventListener('submit', e => {
  const f = e.target.closest('[data-f="email"]'); if (!f) return;
  e.preventDefault(); startEmail(f.email.value.trim());
});

/* ---------- mulai ---------- */
render();
(async () => {
  try { cfg = await call('/config'); } catch { cfg = { db: false }; }
  const code = new URLSearchParams(location.search).get('masuk');
  if (code) await verifyEmail(code);
  else if (token) await pull();
  render();
})();
setInterval(() => { if (token && !document.hidden) pull(); }, 60000);
document.addEventListener('visibilitychange', () => { if (token && !document.hidden) pull(); });
}
