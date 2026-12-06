/* GetStock – akun & sinkronisasi cloud.
   Masuk dengan Telegram (atau email bila aktif di server) supaya watchlist, portofolio, alert, dan screener pribadi
   tersimpan di cloud dan sama di semua perangkat. Bisa juga daftar/masuk dengan email + kata sandi. Alert juga dikirim ke Telegram/email oleh server walau browser ditutup.
   API: worker/akun.js (/api/akun/*). Data lokal tetap di localStorage; modul lain cukup memakai GS.store seperti biasa. */
{
const G = window.GS;
const { store, esc } = G;
const $ = id => document.getElementById(id);
const API = '/api/akun';
const KEYS = ['watch_id', 'watch_us', 'pf', 'alerts', 'screeners', 'tx'];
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
async function signedIn(j, msg) {
  if (j.token) { token = j.token; raw.set(TKEY, token); }
  user = j.user;
  stopTg(); render();
  await pull(true);
  say(msg || (j.token ? '✅ Berhasil masuk. Data kamu sekarang tersinkron ke cloud.' : '✅ Akun diperbarui.'));
}
// sebelum keluar: lepas notifikasi HP perangkat ini dari akun (aplikasi.js), lalu hapus sesi di server
async function logoutCall() {
  try { if (G.beforeLogout) await G.beforeLogout(); } catch {}
  try { await call('/logout', { method: 'POST' }); } catch {}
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
  } catch (e) { busy = false; return say(e.message, true); }
  busy = false; render();
}
function stopTg() { if (tgPoll) clearTimeout(tgPoll.timer); tgPoll = null; }
async function pollTg() {
  if (!tgPoll) return;
  if (Date.now() > tgPoll.until) { stopTg(); render(); return say('Waktu habis. Tekan Masuk dengan Telegram lagi.', true); }
  try {
    const j = await call('/tg/poll?code=' + encodeURIComponent(tgPoll.code));
    if (j.status === 'ok') return signedIn(j);
    if (j.status === 'expired') { stopTg(); render(); return; }
  } catch (e) { if (e.data && e.data.status === 'conflict') { stopTg(); return say(e.message, true); } }
  if (tgPoll) tgPoll.timer = setTimeout(pollTg, document.hidden ? 5000 : 2500);
}

async function startEmail(email) {
  if (busy) return; busy = true; render();
  try { await call('/email/start', { method: 'POST', body: { email } }); busy = false; say(`Tautan dikirim ke ${email}. Buka email itu di perangkat ini (cek juga folder spam).`); return; }
  catch (e) { busy = false; say(e.message, true); return; }
  busy = false; render();
}
async function verifyEmail(code) {
  history.replaceState(null, '', location.pathname + location.hash);
  try { await signedIn(await call('/email/verify', { method: 'POST', body: { code } })); }
  catch (e) { say(e.message, true); }
}

/* ---------- tampilan ---------- */
const btn = document.createElement('button');
btn.type = 'button'; btn.id = 'akunBtn'; btn.className = 'akun-btn';
$('themeBtn').before(btn);
const dlg = document.createElement('dialog');
dlg.id = 'akunDlg'; dlg.className = 'akun-dlg';
document.body.appendChild(dlg);
// ikon orang di header membuka halaman Akun (#akun); masuk/daftar & pengaturan tetap lewat dialog
btn.addEventListener('click', () => { if (location.hash === '#akun') { if (G.loaders && G.loaders.akun) G.loaders.akun(); } else location.hash = 'akun'; if (token) pull(); });
function openDlg(m) { if (m) mode = m; dlgMsg = null; render(); if (!dlg.open) dlg.showModal(); }
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

// catatan di kartu Alert harga
const alNote = document.createElement('p');
alNote.className = 'muted small akun-alnote';
$('alList').after(alNote);
alNote.addEventListener('click', e => { if (e.target.closest('[data-akun]')) openDlg(); });

const timeStr = d => d ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';

let mode = 'masuk', dlgMsg = null, pwEdit = false, resetCode = null; // mode formulir email: masuk | daftar | lupa
const say = (t, err) => { dlgMsg = t ? { t, err: !!err } : null; render(); if (!dlg.open && t) toast(t); };

