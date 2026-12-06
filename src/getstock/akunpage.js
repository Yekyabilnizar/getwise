/* GetStock – halaman Akun (#akun), dibuka dari ikon orang di header.
   Isi: kartu profil (masuk/daftar, pengaturan akun), tabel kepemilikan yang bisa ditambah, dihapus, dan disimpan,
   serta grafik nilai portofolio dari tanggal mulai (tanggal pertama input) sampai hari ini.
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
const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 7000); }
const money = (v, cur) => v == null || !isFinite(v) ? '—' : (cur === 'IDR' || !cur ? 'Rp' : cur + ' ') + fmtNum(v, cur || 'IDR');

let draft = null, dirty = false, quotes = {}, qAt = 0, chart = null, sVal = null, sCost = null, seq = 0, chartKey = '';

const saved = () => store.get('pf', []);
const copy = list => list.map(h => ({ s: h.s, lot: h.lot, avg: h.avg, d: h.d || '' }));
function normSym(v) {
  let s = String(v || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return '';
  if (/^[A-Z]{4}$/.test(s) && (G.state.market === 'id' || (G.INFO && G.INFO[s + '.JK']))) s += '.JK';
  return s;
}

/* ---------- tampilan ---------- */
function shell() {
  view.innerHTML = `
    <div class="vhead"><div><h1>Akun saya</h1><p class="muted">Kepemilikan saham dan perkembangan nilai portofolio kamu. Tersimpan di akun, jadi sama di semua perangkat.</p></div></div>
    <section class="card ak-prof" id="akProf"></section>
    <section class="card">
      <div class="ak-h"><h2>Kepemilikan saham</h2><span class="muted small" id="akAt"></span></div>
      <div class="scroll"><table class="tbl ak-tbl" id="akTbl"></table></div>
      <div class="ak-acts">
        <button type="button" class="btn-s ghost2" data-ak="add">+ Tambah saham</button>
        <span class="ak-dirty" id="akDirty" hidden>Ada perubahan yang belum disimpan</span>
        <button type="button" class="btn-s ghost2" data-ak="undo" id="akUndo" hidden>Batalkan</button>
        <button type="button" class="btn-s" data-ak="save" id="akSave" disabled>Simpan</button>
      </div>
      <p class="muted small">1 lot = 100 lembar (saham IDX). <b>Tanggal mulai</b> = kapan kamu mulai memegang saham itu; otomatis diisi tanggal pertama input dan bisa diubah. Grafik dihitung dari tanggal ini.</p>
    </section>
    <section class="card">
      <div class="ak-h"><h2>Nilai portofolio dari waktu ke waktu</h2><span class="muted small" id="akRange"></span></div>
      <div class="ak-kpi" id="akKpi"></div>
      <div class="chart ak-chart" id="akChart"></div>
      <p class="muted small" id="akNote">Nilai harian = jumlah lot × 100 × harga penutupan, untuk saham yang sudah dipegang pada tanggal itu. Garis putus-putus = modal (harga beli rata-rata). Belum termasuk dividen, fee, dan pajak.</p>
    </section>`;
}

function renderProf() {
  const A = G.akun || {}, u = A.user, cfg = A.cfg;
  const el = $('akProf'); if (!el) return;
  if (!cfg || !cfg.db) { el.innerHTML = '<p class="muted">Fitur akun belum aktif. Data kamu tetap tersimpan di browser ini.</p>'; return; }
  if (!A.token) {
    el.innerHTML = `<div class="ak-av">${PERSON}</div><div class="ak-pi"><b>Belum masuk</b><span class="muted small">Masuk atau buat akun supaya portofolio, watchlist, dan alert tersimpan dan sama di HP maupun laptop.</span></div>
      <div class="ak-pb"><button type="button" class="btn-s" data-ak="login">Masuk</button><button type="button" class="btn-s ghost2" data-ak="signup">Buat akun</button></div>`;
    return;
  }
  const name = u ? (u.email || u.telegram || 'Akun') : 'Memuat…';
  el.innerHTML = `<div class="ak-av on">${esc((name.replace(/^@/, '')[0] || '?').toUpperCase())}</div>
    <div class="ak-pi"><b>${esc(name)}</b><span class="muted small">${u ? [u.email ? '✉️ ' + esc(u.email) : '', u.telegram ? '📲 Telegram ' + esc(u.telegram) : ''].filter(Boolean).join(' · ') : ''}</span>
    <span class="muted small">${A.syncErr ? '⚠️ Sinkronisasi gagal: ' + esc(A.syncErr) : A.syncedAt ? '✅ Tersinkron pukul ' + A.syncedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'Menyinkronkan…'}</span></div>
    <div class="ak-pb"><button type="button" class="btn-s ghost2" data-ak="settings">Pengaturan akun</button><button type="button" class="btn-s ghost2" data-ak="logout">Keluar</button></div>`;
}

