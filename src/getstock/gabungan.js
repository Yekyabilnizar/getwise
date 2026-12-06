/* GetStock – Screener gabungan: saring ±330 saham sekaligus dengan nilai wajar, F-score, sinyal multi-timeframe, pola terbaru,
   dan rating kekuatan relatif (RS). Data dihitung di server (worker/gabungan.js) dan disimpan di D1, jadi halaman cukup
   mengambil satu daftar. Saham yang belum dihitung bisa dihitung sekarang lewat /gabungan/hitung. Bukan rekomendasi. */
{
const G = window.GS;
const { fmtNum, esc, store, api } = G;
const $ = id => document.getElementById(id);
const API = '/api/getstock/gabungan';

/* ---------- filter ---------- */
const DEF = { mos: '', f: '', sig: '', agree: false, pat: '', rs: '', sector: '', liq: '', pe: '', roe: '', trend: false, q: '', fundOnly: false };
let F = { ...DEF, ...store.get('gbF', {}) };
const PRESETS = [
  { id: 'murah-naik', ic: '💎', name: 'Murah & teknikal membaik', desc: 'MoS ≥ 15%, F-score ≥ 6, sinyal gabungan beli', f: { mos: '15', f: '6', sig: '1' } },
  { id: 'kualitas-momentum', ic: '🚀', name: 'Kualitas + momentum', desc: 'F-score ≥ 7 dan RS ≥ 80', f: { f: '7', rs: '80' } },
  { id: 'rebound', ic: '🪃', name: 'Murah dengan pola pembalikan', desc: 'MoS ≥ 30% dan pola bullish 10 hari terakhir', f: { mos: '30', pat: 'bull' } },
  { id: 'pemimpin', ic: '🏆', name: 'Pemimpin pasar', desc: 'RS ≥ 90, sinyal beli searah 3 timeframe', f: { rs: '90', sig: '1', agree: true } },
  { id: 'aman', ic: '🛡️', name: 'Fundamental kuat, tidak mahal', desc: 'F-score ≥ 7, MoS ≥ 0%, ROE ≥ 12%', f: { f: '7', mos: '0', roe: '12' } },
  { id: 'hindari', ic: '⚠️', name: 'Mahal & melemah', desc: 'MoS ≤ −30% dan sinyal gabungan jual', f: { mos: '-30', sig: '-1' } },
];
const SIG = [['', 'Semua'], ['2', 'Beli kuat'], ['1', 'Beli ke atas'], ['0', 'Netral'], ['-1', 'Jual ke bawah'], ['-2', 'Jual kuat']];
const PAT_NAMES = { bullEngulf: 'Bullish engulfing', bearEngulf: 'Bearish engulfing', hammer: 'Hammer', shooting: 'Shooting star', doji: 'Doji', morningStar: 'Morning star', eveningStar: 'Evening star', threeSoldiers: 'Three white soldiers', threeCrows: 'Three black crows' };

function pass(r) {
  const n = v => (v === '' || v == null ? null : +v);
  if (F.mos !== '') { const m = n(F.mos) / 100; if (r.mos == null || (m < 0 ? r.mos > m : r.mos < m)) return false; }
  if (F.f !== '' && !(r.fund && r.fund.f != null && r.fund.fN >= 5 && r.fund.f >= n(F.f))) return false;
  if (F.sig !== '') {
    const a = r.sig && r.sig.all, v = n(F.sig); if (!a || a.level == null) return false;
    if (v === 2 && a.level < 2) return false; if (v === 1 && a.level < 1) return false; if (v === 0 && a.level !== 0) return false;
    if (v === -1 && a.level > -1) return false; if (v === -2 && a.level > -2) return false;
  }
  if (F.agree && !(r.sig && r.sig.all && r.sig.all.agree && r.sig.all.n === 3)) return false;
  if (F.pat) {
    const ps = r.pats || [];
    if (F.pat === 'bull' ? !ps.some(p => p.dir > 0) : F.pat === 'bear' ? !ps.some(p => p.dir < 0) : F.pat === 'any' ? !ps.length : !ps.some(p => p.type === F.pat)) return false;
  }
  if (F.rs !== '' && !(r.rs && r.rs.rating >= n(F.rs))) return false;
  if (F.sector && r.sector !== F.sector) return false;
  if (F.liq !== '' && !(r.value >= n(F.liq) * (isUS() ? 1e6 : 1e9))) return false;
  if (F.pe !== '' && !(r.fund && r.fund.pe > 0 && r.fund.pe <= n(F.pe))) return false;
  if (F.roe !== '' && !(r.fund && r.fund.roe != null && r.fund.roe * 100 >= n(F.roe))) return false;
  if (F.trend && r.trend !== 1) return false;
  if (F.fundOnly && !r.fund) return false;
  if (F.q) { const q = F.q.toLowerCase(); if (!r.code.toLowerCase().includes(q) && !(r.name || '').toLowerCase().includes(q)) return false; }
  return true;
}
const isUS = () => G.state.market === 'us';

/* ---------- data ---------- */
let data = null, dataMk = null, loading = false, filling = false, sort = ['mos', -1];
// rating RS dihitung ulang di browser supaya tetap benar setelah sebagian saham dihitung ulang
function rank(rows) {
  const r = rows.filter(x => x.rs && x.rs.raw != null).sort((a, b) => a.rs.raw - b.rs.raw);
  r.forEach((x, i) => { x.rs.rating = r.length > 1 ? Math.max(1, Math.round(1 + (i / (r.length - 1)) * 98)) : 50; });
}
async function load(force) {
  const m = G.state.market;
  if (loading || (!force && data && dataMk === m && Date.now() - data.at < 120000)) return render();
  loading = true; info('Memuat data screener gabungan…');
  try {
    const d = await api(`${API}?market=${m}`);
    data = { ...d, at: Date.now() }; dataMk = m; rank(data.rows);
  } catch (e) { info('Gagal memuat: ' + e.message); loading = false; return; }
  loading = false;
  if (m !== G.state.market) return load(true);
  render();
  // sedikit saham yang belum ada: langsung lengkapi; banyak: tunggu cron atau tombol
  if (data.missing.length && data.missing.length <= 12) fill();
}
async function fill() {
  if (!data || filling || !data.missing.length) return;
  filling = true; const m = dataMk, todo = data.missing.slice(0, 60), parts = [];
  for (let i = 0; i < todo.length; i += 2) parts.push(todo.slice(i, i + 2));
  let done = 0;
  const one = async p => {
    try {
      const r = await api(`${API}/hitung?symbols=${encodeURIComponent(p.join(','))}`);
      if (dataMk !== m) return;
      r.rows.forEach(x => { const i = data.rows.findIndex(y => y.s === x.s); if (i >= 0) data.rows[i] = x; else data.rows.push(x); });
      data.missing = data.missing.filter(s => !p.includes(s));
    } catch (e) { console.warn('gabungan hitung', e); }
    done += p.length; status(`Menghitung saham yang belum ada… ${done}/${todo.length}`);
  };
  for (let i = 0; i < parts.length; i += 2) { await Promise.all(parts.slice(i, i + 2).map(one)); if (dataMk !== m) break; }
  filling = false; if (dataMk === m) { rank(data.rows); render(); }
}
const info = t => { $('gbInfo').textContent = t; };
const status = t => { $('gbStatus').innerHTML = esc(t); };

/* ---------- tampilan ---------- */
const pct = (v, d = 0) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + (v * 100).toLocaleString('id-ID', { maximumFractionDigits: d }) + '%');
const lvlCls = l => (l == null ? 'neu' : l > 0 ? 'pos' : l < 0 ? 'neg' : 'neu');
const sigCell = s => {
  if (!s || !s.all) return '<td class="muted">—</td>';
  const dot = (x, k) => `<i class="gb-dot ${lvlCls(x && x.level)}" title="${k}: ${esc(x ? x.label : 'data kurang')}">${k[0]}</i>`;
  return `<td><span class="t ${lvlCls(s.all.level)}">${esc(s.all.label)}</span> <span class="gb-tf">${dot(s.d, 'Harian')}${dot(s.w, 'Mingguan')}${dot(s.m, 'Bulanan')}</span></td>`;
};
const patCell = ps => !ps || !ps.length ? '<td class="muted">—</td>'
  : `<td class="gb-pat">${ps.slice(0, 2).map(p => `<span class="${p.dir > 0 ? 'up' : p.dir < 0 ? 'dn' : 'muted'}" title="${p.age ? p.age + ' hari lalu' : 'hari ini'}">${esc(p.name)}</span>`).join('')}${ps.length > 2 ? `<small class="muted">+${ps.length - 2}</small>` : ''}</td>`;