function emailBox(emOn) {
  if (mode === 'lupa') return `<form class="akun-pw" data-f="lupa"><b>Lupa kata sandi</b>
    <input type="email" name="email" required autocomplete="username" placeholder="Email akun" aria-label="Email">
    <button class="btn-s"${busy ? ' disabled' : ''}>Kirim tautan atur ulang</button>
    <p class="muted small">Tautan dikirim ke Telegram yang terhubung ke akun${emOn ? ' atau ke email kamu' : ''}. <button type="button" class="linkbtn" data-mode="masuk">Kembali</button></p></form>`;
  const daftar = mode === 'daftar';
  return `<form class="akun-pw" data-f="${daftar ? 'daftar' : 'masuk'}">
    <input type="email" name="email" required autocomplete="username" placeholder="Email" aria-label="Email">
    <input type="password" name="password" required minlength="8" autocomplete="${daftar ? 'new-password' : 'current-password'}" placeholder="${daftar ? 'Buat kata sandi (min. 8 karakter)' : 'Kata sandi'}" aria-label="Kata sandi">
    <button class="btn-s"${busy ? ' disabled' : ''}>${daftar ? 'Buat akun' : 'Masuk dengan email'}</button>
    <p class="small">${daftar ? 'Sudah punya akun? <button type="button" class="linkbtn" data-mode="masuk">Masuk</button>'
      : 'Belum punya akun? <button type="button" class="linkbtn" data-mode="daftar">Daftar dengan email</button> · <button type="button" class="linkbtn" data-mode="lupa">Lupa kata sandi?</button>'
        + (emOn ? ' · <button type="button" class="linkbtn" data-a="magic">Kirim tautan masuk ke email</button>' : '')}</p></form>`;
}