function rowHtml(h, i) {
  const q = quotes[h.s] || {}, cur = q.currency || (h.s.endsWith('.JK') ? 'IDR' : '');
  const sh = (num(h.lot) || 0) * 100, price = q.price ?? null, val = price != null ? price * sh : null, cost = (num(h.avg) || 0) * sh;
  const pl = val != null && cost ? val - cost : null;
  return `<tr data-i="${i}">
    <td><input class="ak-in ak-s" data-f="s" value="${esc(short(h.s))}" list="uniList" placeholder="BBCA" aria-label="Kode saham" autocomplete="off" spellcheck="false">${q.name ? `<span class="nm">${esc(q.name)}</span>` : ''}</td>
    <td class="n"><input class="ak-in" data-f="lot" type="number" min="1" step="1" inputmode="numeric" value="${esc(h.lot ?? '')}" placeholder="10" aria-label="Jumlah lot"></td>
    <td class="n"><input class="ak-in" data-f="avg" type="number" min="0" step="any" inputmode="decimal" value="${esc(h.avg ?? '')}" placeholder="9000" aria-label="Harga beli rata-rata"></td>
    <td><input class="ak-in ak-d" data-f="d" type="date" max="${todayStr()}" value="${esc(h.d || '')}" aria-label="Tanggal mulai"></td>
    <td class="n">${fmtNum(price, cur)}</td>
    <td class="n">${money(val, cur)}</td>
    <td class="n ${cls(pl)}">${money(pl, cur)}<span class="nm">${pl != null ? fmtPct(pl / cost * 100) : ''}</span></td>
    <td><button type="button" class="xbtn" data-ak="rm" aria-label="Hapus ${esc(short(h.s) || 'baris')}">🗑</button></td></tr>`;
}
function renderTable() {
  const t = $('akTbl'); if (!t) return;
  t.innerHTML = `<thead><tr><th>Kode</th><th class="n">Lot</th><th class="n">Harga beli rata²</th><th>Tanggal mulai</th><th class="n">Harga kini</th><th class="n">Nilai</th><th class="n">Untung/rugi</th><th></th></tr></thead><tbody>${
    draft.length ? draft.map(rowHtml).join('') : '<tr><td colspan="8" class="muted">Belum ada kepemilikan. Tekan <b>+ Tambah saham</b>.</td></tr>'}</tbody>`;
  // ringkasan total (rupiah)
  let tv = 0, tc = 0;
  draft.forEach(h => { const q = quotes[h.s]; if (q && q.price != null && (q.currency || 'IDR') === 'IDR') { tv += q.price * (num(h.lot) || 0) * 100; tc += (num(h.avg) || 0) * (num(h.lot) || 0) * 100; } });
  $('akAt').textContent = qAt ? `Total Rp${fmtNum(tv, 'IDR')} · ${tc ? fmtPct((tv / tc - 1) * 100) : '—'} · harga ${new Date(qAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : '';
  markDirty(dirty);
}
function markDirty(v) {
  dirty = v;
  $('akSave').disabled = !v; $('akUndo').hidden = !v; $('akDirty').hidden = !v;
}

/* ---------- harga & grafik ---------- */
async function loadQuotes() {
  const syms = [...new Set(draft.map(h => h.s).filter(Boolean))];
  if (!syms.length) return;
  const qs = await G.quotesFor(syms).catch(() => []);
  qs.forEach(q => { if (!q.error) quotes[q.symbol] = q; });
  qAt = Date.now();
  if (G.view === 'akun' && !view.contains(document.activeElement)) renderTable(); // jangan ganggu yang sedang mengetik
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
  const list = saved().filter(h => h.s && h.lot > 0);
  const key = JSON.stringify(list);
  if (!force && key === chartKey) return;
  chartKey = key;
  const id = ++seq;
  const kpi = $('akKpi'), note = $('akRange');
  if (!list.length) { kpi.innerHTML = '<p class="muted">Tambahkan kepemilikan untuk melihat grafik.</p>'; ensureChart(); sVal.setData([]); sCost.setData([]); note.textContent = ''; return; }
  const today = todayStr();
  const hs = list.map(h => ({ ...h, t0: dayTs(h.d && h.d <= today ? h.d : today) }));
  const start = Math.min(...hs.map(h => h.t0));
  kpi.innerHTML = '<p class="muted">Menghitung nilai harian…</p>';
  const items = await G.bulk([...new Set(hs.map(h => h.s))], rangeFor(start));
  if (id !== seq) return;
  const by = {}; items.forEach(it => { by[it.symbol] = it; });
  // mata uang grafik: rupiah bila ada saham IDR, selain itu mata uang saham pertama
  const curOf = h => by[h.s]?.currency || (h.s.endsWith('.JK') ? 'IDR' : '');
  const cur = hs.some(h => curOf(h) === 'IDR') ? 'IDR' : curOf(hs[0]);
  const use = hs.filter(h => curOf(h) === cur && by[h.s]);
  const skip = hs.length - use.length;
  const times = [...new Set(use.flatMap(h => by[h.s].t))].filter(t => t >= start - 86400).sort((a, b) => a - b);
  const ptr = {}, last = {};
  const vals = [], costs = [];
  for (const t of times) {
    let v = 0, c = 0, any = false;
    for (const h of use) {
      const it = by[h.s];
      let k = ptr[h.s] || 0;
      while (k < it.t.length && it.t[k] <= t) { if (it.c[k] != null) last[h.s] = it.c[k]; k++; }
      ptr[h.s] = k;
      if (t + 86400 > h.t0 && last[h.s] != null) { v += last[h.s] * h.lot * 100; c += h.avg * h.lot * 100; any = true; }
    }
    if (any) { vals.push({ time: t, value: v }); costs.push({ time: t, value: c }); }
  }
  // titik terakhir pakai harga terbaru (sama dengan tabel) bila semua harga tersedia
  if (vals.length && use.every(h => quotes[h.s] && quotes[h.s].price != null)) vals.at(-1).value = use.reduce((v, h) => v + quotes[h.s].price * h.lot * 100, 0);
  ensureChart();
  chart.applyOptions({ localization: { locale: 'id-ID', priceFormatter: p => fmtNum(p, cur) } });
  sVal.setData(vals); sCost.setData(costs); chart.timeScale().fitContent();
  if (!vals.length) { kpi.innerHTML = '<p class="muted">Data harga belum tersedia. Coba lagi sebentar.</p>'; return; }
  const v1 = vals.at(-1).value, c1 = costs.at(-1).value;
  let peak = -Infinity, dd = 0; vals.forEach(p => { peak = Math.max(peak, p.value); dd = Math.min(dd, p.value / peak - 1); });
  const fmtD = t => new Date(t * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  note.textContent = `${fmtD(vals[0].time)} – ${fmtD(vals.at(-1).time)}`;
  kpi.innerHTML = [
    ['Nilai sekarang', money(v1, cur), ''], ['Modal', money(c1, cur), ''],
    ['Untung/rugi', `${money(v1 - c1, cur)} <small>(${fmtPct((v1 / c1 - 1) * 100)})</small>`, cls(v1 - c1)],
    ['Penurunan terdalam', fmtPct(dd * 100), 'dn'],
  ].map(([k, v, c]) => `<div><span class="muted small">${k}</span><b class="${c}">${v}</b></div>`).join('')
    + (skip ? `<p class="muted small ak-skip">${skip} saham dalam mata uang lain atau tanpa data tidak masuk grafik.</p>` : '')
    + (list.some(h => !h.d) ? '<p class="muted small ak-skip">Ada saham tanpa tanggal mulai: dihitung mulai hari ini. Isi tanggalnya lalu tekan Simpan.</p>' : '');
}

/* ---------- interaksi ---------- */
view.addEventListener('input', e => {
  const inp = e.target.closest('[data-f]'); if (!inp) return;
  const i = +inp.closest('tr').dataset.i, f = inp.dataset.f;
  draft[i][f] = f === 's' ? normSym(inp.value) : f === 'd' ? inp.value : inp.value === '' ? '' : num(inp.value);
  markDirty(true);
});
view.addEventListener('change', e => { if (e.target.dataset.f === 's') loadQuotes(); });
view.addEventListener('click', e => {
  const b = e.target.closest('[data-ak]'); if (!b) return;
  const a = b.dataset.ak, A = G.akun || {};
  if (a === 'add') {
    draft.push({ s: '', lot: '', avg: '', d: todayStr() }); markDirty(true); renderTable();
    const ins = view.querySelectorAll('.ak-s'); ins[ins.length - 1].focus();
  } else if (a === 'rm') {
    draft.splice(+b.closest('tr').dataset.i, 1); markDirty(true); renderTable();
  } else if (a === 'undo') {
    draft = copy(saved()); markDirty(false); renderTable();
  } else if (a === 'save') save();
  else if (a === 'login' && A.open) A.open('masuk');
  else if (a === 'signup' && A.open) A.open('daftar');
  else if (a === 'settings' && A.open) A.open();
  else if (a === 'logout' && A.logout) A.logout();
});
function save() {
  const bad = draft.find(h => h.s || h.lot || h.avg ? !(h.s && num(h.lot) > 0 && num(h.avg) >= 0 && h.avg !== '') : false);
  if (bad) return toast('Lengkapi kode, lot, dan harga beli tiap baris dulu.');
  const out = [];
  draft.filter(h => h.s).forEach(h => {
    const lot = num(h.lot), avg = num(h.avg), d = h.d && h.d <= todayStr() ? h.d : todayStr();
    const ex = out.find(x => x.s === h.s);
    if (ex) { const tot = ex.lot + lot; ex.avg = (ex.avg * ex.lot + avg * lot) / tot; ex.lot = tot; if (d < ex.d) ex.d = d; } // kode sama digabung
    else out.push({ s: h.s, lot, avg, d });
  });
  store.set('pf', out); // akun.js mengunggah ke cloud
  try { window.dispatchEvent(new StorageEvent('storage', { key: 'pf' })); } catch {} // menu Portofolio ikut diperbarui
  draft = copy(out); markDirty(false); renderTable(); loadQuotes().finally(() => loadChart(true));
  toast((G.akun && G.akun.token) ? '✅ Kepemilikan disimpan dan disinkronkan ke akun.' : '✅ Kepemilikan disimpan di browser ini. Masuk ke akun supaya tersinkron.');
}

// data berubah dari menu Portofolio, tab lain, atau sinkronisasi akun
window.addEventListener('storage', e => {
  if (e.key !== 'pf' || !draft) return;
  if (!dirty) { draft = copy(saved()); if (G.view === 'akun') { renderTable(); loadQuotes(); } }
  if (G.view === 'akun') loadChart();
});

const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>';
G.akunChanged = () => { if (G.view === 'akun') renderProf(); };
G.loaders = G.loaders || {};
G.loaders.akun = () => {
  if (!draft) { shell(); draft = copy(saved()); }
  if (!dirty) draft = copy(saved());
  renderProf(); renderTable(); loadQuotes().finally(() => loadChart());
};
}
