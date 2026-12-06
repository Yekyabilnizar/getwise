/* GetStock – halaman Akun (#akun), dibuka dari ikon orang di header.
   Isi: kartu profil (foto, username, edit profil, pengaturan akun), ringkasan kepemilikan (hanya-baca; tambah/ubah/hapus
   di menu Portofolio & alert), dan grafik nilai portofolio dari tanggal mulai sampai hari ini.
   Data kepemilikan = kunci 'pf' yang sama dengan menu Portofolio, jadi ikut tersinkron ke akun email/Telegram (akun.js). */
{
const G = window.GS;
const { store, esc, fmtNum, fmtPct, cls } = G;
const LW = window.LightweightCharts;
const $ = id => document.getElementById(id);
const view = $('v-akun');
const todayStr = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // tanggal WIB
const dayTs = d => Date.parse(d + 'T00:00:00+07:00') / 1000;
const short = s => String(s).replace(/\.JK$/, '');
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 7000); }
const money = (v, cur) => v == null || !isFinite(v) ? '—' : (cur === 'IDR' || !cur ? 'Rp' : cur + ' ') + fmtNum(v, cur || 'IDR');
const fmtDate = d => d ? new Date(d + 'T00:00:00+07:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '—';

let iv = store.get('akIv', 'H'), daily = { vals: [], costs: [] }; // tampilan grafik: H harian, M mingguan, B bulanan
let quotes = {}, qAt = 0, chart = null, sVal = null, sCost = null, seq = 0, chartKey = '', ready = false;
let editing = false, photo = undefined, busy = false; // photo: undefined = tidak diubah, null = dihapus, string = data URL baru
const saved = () => store.get('pf', []).filter(h => h && h.s);

/* ---------- tampilan ---------- */
function shell() {
  view.innerHTML = `
    <div class="vhead"><div><h1>Akun saya</h1><p class="muted">Profil, kepemilikan saham, dan perkembangan nilai portofolio kamu. Tersimpan di akun, jadi sama di semua perangkat.</p></div></div>
    <section class="card ak-prof" id="akProf"></section>
    <section class="card">
      <div class="ak-h"><h2>Kepemilikan saham</h2><span class="muted small" id="akAt"></span></div>
      <div class="scroll"><table class="tbl ak-tbl" id="akTbl"></table></div>
      <div class="ak-acts"><a class="btn-s ghost2" href="#portofolio">✏️ Tambah, ubah, atau hapus di Portofolio &amp; alert</a></div>
      <p class="muted small">1 lot = 100 lembar (saham IDX). <b>Tanggal mulai</b> = pembelian pertama yang masih dipegang. Grafik di bawah dihitung dari riwayat transaksi (atau tanggal mulai untuk saham tanpa riwayat).</p>
    </section>
    <section class="card">
      <div class="ak-h"><h2>Nilai portofolio dari waktu ke waktu</h2><span class="muted small" id="akRange"></span></div>
      <div class="seg ak-iv" id="akIv" role="group" aria-label="Tampilan grafik"><button type="button" data-iv="H">Harian</button><button type="button" data-iv="M">Mingguan</button><button type="button" data-iv="B">Bulanan</button></div>
      <div class="ak-kpi" id="akKpi"></div>
      <div class="chart ak-chart" id="akChart"></div>
      <p class="muted small" id="akNote">Nilai harian = jumlah lot × 100 × harga penutupan, untuk saham yang sudah dipegang pada tanggal itu. Garis putus-putus = modal (biaya saham yang masih dipegang, metode harga rata-rata). Jual sebagian, dividen, dan fee diambil dari <a href="#portofolio">Riwayat transaksi</a>; hasilnya ada di angka Terealisasi.</p>
    </section>`;
}

const avatarHtml = (u, cls2 = 'ak-av') => {
  const src = photo !== undefined ? photo : u && u.avatar;
  if (src) return `<div class="${cls2} img"><img src="${esc(src)}" alt=""></div>`;
  const name = u ? (u.username || u.email || u.telegram || '') : '';
  const ini = name.replace(/^@/, '')[0];
  return `<div class="${cls2}${ini ? ' on' : ''}">${ini ? esc(ini.toUpperCase()) : PERSON}</div>`;
};

function renderProf() {
  const A = G.akun || {}, u = A.user, cfg = A.cfg;
  const el = $('akProf'); if (!el) return;
  if (!cfg || !cfg.db) { el.innerHTML = '<p class="muted">Fitur akun belum aktif. Data kamu tetap tersimpan di browser ini.</p>'; return; }
  if (!A.token) {
    editing = false;
    el.innerHTML = `${avatarHtml(null)}<div class="ak-pi"><b>Belum masuk</b><span class="muted small">Masuk atau buat akun supaya portofolio, watchlist, dan alert tersimpan dan sama di HP maupun laptop.</span></div>
      <div class="ak-pb"><button type="button" class="btn-s" data-ak="login">Masuk</button><button type="button" class="btn-s ghost2" data-ak="signup">Buat akun</button></div>`;
    return;
  }
  if (editing && u) {
    if (el.querySelector('.ak-edit')) { // jangan gambar ulang formulir yang sedang diisi; cukup perbarui pratinjau foto
      el.querySelector('.ak-ed-av').innerHTML = avatarHtml(u, 'ak-av big');
      el.querySelector('[data-ak="rmphoto"]').hidden = !(photo !== undefined ? photo : u.avatar);
      el.querySelectorAll('button').forEach(b => { if (b.dataset.ak !== 'cancel') b.disabled = busy; });
      return;
    }
    el.innerHTML = `<form class="ak-edit" id="akEdit">
      <div class="ak-ed-av">${avatarHtml(u, 'ak-av big')}</div>
      <div class="ak-ed-f">
        <b>Edit profil</b>
        <div class="ak-ed-ph"><label class="btn-s ghost2 ak-file">📷 Pilih foto<input type="file" accept="image/*" id="akPhoto" hidden></label>
          <button type="button" class="linkbtn" data-ak="rmphoto"${(photo !== undefined ? photo : u.avatar) ? '' : ' hidden'}>Hapus foto</button></div>
        <label class="ak-lab">Username<input id="akUser" value="${esc(u.username || '')}" maxlength="24" autocomplete="username" spellcheck="false" placeholder="mis. yeky_saham" pattern="[A-Za-z0-9_.]{3,24}"></label>
        <span class="muted small">3–24 karakter: huruf, angka, titik, atau garis bawah. Foto dipotong persegi dan diperkecil otomatis.</span>
        <div class="ak-pb"><button class="btn-s" type="submit"${busy ? ' disabled' : ''}>Simpan profil</button><button type="button" class="btn-s ghost2" data-ak="cancel">Batal</button></div>
      </div></form>`;
    return;
  }
  const name = u ? (u.username || u.email || u.telegram || 'Akun') : 'Memuat…';
  el.innerHTML = `${avatarHtml(u)}
    <div class="ak-pi"><b>${esc(name)}</b><span class="muted small">${u ? [u.username && u.email ? '✉️ ' + esc(u.email) : '', u.telegram ? '📲 Telegram ' + esc(u.telegram) : ''].filter(Boolean).join(' · ') : ''}</span>
    <span class="muted small">${A.syncErr ? '⚠️ Sinkronisasi gagal: ' + esc(A.syncErr) : A.syncedAt ? '✅ Tersinkron pukul ' + A.syncedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'Menyinkronkan…'}</span></div>
    <div class="ak-pb"><button type="button" class="btn-s" data-ak="edit"${u ? '' : ' disabled'}>Edit profil</button><button type="button" class="btn-s ghost2" data-ak="settings">Pengaturan akun</button><button type="button" class="btn-s ghost2" data-ak="logout">Keluar</button></div>`;
}

function rowHtml(h) {
  const q = quotes[h.s] || {}, cur = q.currency || (h.s.endsWith('.JK') ? 'IDR' : '');
  const sh = h.lot * 100, price = q.price ?? null, val = price != null ? price * sh : null, cost = h.avg * sh;
  const pl = val != null && cost ? val - cost : null;
  return `<tr data-s="${esc(h.s)}"><td><b>${esc(short(h.s))}</b>${q.name ? `<span class="nm">${esc(q.name)}</span>` : ''}</td>
    <td class="n">${fmtNum(h.lot, '', 0)}</td><td class="n">${fmtNum(h.avg, cur)}</td><td>${fmtDate(h.d)}</td>
    <td class="n">${fmtNum(price, cur)}</td><td class="n">${money(val, cur)}</td>
    <td class="n ${cls(pl)}">${money(pl, cur)}<span class="nm">${pl != null ? fmtPct(pl / cost * 100) : ''}</span></td></tr>`;
}
function renderTable() {
  const t = $('akTbl'); if (!t) return;
  const list = saved();
  t.innerHTML = `<thead><tr><th>Kode</th><th class="n">Lot</th><th class="n">Harga beli rata²</th><th>Tanggal mulai</th><th class="n">Harga kini</th><th class="n">Nilai</th><th class="n">Untung/rugi</th></tr></thead><tbody>${
    list.length ? list.map(rowHtml).join('') : '<tr><td colspan="7" class="muted">Belum ada kepemilikan. Tambahkan lewat menu <a href="#portofolio">Portofolio &amp; alert</a>.</td></tr>'}</tbody>`;
  let tv = 0, tc = 0;
  list.forEach(h => { const q = quotes[h.s]; if (q && q.price != null && (q.currency || 'IDR') === 'IDR') { tv += q.price * h.lot * 100; tc += h.avg * h.lot * 100; } });
  $('akAt').textContent = qAt && list.length ? `Total Rp${fmtNum(tv, 'IDR')} · ${tc ? fmtPct((tv / tc - 1) * 100) : '—'} · harga ${new Date(qAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : '';
}

/* ---------- harga & grafik ---------- */
async function loadQuotes() {
  const syms = [...new Set(saved().map(h => h.s))];
  if (!syms.length) return;
  const qs = await G.quotesFor(syms).catch(() => []);
  qs.forEach(q => { if (!q.error) quotes[q.symbol] = q; });
  qAt = Date.now();
  if (G.view === 'akun') renderTable();
}

function rangeFor(start) {
  const days = (Date.now() / 1000 - start) / 86400;
  return days <= 85 ? '3mo' : days <= 175 ? '6mo' : days <= 360 ? '1y' : days <= 725 ? '2y' : '5y';
}
function ensureChart() {
  if (chart) return;
  chart = G.regChart(LW.createChart($('akChart'), {
    layout: { background: { color: 'transparent' }, fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif', attributionLogo: false },
    autoSize: true, handleScroll: { mouseWheel: false, pressedMouseMove: true }, handleScale: { mouseWheel: false, pinch: true },
    rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false }, localization: { locale: 'id-ID', priceFormatter: v => fmtNum(v, 'IDR') },
  }));
  sVal = chart.addAreaSeries({ lineColor: '#E8A90C', topColor: 'rgba(232,169,12,.35)', bottomColor: 'rgba(232,169,12,0)', lineWidth: 2, priceLineVisible: false, title: 'Nilai' });
  sCost = chart.addLineSeries({ color: '#64748b', lineWidth: 1.5, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title: 'Modal' });
}
async function loadChart(force) {
  const L = window.Ledger, today = todayStr();
  const list = saved().filter(h => h.s && h.lot > 0), tx = store.get('tx', []);
  const evs = L.events(list, tx, today); // transaksi + kepemilikan lama (tanpa riwayat) sebagai pembelian
  const key = JSON.stringify(evs);
  if (!force && key === chartKey) return;
  chartKey = key;
  const id = ++seq;
  const kpi = $('akKpi'), note = $('akRange');
  const empty = msg => { kpi.innerHTML = `<p class="muted">${msg}</p>`; ensureChart(); daily = { vals: [], costs: [] }; drawSeries(); note.textContent = ''; };
  if (!evs.length) return empty('Tambahkan kepemilikan untuk melihat grafik.');
  const syms = [...new Set(evs.map(t => t.s))];
  const start = dayTs(evs[0].d);
  kpi.innerHTML = '<p class="muted">Menghitung nilai harian…</p>';
  const items = await G.bulk(syms, rangeFor(start - 7 * 86400));
  if (id !== seq) return;
  if (!items.length) return empty('Harga historis belum bisa diambil dari server. Coba muat ulang beberapa saat lagi.');
  const by = {}; items.forEach(it => { by[it.symbol] = it; });
  // mata uang grafik: rupiah bila ada saham IDR, selain itu mata uang saham pertama
  const curOf = s => by[s]?.currency || (s.endsWith('.JK') ? 'IDR' : '');
  const cur = syms.some(s => curOf(s) === 'IDR') ? 'IDR' : curOf(syms[0]);
  const use = syms.filter(s => curOf(s) === cur && by[s]), skip = syms.length - use.length;
  const ev = evs.filter(t => use.includes(t.s));
  // transaksi berlaku mulai candle pada/sesudah tanggalnya; tanggal sesudah candle terakhir (hari ini, akhir pekan) di candle terakhir
  const { vals, costs } = L.timeline(ev, by, dayTs);
  // titik "sekarang" dari harga terbaru (sama dengan tabel); bila hanya ada satu candle, grafik tetap berupa garis
  const { pos, tot } = L.replay(ev);
  const held = pos.filter(p => p.lot > 0);
  if (vals.length && held.every(p => quotes[p.s] && quotes[p.s].price != null)) {
    const live = held.reduce((v, p) => v + quotes[p.s].price * p.lot * 100, 0), nowT = Math.floor(Date.now() / 1000);
    if (vals.length === 1 && nowT > vals[0].time + 3600) { vals.push({ time: nowT, value: live }); costs.push({ time: nowT, value: costs[0].value }); }
    else vals.at(-1).value = live;
  }
  ensureChart();
  chart.applyOptions({ localization: { locale: 'id-ID', priceFormatter: p => fmtNum(p, cur) } });
  daily = { vals, costs }; drawSeries();
  if (!vals.length) { kpi.innerHTML = '<p class="muted">Data harga belum tersedia. Coba lagi sebentar.</p>'; return; }
  const v1 = vals.at(-1).value, c1 = costs.at(-1).value, un = v1 - c1, net = tot.realized + tot.div - tot.fee;
  const fmtD = t => new Date(t * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  note.textContent = `${fmtD(vals[0].time)} – ${fmtD(vals.at(-1).time)}`;
  kpi.innerHTML = [
    ['Nilai sekarang', money(v1, cur), ''], ['Modal', money(c1, cur), ''],
    ['Belum terealisasi', `${money(un, cur)}${c1 ? ` <small>(${fmtPct((v1 / c1 - 1) * 100)})</small>` : ''}`, cls(un)],
    ['Terealisasi + dividen − fee', money(net, cur), cls(net)],
    ['Total untung/rugi', money(un + net, cur), cls(un + net)],
  ].map(([k, v, c]) => `<div><span class="muted small">${k}</span><b class="${c}">${v}</b></div>`).join('')
    + (skip ? `<p class="muted small ak-skip">${skip} saham dalam mata uang lain atau tanpa data tidak masuk grafik.</p>` : '')
    + (list.some(h => !h.d && !(Array.isArray(tx) && tx.some(t => t && t.s === h.s))) ? '<p class="muted small ak-skip">⚠️ Ada saham tanpa tanggal mulai, jadi dihitung mulai hari ini. Isi tanggalnya di kolom <b>Mulai</b> pada menu <a href="#portofolio">Portofolio &amp; alert</a> supaya grafik menampilkan riwayatnya.</p>' : '');
}

/* ---------- tampilan harian / mingguan / bulanan: titik terakhir tiap periode (nilai penutupan periode) ---------- */
function periodKey(t) {
  const d = new Date((t + 7 * 3600) * 1000); // WIB
  if (iv === 'B') return d.getUTCFullYear() * 100 + d.getUTCMonth();
  const day = (d.getUTCDay() + 6) % 7; // Senin = 0
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5 - day));
}
function bucket(arr) {
  if (iv === 'H') return arr;
  const out = [];
  arr.forEach(p => { const k = periodKey(p.time); if (out.length && out.at(-1).k === k) out[out.length - 1] = { k, time: p.time, value: p.value }; else out.push({ k, time: p.time, value: p.value }); });
  return out.map(({ time, value }) => ({ time, value }));
}
function drawSeries() {
  if (!chart) return;
  document.querySelectorAll('#akIv [data-iv]').forEach(b => b.setAttribute('aria-pressed', b.dataset.iv === iv));
  const v = bucket(daily.vals), c = bucket(daily.costs);
  const line = iv !== 'H' && v.length < 40; // sedikit titik: tampilkan penanda
  sVal.applyOptions({ pointMarkersVisible: line });
  sVal.setData(v); sCost.setData(c); chart.timeScale().fitContent();
}

/* ---------- foto profil: potong persegi di tengah, perkecil ke 160 px, JPEG (±10 KB) ---------- */
function toAvatar(file) {
  return new Promise((ok, no) => {
    if (!file || !/^image\//.test(file.type)) return no(new Error('Pilih file gambar (JPG, PNG, dll.).'));
    if (file.size > 15e6) return no(new Error('Foto terlalu besar (maks. 15 MB).'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const S = 160, m = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas'); c.width = c.height = S;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
      x.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, S, S);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Gambar tidak bisa dibaca.')); };
    img.src = url;
  });
}

/* ---------- interaksi ---------- */
view.addEventListener('click', e => {
  const ivb = e.target.closest('[data-iv]');
  if (ivb) { iv = ivb.dataset.iv; store.set('akIv', iv); drawSeries(); return; }
  const b = e.target.closest('[data-ak]'); if (!b) return;
  const a = b.dataset.ak, A = G.akun || {};
  if (a === 'login' && A.open) A.open('masuk');
  else if (a === 'signup' && A.open) A.open('daftar');
  else if (a === 'settings' && A.open) A.open();
  else if (a === 'logout' && A.logout) A.logout();
  else if (a === 'edit') { editing = true; photo = undefined; renderProf(); $('akUser') && $('akUser').focus(); }
  else if (a === 'cancel') { editing = false; photo = undefined; renderProf(); }
  else if (a === 'rmphoto') { photo = null; renderProf(); }
});
view.addEventListener('change', async e => {
  if (e.target.id !== 'akPhoto') return;
  try { photo = await toAvatar(e.target.files[0]); renderProf(); }
  catch (err) { toast(err.message); }
  e.target.value = '';
});
view.addEventListener('submit', async e => {
  if (e.target.id !== 'akEdit') return;
  e.preventDefault();
  const A = G.akun || {};
  if (!A.saveProfile || busy) return;
  const body = { username: $('akUser').value.trim() };
  if (photo !== undefined) body.avatar = photo;
  busy = true; renderProf();
  try {
    await A.saveProfile(body);
    editing = false; photo = undefined; toast('✅ Profil disimpan.');
  } catch (err) { toast(err.message); }
  busy = false; renderProf();
});

// data berubah dari menu Portofolio, tab lain, atau sinkronisasi akun
window.addEventListener('storage', e => {
  if ((e.key !== 'pf' && e.key !== 'tx') || !ready || G.view !== 'akun') return;
  renderTable(); loadQuotes().finally(() => loadChart());
});

const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>';
G.akunChanged = () => { if (G.view === 'akun') renderProf(); };
G.loaders = G.loaders || {};
G.loaders.akun = () => {
  if (!ready) { shell(); ready = true; }
  renderProf(); renderTable(); loadQuotes().finally(() => loadChart());
};
// halaman dibuka langsung di /#akun: router sudah jalan sebelum file ini dimuat
if (G.view === 'akun') G.loaders.akun();
}