function render() {
  const name = user ? (user.username || user.telegram || user.email) : '';
  const ini = (name || '').replace(/^@/, '')[0];
  const dot = `<span class="akun-dot${syncErr ? ' err' : ''}"></span>`;
  btn.innerHTML = token && user && user.avatar ? `<img class="akun-img" src="${esc(user.avatar)}" alt="">${dot}` : token && ini ? `<span class="akun-ini">${esc(ini.toUpperCase())}</span>${dot}` : PERSON_ICON + (token ? dot : '');
  btn.title = token ? (name ? name + ' · ' : '') + (syncErr ? 'Sinkronisasi gagal: ' + syncErr : 'Akun saya · tersinkron ' + timeStr(syncedAt)) : 'Akun: masuk atau buat akun';
  btn.setAttribute('aria-label', token ? 'Akun saya' + (name ? ' (' + name + ')' : '') : 'Akun: masuk atau buat akun');
  btn.classList.toggle('on', !!token);
  btn.classList.toggle('has-img', !!(token && user && user.avatar));

  const tgOn = cfg && cfg.telegram, emOn = cfg && cfg.email, pwOn = cfg && cfg.password;
  alNote.innerHTML = !cfg || !cfg.db ? '' : user && (user.telegram || user.email)
    ? `📲 Alert juga dikirim ke ${[user.telegram && user.notif_tg ? 'Telegram ' + esc(user.telegram) : '', user.email && user.notif_email && emOn ? 'email' : ''].filter(Boolean).join(' dan ') || '— (hubungkan Telegram supaya alert terkirim)'} walau browser ditutup (dicek tiap 5 menit saat bursa buka). <button type="button" class="linkbtn" data-akun>Atur</button>`
    : tgOn || pwOn ? `📲 Mau data tersimpan dan alert tetap masuk walau browser ditutup? <button type="button" class="linkbtn" data-akun>Masuk / buat akun</button>` : '';

  // simpan isian formulir supaya tidak hilang saat dialog digambar ulang (sinkron berkala, dsb.)
  const keep = {}, act = document.activeElement;
  let focusKey = null;
  dlg.querySelectorAll('form[data-f] input[name]').forEach(i => { const k = i.form.dataset.f + ':' + i.name; keep[k] = i.value; if (i === act) focusKey = k; });

  let h = '<form method="dialog" class="akun-x"><button aria-label="Tutup">×</button></form>';
  if (dlgMsg) h += `<p class="akun-msg${dlgMsg.err ? ' err' : ''}" role="status">${esc(dlgMsg.t)}</p>`;
  if (!cfg) h += '<p class="muted">Memuat…</p>';
  else if (!cfg.db) h += '<h2>Akun GetStock</h2><p class="muted">Fitur akun belum aktif di server. Data kamu tetap tersimpan di browser ini.</p>';
  else if (resetCode) {
    h += `<h2>Atur kata sandi baru</h2><form class="akun-pw" data-f="reset">
      <input type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="Kata sandi baru (min. 8 karakter)" aria-label="Kata sandi baru">
      <button class="btn-s"${busy ? ' disabled' : ''}>Simpan &amp; masuk</button></form>
      <p class="muted small">Setelah disimpan, perangkat lain yang masih masuk akan dikeluarkan. <button type="button" class="linkbtn" data-a="noreset">Batal</button></p>`;
  } else if (!token) {
    h += `<h2>${mode === 'daftar' ? 'Buat akun GetStock' : 'Masuk ke GetStock'}</h2>
      <ul class="akun-why"><li>☁️ Watchlist, portofolio, alert, dan screener tersimpan di cloud, sama di HP dan laptop.</li>
      <li>📲 Alert harga dikirim ke Telegram${emOn ? ' atau email' : ''} walau browser ditutup.</li><li>🆓 Gratis. Masuk dengan Telegram atau email.</li></ul>`;
    if (tgPoll) h += `<div class="akun-wait"><b>Menunggu konfirmasi dari Telegram…</b><p class="small">Di Telegram, tekan <b>Start</b> pada bot GetStock. Halaman ini lanjut otomatis.</p>
      <a class="btn-s" href="${esc(tgPoll.url)}" target="_blank" rel="noopener">Buka Telegram</a> <button type="button" class="linkbtn" data-a="cancel">Batal</button></div>`;
    else if (tgOn && mode !== 'lupa') h += `<button type="button" class="akun-tg" data-a="tg"${busy ? ' disabled' : ''}>${TG_ICON} Masuk dengan Telegram</button>`;
    if (pwOn && !tgPoll) h += `${tgOn && mode !== 'lupa' ? '<div class="akun-or"><span>atau pakai email</span></div>' : ''}${emailBox(emOn)}`;
    if (!tgOn && !pwOn) h += '<p class="muted small">Metode masuk belum diatur di server.</p>';
    h += '<p class="muted small">Data yang sudah ada di browser ini ikut digabung ke akun saat pertama masuk.</p>';
  } else {
    h += `<h2>Akun GetStock</h2><p class="muted small">${syncErr ? '⚠️ Sinkronisasi gagal: ' + esc(syncErr) : syncedAt ? '✅ Tersinkron pukul ' + timeStr(syncedAt) : 'Menyinkronkan…'}</p>`;
    if (user) {
      h += '<div class="akun-rows">';
      h += `<div class="akun-row"><div><b>Telegram</b><span class="muted small">${user.telegram ? esc(user.telegram) : 'Belum terhubung'}</span></div>${
        user.telegram ? `<div class="akun-sws"><label class="akun-sw"><input type="checkbox" data-n="notif_tg"${user.notif_tg ? ' checked' : ''}> Kirim alert</label><label class="akun-sw" title="Tiap hari bursa ±08:00 WIB: sinyal, pola baru, valuasi, dan pergerakan besar saham di watchlist. Bisa juga lewat /ringkasan di bot."><input type="checkbox" data-n="digest"${user.digest ? ' checked' : ''}> Ringkasan pagi</label></div>`
        : tgOn ? (tgPoll ? `<a class="btn-s" href="${esc(tgPoll.url)}" target="_blank" rel="noopener">Buka Telegram…</a>` : `<button type="button" class="btn-s" data-a="tg">Hubungkan</button>`) : '<span class="muted small">Tidak aktif</span>'}</div>`;
      // email + kata sandi
      let em = `<div class="akun-row"><div><b>Email &amp; kata sandi</b><span class="muted small">${user.email ? esc(user.email) + (user.password ? ' · kata sandi aktif' : ' · belum ada kata sandi') : 'Belum ditambahkan'}</span></div>`;
      if (!user.email) em += `</div><form class="akun-pw" data-f="tambah"><span class="muted small">Tambahkan email &amp; kata sandi supaya bisa masuk tanpa Telegram.</span>
        <input type="email" name="email" required autocomplete="username" placeholder="Email" aria-label="Email">
        <input type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="Kata sandi (min. 8 karakter)" aria-label="Kata sandi">
        <button class="btn-s"${busy ? ' disabled' : ''}>Simpan email</button></form>`;
      else if (!user.password) em += `</div><form class="akun-pw" data-f="setpw"><span class="muted small">Atur kata sandi supaya bisa masuk dengan email ini.</span>
        <input type="hidden" name="username" value="${esc(user.email)}" autocomplete="username">
        <input type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="Kata sandi baru (min. 8 karakter)" aria-label="Kata sandi baru">
        <button class="btn-s"${busy ? ' disabled' : ''}>Atur kata sandi</button></form>`;
      else em += `${emOn ? `<label class="akun-sw"><input type="checkbox" data-n="notif_email"${user.notif_email ? ' checked' : ''}> Kirim alert</label>` : ''}<button type="button" class="linkbtn" data-a="pwedit">${pwEdit ? 'Batal' : 'Ubah kata sandi'}</button></div>`
        + (pwEdit ? `<form class="akun-pw" data-f="ubahpw"><input type="hidden" name="username" value="${esc(user.email)}" autocomplete="username">
        <input type="password" name="old" required autocomplete="current-password" placeholder="Kata sandi lama" aria-label="Kata sandi lama">
        <input type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="Kata sandi baru (min. 8 karakter)" aria-label="Kata sandi baru">
        <button class="btn-s"${busy ? ' disabled' : ''}>Simpan kata sandi</button></form>` : '');
      h += em + '</div>';
      if (!user.telegram && tgOn) h += '<p class="muted small">📲 Hubungkan Telegram supaya alert harga dan ringkasan pagi terkirim walau browser ditutup.</p>';
      if (user.telegram) h += `<p class="muted small">☀️ <b>Ringkasan pagi</b>${user.digest ? ' aktif' : ''}: tiap hari bursa sekitar 08:00 WIB bot mengirim ringkasan watchlist (sinyal multi-timeframe, pola baru, harga vs nilai wajar, pergerakan besar). Ketik /ringkasan di bot untuk melihatnya kapan saja. Bukan rekomendasi beli/jual.</p>`;
      h += '<p class="muted small">Yang tersinkron: watchlist (Indonesia & AS), portofolio, alert harga, dan screener pribadi. Server mengecek alert tiap 5 menit selama jam bursa; harga IDX dari Yahoo bisa tertunda ±10 menit.</p>';
    }
    h += `<div class="akun-acts"><button type="button" class="btn-s ghost2" data-a="sync">Sinkronkan sekarang</button><button type="button" class="btn-s ghost2" data-a="out">Keluar</button><button type="button" class="linkbtn akun-del" data-a="del">Hapus akun</button></div>`;
  }
  dlg.innerHTML = h;
  if (G.akunChanged) G.akunChanged();
  window.dispatchEvent(new Event('gs:akun')); // aplikasi.js (notifikasi HP) ikut menyesuaikan
  dlg.querySelectorAll('form[data-f] input[name]').forEach(i => {
    const k = i.form.dataset.f + ':' + i.name;
    if (k in keep && i.type !== 'hidden') i.value = keep[k];
    if (k === focusKey) i.focus();
  });
}
const PERSON_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>';
const TG_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.8.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.4 13.1 1.7 11.6c-1-.3-1-1 .2-1.5L20.6 2.9c.9-.3 1.6.2 1.3 1.4z"/></svg>';