const fCell = f => (!f || f.f == null ? '<td class="n muted">—</td>' : `<td class="n"><b class="${f.fLevel === 'kuat' ? 'up' : f.fLevel === 'lemah' ? 'dn' : ''}">${f.f}</b><small class="muted">/${f.fN}</small></td>`);
const COLS = [
  ['code', 'Kode', r => `<td><b>${esc(r.code)}</b><span class="nm">${esc(r.name)}</span></td>`, r => r.code],
  ['price', 'Harga', r => `<td class="n">${fmtNum(r.price, r.cur)}</td>`, r => r.price],
  ['m1', '1B', r => `<td class="n ${r.m1 > 0 ? 'up' : r.m1 < 0 ? 'dn' : ''}">${pct(r.m1, 1)}</td>`, r => r.m1],
  ['fair', 'Nilai wajar', r => `<td class="n" title="${r.fund && r.fund.nFair ? 'Median ' + r.fund.nFair + ' metode' : ''}">${r.fund ? fmtNum(r.fund.fair, r.cur) : '—'}</td>`, r => r.fund && r.fund.fair],
  ['mos', 'MoS', r => `<td class="n ${r.mos > 0.15 ? 'up' : r.mos < -0.15 ? 'dn' : ''}">${pct(r.mos)}</td>`, r => r.mos],
  ['f', 'F-score', r => fCell(r.fund), r => r.fund && r.fund.fN >= 5 ? r.fund.f : null],
  ['sig', 'Sinyal (H·M·B)', r => sigCell(r.sig), r => r.sig && r.sig.all && r.sig.all.score],
  ['pat', 'Pola 10 hari', r => patCell(r.pats), r => (r.pats || []).reduce((s, p) => s + p.dir, 0)],
  ['rs', 'RS', r => `<td class="n">${r.rs && r.rs.rating ? `<b class="${r.rs.rating >= 80 ? 'up' : r.rs.rating <= 20 ? 'dn' : ''}">${r.rs.rating}</b>` : '—'}</td>`, r => r.rs && r.rs.rating],
  ['roe', 'ROE', r => `<td class="n">${r.fund && r.fund.roe != null ? pct(r.fund.roe, 1).replace('+', '') : '—'}</td>`, r => r.fund && r.fund.roe],
  ['pe', 'PER', r => `<td class="n">${r.fund && r.fund.pe > 0 ? fmtNum(r.fund.pe, '', 1) + 'x' : '—'}</td>`, r => r.fund && r.fund.pe > 0 ? r.fund.pe : null],
  ['sector', 'Sektor', r => `<td class="sec">${esc(r.sector)}</td>`, r => r.sector],
];
function render() {
  if (!data || dataMk !== G.state.market) return;
  const rows = data.rows, list = rows.filter(pass);
  const [sk, sd] = sort, col = COLS.find(c => c[0] === sk) || COLS[4], key = col[3];
  list.sort((a, b) => { const x = key(a), y = key(b); if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? sd * x.localeCompare(y) : sd * (x - y); });
  const withF = rows.filter(r => r.fund).length, withT = rows.filter(r => r.sig).length;
  const last = Math.max(0, ...rows.map(r => r.techAt || 0));
  info(`${list.length} dari ${rows.length} saham cocok`);
  status(`Data siap: teknikal ${withT}/${data.total} saham, fundamental ${withF}/${data.total}${last ? ` · pembaruan terakhir ${new Date(last).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}. Teknikal dihitung ulang tiap ±6 jam, fundamental tiap ±3 hari.`);
  $('gbFill').hidden = !data.missing.length || filling;
  $('gbFill').textContent = `Hitung ${Math.min(60, data.missing.length)} saham yang belum ada sekarang`;
  // sektor
  const secs = [...new Set(rows.map(r => r.sector).filter(Boolean))].sort();
  $('gbSector').innerHTML = '<option value="">Semua sektor</option>' + secs.map(s => `<option${s === F.sector ? ' selected' : ''}>${esc(s)}</option>`).join('');
  $('gbLiqU').textContent = isUS() ? 'juta USD' : 'miliar Rp';
  const show = list.slice(0, 300);
  $('gbTable').innerHTML = `<thead><tr>${COLS.map(([k, t]) => `<th data-k="${k}" class="${['code', 'sig', 'pat', 'sector'].includes(k) ? '' : 'n'}" aria-sort="${sk === k ? (sd > 0 ? 'ascending' : 'descending') : 'none'}">${esc(t)}${sk === k ? (sd > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${
    show.map(r => `<tr data-s="${esc(r.s)}" tabindex="0">${COLS.map(c => c[2](r)).join('')}</tr>`).join('')
    || `<tr><td colspan="${COLS.length}" class="muted">Tidak ada saham yang cocok. Coba longgarkan filternya.</td></tr>`}</tbody>`;
  renderPresets();
}
function renderPresets() {
  const on = p => Object.entries({ ...DEF, ...p.f }).every(([k, v]) => ['sector', 'q', 'liq'].includes(k) || String(F[k]) === String(v));
  $('gbPresets').innerHTML = PRESETS.map(p => `<button type="button" class="sc-card${on(p) ? ' on' : ''}" data-p="${p.id}"><span class="ic" aria-hidden="true">${p.ic}</span><span class="tx"><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></span></button>`).join('');
}
function fillForm() {
  $('gbMos').value = F.mos; $('gbF').value = F.f; $('gbSig').value = F.sig; $('gbAgree').checked = !!F.agree; $('gbPat').value = F.pat;
  $('gbRs').value = F.rs; $('gbLiq').value = F.liq; $('gbPe').value = F.pe; $('gbRoe').value = F.roe; $('gbTrend').checked = !!F.trend;
  $('gbQ').value = F.q; $('gbFundOnly').checked = !!F.fundOnly;
}
function readForm() {
  F = { mos: $('gbMos').value, f: $('gbF').value, sig: $('gbSig').value, agree: $('gbAgree').checked, pat: $('gbPat').value, rs: $('gbRs').value,
    sector: $('gbSector').value, liq: $('gbLiq').value, pe: $('gbPe').value, roe: $('gbRoe').value, trend: $('gbTrend').checked, q: $('gbQ').value.trim(), fundOnly: $('gbFundOnly').checked };
  store.set('gbF', { ...F, q: '' });
  render();
}

/* ---------- event ---------- */
$('gbSig').innerHTML = SIG.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
$('gbPat').innerHTML = '<option value="">Semua</option><option value="any">Ada pola apa saja</option><option value="bull">Ada pola bullish</option><option value="bear">Ada pola bearish</option>' +
  Object.entries(PAT_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('gbForm').addEventListener('input', readForm);
$('gbForm').addEventListener('change', readForm);
$('gbReset').addEventListener('click', () => { F = { ...DEF }; fillForm(); readForm(); });
$('gbPresets').addEventListener('click', e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  const p = PRESETS.find(x => x.id === b.dataset.p);
  F = { ...DEF, ...p.f, sector: F.sector, liq: F.liq }; fillForm(); readForm();
  sort = p.f.rs ? ['rs', -1] : ['mos', +(p.f.mos || 0) < 0 ? 1 : -1]; render();
});
$('gbFill').addEventListener('click', () => { $('gbFill').hidden = true; fill(); });
$('gbTable').addEventListener('click', e => {
  const th = e.target.closest('th[data-k]');
  if (th) { const k = th.dataset.k; sort = [k, sort[0] === k ? -sort[1] : (['code', 'sector'].includes(k) ? 1 : -1)]; render(); return; }
  const tr = e.target.closest('tr[data-s]'); if (tr) G.open(tr.dataset.s);
});
$('gbTable').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s) G.open(e.target.dataset.s); });

G.loaders = G.loaders || {};
G.loaders.gabungan = () => load();
// ganti pasar Indonesia/Amerika (juga saat membuka saham pasar lain)
const prevMarket = G.onMarket;
G.onMarket = (m, x) => { prevMarket && prevMarket(m, x); if (G.view === 'gabungan') { F.sector = ''; load(true); } };
fillForm();
if (G.view === 'gabungan') load();
}