dlg.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'tg') startTg();
  else if (a === 'magic') { const i = dlg.querySelector('form[data-f] input[name="email"]'); if (!i || !i.value.trim()) return say('Isi email dulu, lalu tekan "Kirim tautan masuk ke email".', true); startEmail(i.value.trim()); }
  else if (a === 'pwedit') { pwEdit = !pwEdit; dlgMsg = null; render(); }
  else if (a === 'noreset') { resetCode = null; dlgMsg = null; render(); }
  else if (a === 'cancel') { stopTg(); render(); }
  else if (a === 'sync') { await push(); await pull(); say(syncErr ? 'Sinkronisasi gagal: ' + syncErr : '✅ Data tersinkron.', !!syncErr); }
  else if (a === 'out') { await logoutCall(); signedOut(); mode = 'masuk'; say('Kamu sudah keluar. Data di browser ini tetap ada.'); }
  else if (a === 'del') {
    if (!confirm('Hapus akun GetStock beserta semua data cloud-nya? Data di browser ini tetap ada. Tindakan ini tidak bisa dibatalkan.')) return;
    try { await call('/me', { method: 'DELETE' }); signedOut(); say('Akun dan data cloud sudah dihapus.'); } catch (err) { say(err.message, true); }
  }
});
dlg.addEventListener('change', async e => {
  const n = e.target.dataset.n; if (!n) return;
  try { user = (await call('/me', { method: 'PATCH', body: { [n]: e.target.checked } })).user; } catch (err) { toast(err.message); }
  render();
});
dlg.addEventListener('click', e => {
  const m = e.target.closest('[data-mode]'); if (!m) return;
  mode = m.dataset.mode; dlgMsg = null; render();
  const f = dlg.querySelector('form[data-f] input[name="email"]'); if (f) f.focus();
});
// semua formulir email / kata sandi di dialog
dlg.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-f]'); if (!f || f.classList.contains('akun-x')) return;
  e.preventDefault();
  if (busy) return;
  const v = n => (f.elements[n] ? f.elements[n].value : '').trim();
  const pw = f.elements.password ? f.elements.password.value : '';
  const kind = f.dataset.f;
  busy = true; dlgMsg = null; render();
  try {
    if (kind === 'masuk' || kind === 'daftar') {
      const j = await call('/email/' + kind, { method: 'POST', body: { email: v('email'), password: pw } });
      busy = false; mode = 'masuk';
      await signedIn(j, kind === 'daftar' ? '✅ Akun dibuat dan kamu sudah masuk. Data di browser ini ikut tersimpan ke akun.' : null);
      return;
    }
    if (kind === 'lupa') { const j = await call('/email/lupa', { method: 'POST', body: { email: v('email') } }); busy = false; return say(j.message); }
    if (kind === 'reset') {
      const j = await call('/email/reset', { method: 'POST', body: { code: resetCode, password: pw } });
      resetCode = null; busy = false;
      await signedIn(j, '✅ Kata sandi baru tersimpan dan kamu sudah masuk.');
      return;
    }
    if (kind === 'tambah') { user = (await call('/email/daftar', { method: 'POST', body: { email: v('email'), password: pw } })).user; busy = false; return say('✅ Email & kata sandi tersimpan. Sekarang kamu juga bisa masuk dengan email.'); }
    if (kind === 'setpw' || kind === 'ubahpw') {
      user = (await call('/password', { method: 'POST', body: { old: f.elements.old ? f.elements.old.value : '', password: pw } })).user;
      busy = false; pwEdit = false; return say('✅ Kata sandi tersimpan.');
    }
    if (kind === 'email') { busy = false; return startEmail(v('email')); }
  } catch (err) { busy = false; say(err.message, true); return; }
  busy = false; render();
});

/* ---------- dipakai halaman Akun (akunpage.js) ---------- */
G.akun = {
  get user() { return user; }, get token() { return token; }, get cfg() { return cfg; },
  get syncedAt() { return syncedAt; }, get syncErr() { return syncErr; },
  open: openDlg,
  async saveProfile(b) { const j = await call('/profil', { method: 'PATCH', body: b }); user = j.user; render(); return user; },
  async logout() { await logoutCall(); signedOut(); mode = 'masuk'; toast('Kamu sudah keluar. Data di browser ini tetap ada.'); },
};

/* ---------- mulai ---------- */
render();
(async () => {
  try { cfg = await call('/config'); } catch { cfg = { db: false }; }
  const qs = new URLSearchParams(location.search), code = qs.get('masuk');
  if (qs.get('reset')) { resetCode = qs.get('reset'); history.replaceState(null, '', location.pathname + location.hash); render(); dlg.showModal(); }
  else if (code) { dlg.showModal(); await verifyEmail(code); }
  else if (token) await pull();
  render();
})();
// sinkron berkala tiap 5 menit (tiap tarikan membaca beberapa ratus baris D1); saat tab dibuka lagi langsung ditarik
setInterval(() => { if (token && !document.hidden) pull(); }, 5 * 60e3);
document.addEventListener('visibilitychange', () => { if (token && !document.hidden) pull(); });
}
