/* GetStock – Screener: rekomendasi screener siap pakai + screener pribadi yang bisa dibuat, disimpan, diubah, dan dihapus.
   Data teknikal dihitung dari harga harian 1 tahun (/api/getstock/bulk). Data fundamental (PER, PBV, ROE, DER, dividen, dst.)
   diambil hanya bila screener memakainya (/api/getstock/fundamentals) dan disimpan di browser selama 6 jam.
   Screener pribadi disimpan di localStorage browser ini. */
{
const G = window.GS;
const { fmtNum, fmtPct, cls, esc, store, api } = G;
const { bulk, sectorsOf, short, pct, sum, API, INFO } = G;
const $ = id => document.getElementById(id);

/* ---------- daftar metrik ---------- */
// key, label, grup, tipe ('num' | 'bool'), satuan/skala per pasar, sumber ('t' teknikal | 'f' fundamental)
const GROUPS = ['Harga & kinerja', 'Teknikal', 'Kondisi teknikal', 'Fundamental'];
const MET = [
  ['price', 'Harga', 0, 'num', 'cur', 't'],
  ['d1', 'Perubahan 1 hari', 0, 'num', '%', 't'],
  ['w1', 'Perubahan 1 minggu', 0, 'num', '%', 't'],
  ['m1', 'Perubahan 1 bulan', 0, 'num', '%', 't'],
  ['m3', 'Perubahan 3 bulan', 0, 'num', '%', 't'],
  ['m6', 'Perubahan 6 bulan', 0, 'num', '%', 't'],
  ['ytd', 'Perubahan sejak awal tahun (YTD)', 0, 'num', '%', 't'],
  ['y1', 'Perubahan 1 tahun', 0, 'num', '%', 't'],
  ['dHigh', 'Jarak dari harga tertinggi 52 minggu', 0, 'num', '%', 't'],
  ['dLow', 'Jarak dari harga terendah 52 minggu', 0, 'num', '%', 't'],
  ['value', 'Nilai transaksi rata-rata 20 hari', 0, 'num', 'val', 't'],
  ['rsi', 'RSI 14', 1, 'num', '', 't'],
  ['pMa20', 'Harga vs MA20', 1, 'num', '%', 't'],
  ['pMa50', 'Harga vs MA50', 1, 'num', '%', 't'],
  ['pMa200', 'Harga vs MA200', 1, 'num', '%', 't'],
  ['volX', 'Volume hari ini vs rata-rata 20 hari', 1, 'num', 'x', 't'],
  ['vola', 'Volatilitas tahunan', 1, 'num', '%', 't'],
  ['uptrend', 'Uptrend (harga > MA50 > MA200)', 2, 'bool', '', 't'],
  ['downtrend', 'Downtrend (harga < MA50 < MA200)', 2, 'bool', '', 't'],
  ['aboveMa50', 'Harga di atas MA50', 2, 'bool', '', 't'],
  ['aboveMa200', 'Harga di atas MA200', 2, 'bool', '', 't'],
  ['golden', 'Golden cross MA50/MA200 (20 hari terakhir)', 2, 'bool', '', 't'],
  ['death', 'Death cross MA50/MA200 (20 hari terakhir)', 2, 'bool', '', 't'],
  ['macdUp', 'MACD memotong sinyal ke atas (5 hari terakhir)', 2, 'bool', '', 't'],
  ['macdDn', 'MACD memotong sinyal ke bawah (5 hari terakhir)', 2, 'bool', '', 't'],
  ['newHigh', 'Cetak harga tertinggi 52 minggu (5 hari terakhir)', 2, 'bool', '', 't'],
  ['mcap', 'Kapitalisasi pasar', 3, 'num', 'cap', 'f'],
  ['pe', 'PER (harga / laba)', 3, 'num', 'x', 'f'],
  ['pbv', 'PBV (harga / nilai buku)', 3, 'num', 'x', 'f'],
  ['roe', 'ROE', 3, 'num', '%', 'f'],
  ['roa', 'ROA', 3, 'num', '%', 'f'],
  ['npm', 'Margin laba bersih', 3, 'num', '%', 'f'],
  ['der', 'DER (utang / ekuitas)', 3, 'num', 'x', 'f'],
  ['dy', 'Dividend yield', 3, 'num', '%', 'f'],
  ['payout', 'Payout ratio dividen', 3, 'num', '%', 'f'],
  ['revG', 'Pertumbuhan pendapatan (tahunan)', 3, 'num', '%', 'f'],
  ['epsG', 'Pertumbuhan laba (tahunan)', 3, 'num', '%', 'f'],
  ['beta', 'Beta (sensitivitas thd pasar)', 3, 'num', '', 'f'],
].map(([k, label, g, type, unit, src]) => ({ k, label, g, type, unit, src }));
const M = Object.fromEntries(MET.map(m => [m.k, m]));
const SIGNED = /^(d1|w1|m1|m3|m6|ytd|y1|dHigh|dLow|pMa|revG|epsG)/;
const isUS = () => G.state.market === 'us';
// satuan input untuk metrik bernilai uang: nilai transaksi (miliar Rp / juta USD), kapitalisasi (triliun Rp / miliar USD)
const SCALE = { val: () => (isUS() ? 1e6 : 1e9), cap: () => (isUS() ? 1e9 : 1e12) };
function unitText(m) {
  if (m.unit === 'cur') return isUS() ? 'USD' : 'Rp';
  if (m.unit === 'val') return isUS() ? 'juta USD' : 'miliar Rp';
  if (m.unit === 'cap') return isUS() ? 'miliar USD' : 'triliun Rp';
  return m.unit;
}
const toInput = (m, v) => (v == null ? null : SCALE[m.unit] ? v / SCALE[m.unit]() : v);
function fmtMetric(m, v, cur) {
  if (v == null || (typeof v === 'number' && !isFinite(v))) return '—';
  if (m.type === 'bool') return v ? 'Ya' : 'Tidak';
  if (m.unit === '%') return SIGNED.test(m.k) ? fmtPct(v) : fmtNum(v, '', 1) + '%';
  if (m.unit === 'cur') return fmtNum(v, cur);
  if (m.unit === 'x') return fmtNum(v, '', 2) + 'x';
  if (SCALE[m.unit]) { const x = toInput(m, v), suf = { val: isUS() ? 'jt USD' : 'M', cap: isUS() ? 'M USD' : 'T' }[m.unit]; return fmtNum(x, '', x >= 100 ? 0 : 1) + ' ' + suf; }
  return fmtNum(v, '', m.k === 'rsi' ? 0 : 2);
}

/* ---------- aturan ---------- */
const OPS = { '>=': '≥', '<=': '≤', '>': '>', '<': '<', between: 'antara', yes: 'ya', no: 'tidak' };
function test(r, row) {
  const m = M[r.k]; if (!m) return true;
  const v = row[r.k];
  if (m.type === 'bool') return r.op === 'no' ? !v : !!v;
  if (v == null || !isFinite(v)) return false;
  const s = SCALE[m.unit] ? SCALE[m.unit]() : 1, a = +r.v * s, b = +r.v2 * s;
  switch (r.op) {
    case '>': return v > a; case '>=': return v >= a; case '<': return v < a; case '<=': return v <= a;
    case 'between': return v >= Math.min(a, b) && v <= Math.max(a, b);
  }
  return true;
}
function ruleText(r) {
  const m = M[r.k]; if (!m) return '';
  if (m.type === 'bool') return (r.op === 'no' ? 'Bukan: ' : '') + m.label;
  const u = unitText(m), sp = u && u !== '%' && u !== 'x' ? ' ' + u : u;
  return r.op === 'between' ? `${m.label} ${num(r.v)}–${num(r.v2)}${sp}` : `${m.label} ${OPS[r.op]} ${num(r.v)}${sp}`;
}
const R = (k, op, v, v2) => ({ k, op, v, v2 });
const num = v => (+v).toLocaleString('id-ID', { maximumFractionDigits: 2 });

/* ---------- rekomendasi ---------- */
function presets() {
  const us = isUS();
  return [
    { id: 'semua', ic: '📋', name: 'Semua saham', desc: 'Tanpa filter', rules: [] },
    { id: 'value', ic: '💎', name: 'Murah & berkualitas', desc: 'Valuasi rendah dengan ROE sehat',
      rules: us ? [R('pe', 'between', 0, 20), R('pbv', '<=', 3), R('roe', '>=', 15)] : [R('pe', 'between', 0, 15), R('pbv', '<=', 1.5), R('roe', '>=', 10)] },
    { id: 'dividen', ic: '💰', name: 'Dividen tinggi', desc: 'Dividend yield besar, laba positif',
      rules: us ? [R('dy', '>=', 3), R('pe', '>', 0), R('payout', '<=', 90)] : [R('dy', '>=', 4), R('pe', '>', 0)] },
    { id: 'growth', ic: '🚀', name: 'Pertumbuhan tinggi', desc: 'Pendapatan & laba tumbuh cepat',
      rules: [R('revG', '>=', 10), R('epsG', '>=', 15), R('roe', '>=', 12)] },
    { id: 'sehat', ic: '🛡️', name: 'Keuangan sehat', desc: 'Utang rendah, margin & ROE baik',
      rules: [R('der', '<=', 0.5), R('roe', '>=', 12), R('npm', '>=', 10)] },
    { id: 'bluechip-murah', ic: '🏦', name: 'Blue chip lagi diskon', desc: 'Saham besar yang sedang jenuh jual',
      rules: [R('mcap', '>=', us ? 200 : 100), R('rsi', '<=', 35)] },
    { id: 'momentum', ic: '⚡', name: 'Momentum kuat', desc: 'Uptrend, RSI sehat, naik 1 bulan terakhir',
      rules: [R('uptrend', 'yes'), R('rsi', 'between', 50, 70), R('m1', '>=', 5)] },
    { id: 'akumulasi', ic: '📈', name: 'Volume besar + harga naik', desc: 'Indikasi akumulasi hari ini',
      rules: [R('volX', '>=', 2), R('d1', '>', 0)] },
    { id: 'breakout', ic: '🎯', name: 'Siap breakout', desc: 'Dekat puncak 52 minggu dengan volume naik',
      rules: [R('dHigh', '>=', -3), R('volX', '>=', 1.3)] },
    { id: 'golden', ic: '✨', name: 'Golden cross baru', desc: 'MA50 baru memotong MA200 ke atas',
      rules: [R('golden', 'yes')] },
    { id: 'macd', ic: '🔀', name: 'MACD cross naik', desc: 'Sinyal awal pembalikan ke atas',
      rules: [R('macdUp', 'yes'), R('aboveMa200', 'yes')] },
    { id: 'rebound', ic: '🪃', name: 'Pantulan dari bawah', desc: 'Dekat titik terendah 52 minggu, mulai naik',
      rules: [R('dLow', '<=', 10), R('d1', '>', 0), R('rsi', '<=', 45)] },
    { id: 'oversold', ic: '🧊', name: 'Jenuh jual', desc: 'RSI di bawah 30', rules: [R('rsi', '<', 30)] },
    { id: 'overbought', ic: '🔥', name: 'Jenuh beli', desc: 'RSI di atas 70', rules: [R('rsi', '>', 70)] },
    { id: 'drop', ic: '📉', name: 'Turun dalam', desc: '≥ 30% di bawah puncak 52 minggu', rules: [R('dHigh', '<=', -30)] },
    { id: 'downtrend', ic: '🐻', name: 'Downtrend', desc: 'Harga < MA50 < MA200', rules: [R('downtrend', 'yes')] },
  ];
}

/* ---------- data ---------- */
let rows = null, rowsAt = 0, rowsMk = null, loading = false, sort = ['d1', -1];
let fund = store.get('scFund', {}); // { SYM: { t, ...data } }
let fundLoading = false;
function techMetrics(it) {
  const c = it.c, v = it.v, n = c.length, price = it.price ?? c[n - 1];
  const back = k => (n > k ? c[n - 1 - k] : null);
  const ma20a = Ind.sma(c, 20), ma50a = Ind.sma(c, 50), ma200a = Ind.sma(c, 200);
  const ma20 = ma20a[n - 1], ma50 = ma50a[n - 1], ma200 = ma200a[n - 1];
  const crossed = (a, b, days, up) => {
    for (let i = Math.max(1, n - days); i < n; i++) {
      if (a[i - 1] == null || b[i - 1] == null || a[i] == null || b[i] == null) continue;
      if (up ? a[i - 1] <= b[i - 1] && a[i] > b[i] : a[i - 1] >= b[i - 1] && a[i] < b[i]) return true;
    }
    return false;
  };
  const md = Ind.macd(c);
  const y = new Date().getFullYear(), yi = it.t.findIndex(t => new Date(t * 1000).getFullYear() === y);
  const ytdBase = yi > 0 ? c[yi - 1] : yi === 0 ? c[0] : null;
  const last = c.slice(-252), hi = Math.max(...last), lo = Math.min(...last);
  const hiPrev = Math.max(...c.slice(-252, -5));
  const v20 = v.slice(-21, -1), avgV = sum(v20) / Math.max(1, v20.length);
  const val20 = c.slice(-20).map((x, i) => x * (v.slice(-20)[i] || 0)), value = sum(val20) / Math.max(1, val20.length);
  const up = ma50 && ma200 && price > ma50 && ma50 > ma200, down = ma50 && ma200 && price < ma50 && ma50 < ma200;
  const rets = []; for (let i = Math.max(1, n - 252); i < n; i++) rets.push(c[i] / c[i - 1] - 1);
  const mean = sum(rets) / rets.length, vola = Math.sqrt(sum(rets.map(x => (x - mean) ** 2)) / Math.max(1, rets.length - 1)) * Math.sqrt(252) * 100;
  return {
    s: it.symbol, code: short(it.symbol), name: INFO[it.symbol]?.name || it.name, sector: INFO[it.symbol]?.sector || '', price, cur: it.currency,
    d1: pct(price, back(1)), w1: pct(price, back(5)), m1: pct(price, back(21)), m3: pct(price, back(63)), m6: pct(price, back(126)), ytd: pct(price, ytdBase), y1: pct(price, c[Math.max(0, n - 252)]),
    dHigh: pct(price, hi), dLow: pct(price, lo), value,
    rsi: Ind.rsi(c, 14)[n - 1], pMa20: pct(price, ma20), pMa50: pct(price, ma50), pMa200: pct(price, ma200), volX: avgV ? v[n - 1] / avgV : null, vola,
    uptrend: !!up, downtrend: !!down, aboveMa50: ma50 != null && price > ma50, aboveMa200: ma200 != null && price > ma200,
    golden: crossed(ma50a, ma200a, 20, true), death: crossed(ma50a, ma200a, 20, false),
    macdUp: crossed(md.line, md.signal, 5, true), macdDn: crossed(md.line, md.signal, 5, false),
    newHigh: price >= hiPrev && n > 60,
    trend: up ? 'Naik' : down ? 'Turun' : ma50 && ma200 ? 'Campuran' : '—',
  };
}
function applyFund(r) {
  const f = fund[r.s]; if (!f) return r;
  const p100 = v => (v == null ? null : v * 100);
  return Object.assign(r, {
    mcap: f.marketCap, pe: f.pe, pbv: f.pbv, roe: p100(f.roe), roa: p100(f.roa), npm: p100(f.npm), der: f.der == null ? null : f.der / 100,
    dy: p100(f.dividendYield), payout: p100(f.payoutRatio), revG: p100(f.revenueGrowth), epsG: p100(f.earningsGrowth), beta: f.beta, hasFund: true,
  });
}
async function loadFund(syms) {
  const now = Date.now(), need = syms.filter(s => !fund[s] || now - fund[s].t > 6 * 3600e3);
  if (!need.length) return;
  fundLoading = true;
  const parts = []; for (let i = 0; i < need.length; i += 10) parts.push(need.slice(i, i + 10));
  let done = 0;
  const run = async p => {
    const r = await api(`${API}/fundamentals?symbols=${encodeURIComponent(p.join(','))}`).catch(() => ({ items: [] }));
    (r.items || []).forEach(x => { if (!x.error) fund[x.symbol] = { ...x, t: Date.now() }; });
    done += p.length; info(`Memuat data fundamental… ${done}/${need.length} saham`);
  };
  for (let i = 0; i < parts.length; i += 3) await Promise.all(parts.slice(i, i + 3).map(run));
  // simpan hanya yang masih segar agar penyimpanan tetap kecil
  Object.keys(fund).forEach(k => { if (Date.now() - fund[k].t > 6 * 3600e3) delete fund[k]; });
  store.set('scFund', fund);
  fundLoading = false;
}
const info = t => { $('scInfo').textContent = t; };

/* ---------- state screener aktif ---------- */
let mine = store.get('screeners', []); // [{ id, name, rules }]
let active = store.get('scActive', { kind: 'preset', id: 'semua' });
function activeDef() {
  if (active.kind === 'mine') { const m = mine.find(x => x.id === active.id); if (m) return { ...m, kind: 'mine' }; }
  if (active.kind === 'draft' && active.rules) return { kind: 'draft', name: active.name || 'Screener baru (belum disimpan)', rules: active.rules };
  const p = presets().find(x => x.id === active.id) || presets()[0];
  return { ...p, kind: 'preset' };
}
// data dari tab lain atau sinkronisasi akun (akun.js)
window.addEventListener('storage', e => { if (e.key === 'screeners') { mine = store.get('screeners', []); renderLists(); } });
function setActive(a) { active = a; store.set('scActive', a.kind === 'draft' ? { kind: 'preset', id: 'semua' } : a); renderLists(); run(); }

/* ---------- tampilan: kartu rekomendasi & screener saya ---------- */
function renderLists() {
  const d = activeDef();
  const all = presets(), idx = all.findIndex(p => d.kind === 'preset' && d.id === p.id), show = moreOpen || idx >= 8 ? all : all.slice(0, 8);
  $('scMore').textContent = show.length < all.length ? `Tampilkan semua (${all.length})` : 'Tampilkan lebih sedikit';
  $('scMore').hidden = idx >= 8;
  $('scCards').innerHTML = show.map(p => `<button type="button" class="sc-card${d.kind === 'preset' && d.id === p.id ? ' on' : ''}" data-p="${p.id}">
    <span class="ic" aria-hidden="true">${p.ic}</span><span class="tx"><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></span></button>`).join('');
  $('scMine').innerHTML = mine.length
    ? mine.map(m => `<span class="chip sc-chip${d.kind === 'mine' && d.id === m.id ? ' on' : ''}"><button type="button" class="nm" data-m="${m.id}">${esc(m.name)}</button><button type="button" data-edit="${m.id}" title="Ubah ${esc(m.name)}" aria-label="Ubah ${esc(m.name)}">✎</button></span>`).join('')
    : '<span class="muted small">Belum ada. Buat screener sendiri, atau buka rekomendasi lalu klik "Salin &amp; ubah".</span>';
}
let moreOpen = false;
$('scMore').addEventListener('click', () => { moreOpen = !moreOpen; renderLists(); });
$('scCards').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) setActive({ kind: 'preset', id: b.dataset.p }); });
$('scMine').addEventListener('click', e => {
  const m = e.target.closest('[data-m]'), ed = e.target.closest('[data-edit]');
  if (m) setActive({ kind: 'mine', id: m.dataset.m });
  if (ed) openBuilder(mine.find(x => x.id === ed.dataset.edit));
});
$('scNew').addEventListener('click', () => openBuilder(null));

/* ---------- pembuat screener ---------- */
let editing = null; // id screener saya yang sedang diubah (null = baru)
const metricOptions = sel => GROUPS.map((g, gi) => `<optgroup label="${g}">${MET.filter(m => m.g === gi).map(m => `<option value="${m.k}"${m.k === sel ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</optgroup>`).join('');
function ruleRow(r) {
  const m = M[r.k] || MET[0];
  const ops = m.type === 'bool' ? ['yes', 'no'] : ['>=', '<=', '>', '<', 'between'];
  const op = ops.includes(r.op) ? r.op : ops[0];
  return `<div class="sc-rule">
    <select class="k" aria-label="Metrik">${metricOptions(m.k)}</select>
    <select class="op" aria-label="Pembanding">${ops.map(o => `<option value="${o}"${o === op ? ' selected' : ''}>${OPS[o]}</option>`).join('')}</select>
    ${m.type === 'bool' ? '<span class="sp"></span>' : `<input class="v" type="number" step="any" inputmode="decimal" aria-label="Nilai" value="${r.v ?? ''}" placeholder="nilai">
    <input class="v2" type="number" step="any" inputmode="decimal" aria-label="Nilai kedua" value="${r.v2 ?? ''}" placeholder="sampai"${op === 'between' ? '' : ' hidden'}>
    <span class="u">${esc(unitText(m))}</span>`}
    <button type="button" class="rm" aria-label="Hapus aturan" title="Hapus aturan">×</button>
  </div>`;
}
function readRules() {
  return [...$('scRules').querySelectorAll('.sc-rule')].map(el => {
    const k = el.querySelector('.k').value, op = el.querySelector('.op').value, m = M[k];
    if (m.type === 'bool') return { k, op };
    const v = el.querySelector('.v').value, v2 = el.querySelector('.v2').value;
    return { k, op, v: v === '' ? null : +v, v2: v2 === '' ? null : +v2 };
  });
}
function validRules(rs) { return rs.filter(r => M[r.k].type === 'bool' || (r.v != null && (r.op !== 'between' || r.v2 != null))); }
function openBuilder(def, name) {
  editing = def && mine.some(x => x.id === def.id) ? def.id : null;
  $('scName').value = name ?? (def ? def.name : '');
  $('scRules').innerHTML = (def && def.rules.length ? def.rules : [R('pe', '<=', 15)]).map(ruleRow).join('');
  $('scDel').hidden = !editing;
  $('scBuilderTitle').textContent = editing ? 'Ubah screener' : 'Buat screener';
  $('scBuilder').hidden = false;
  $('scBuilder').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  setTimeout(() => $('scName').focus(), 200);
}
$('scRules').addEventListener('change', e => {
  const el = e.target.closest('.sc-rule'); if (!el) return;
  if (e.target.classList.contains('k')) { const r = { k: e.target.value }; el.outerHTML = ruleRow(r); return; }
  if (e.target.classList.contains('op')) { const v2 = el.querySelector('.v2'); if (v2) v2.hidden = e.target.value !== 'between'; }
});
$('scRules').addEventListener('click', e => { if (e.target.closest('.rm')) e.target.closest('.sc-rule').remove(); });
$('scAddRule').addEventListener('click', () => {
  const used = new Set(readRules().map(r => r.k)), k = ['rsi', 'pe', 'roe', 'm1', 'dy', 'volX', 'pbv'].find(x => !used.has(x)) || 'price';
  $('scRules').insertAdjacentHTML('beforeend', ruleRow({ k }));
});
$('scRun').addEventListener('click', () => {
  const rs = validRules(readRules());
  setActive({ kind: 'draft', name: ($('scName').value.trim() || 'Screener baru') + ' (belum disimpan)', rules: rs });
});
$('scSave').addEventListener('click', () => {
  const name = $('scName').value.trim(), rs = validRules(readRules());
  if (!name) { $('scName').focus(); toastMsg('Beri nama screener dulu, misalnya "Bank murah dividen".'); return; }
  if (!rs.length) { toastMsg('Tambahkan minimal satu aturan yang nilainya terisi.'); return; }
  if (editing) { const m = mine.find(x => x.id === editing); m.name = name; m.rules = rs; }
  else { editing = 'u' + Date.now().toString(36); mine.push({ id: editing, name, rules: rs }); }
  store.set('screeners', mine);
  $('scBuilder').hidden = true;
  toastMsg(`Screener "${name}" tersimpan di browser ini.`);
  setActive({ kind: 'mine', id: editing });
});
$('scDel').addEventListener('click', () => {
  const m = mine.find(x => x.id === editing); if (!m) return;
  if ($('scDel').dataset.arm !== '1') { $('scDel').dataset.arm = '1'; $('scDel').textContent = 'Klik lagi untuk menghapus'; setTimeout(() => { $('scDel').dataset.arm = ''; $('scDel').textContent = 'Hapus'; }, 3000); return; }
  mine = mine.filter(x => x.id !== editing); store.set('screeners', mine);
  $('scDel').dataset.arm = ''; $('scDel').textContent = 'Hapus';
  $('scBuilder').hidden = true; toastMsg(`Screener "${m.name}" dihapus.`);
  setActive({ kind: 'preset', id: 'semua' });
});
$('scClose').addEventListener('click', () => { $('scBuilder').hidden = true; });
function toastMsg(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastMsg.t); toastMsg.t = setTimeout(() => { t.hidden = true; }, 5000); }

/* ---------- hasil ---------- */
const fillSectors = () => { const cur = $('scSector').value; $('scSector').innerHTML = '<option value="">Semua sektor</option>' + sectorsOf(G.mk().uni).map(s => `<option${s === cur ? ' selected' : ''}>${esc(s)}</option>`).join(''); };
['scSector', 'scText'].forEach(id => $(id).addEventListener('input', render));
$('scHead').addEventListener('click', e => {
  const d = activeDef();
  if (e.target.closest('#scCopy')) openBuilder({ ...d, id: null }, d.kind === 'preset' ? `${d.name} (versi saya)` : d.name.replace(/ \(belum disimpan\)$/, ''));
  if (e.target.closest('#scEdit')) openBuilder(mine.find(x => x.id === d.id));
});
$('scTable').addEventListener('click', e => {
  const th = e.target.closest('th[data-k]');
  if (th) { const k = th.dataset.k; sort = [k, sort[0] === k ? -sort[1] : (['code', 'sector', 'trend'].includes(k) ? 1 : -1)]; render(); return; }
  const tr = e.target.closest('tr[data-s]'); if (tr) G.open(tr.dataset.s);
});
$('scTable').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s) G.open(e.target.dataset.s); });

async function load() {
  if (loading) return;
  const m = G.state.market;
  if (rows && rowsMk === m && Date.now() - rowsAt < 300000) return run();
  loading = true; rows = null; $('scTable').innerHTML = '';
  const uni = G.mk().uni;
  info('Memuat data 1 tahun untuk ' + uni.length + ' saham…');
  const items = await bulk(uni, '1y', (d, t) => info(`Memuat data harga… ${d}/${t} saham`));
  rows = items.map(techMetrics); rowsAt = Date.now(); rowsMk = m; loading = false;
  if (m !== G.state.market) return load();
  run();
}
async function run() {
  if (!rows) return;
  const d = activeDef(), needF = d.rules.some(r => M[r.k]?.src === 'f');
  if (needF && !fundLoading) { await loadFund(rows.map(r => r.s)); }
  rows.forEach(applyFund);
  render();
}
function render() {
  if (!rows) return;
  const d = activeDef(), sec = $('scSector').value, q = $('scText').value.trim().toLowerCase();
  const usesF = d.rules.some(r => M[r.k]?.src === 'f');
  // kolom: dasar + metrik yang dipakai aturan
  const base = ['price', 'd1', 'm1', 'ytd', 'rsi'];
  const extra = [...new Set(d.rules.map(r => r.k).filter(k => M[k].type === 'num' && !base.includes(k)))];
  if (usesF) ['pe', 'pbv', 'roe', 'dy'].forEach(k => { if (!extra.includes(k)) extra.push(k); });
  const cols = [...base, ...extra, 'trend', 'volX'].filter((k, i, a) => a.indexOf(k) === i);
  const [sk, sd] = sort;
  const list = rows.filter(r => d.rules.every(rl => test(rl, r)) && (!sec || r.sector === sec) && (!q || r.code.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q)))
    .sort((a, b) => { const x = a[sk], y = b[sk]; if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? sd * x.localeCompare(y) : sd * (x - y); });
  const label = k => k === 'trend' ? 'Tren' : k === 'volX' ? 'Vol/rata²' : k === 'd1' ? '1H' : k === 'm1' ? '1B' : k === 'ytd' ? 'YTD' : k === 'price' ? 'Harga' : k === 'rsi' ? 'RSI' : M[k].label.replace(/ \(.*\)$/, '').replace('Perubahan ', '');
  const head = [['code', 'Kode'], ['sector', 'Sektor'], ...cols.map(k => [k, label(k)])];
  const missF = usesF ? rows.filter(r => !r.hasFund).length : 0;
  info(`${list.length} dari ${rows.length} saham cocok · harga harian diperbarui tiap 5 menit${usesF ? ' · data fundamental dari laporan terakhir (Yahoo Finance)' + (missF ? `, ${missF} saham tanpa data fundamental` : '') : ''}`);
  $('scHead').innerHTML = `<div class="sc-title"><b>${esc(d.ic ? d.ic + ' ' : '')}${esc(d.name)}</b>
    ${d.kind === 'mine' ? '<button type="button" class="btn-s ghost2" id="scEdit">✎ Ubah</button>' : ''}
    ${d.rules.length ? `<button type="button" class="btn-s ghost2" id="scCopy">${d.kind === 'mine' ? 'Gandakan' : 'Salin &amp; ubah'}</button>` : ''}</div>
    <div class="sc-rules-view">${d.rules.length ? d.rules.map(r => `<span class="rchip">${esc(ruleText(r))}</span>`).join('') : '<span class="muted small">Tanpa aturan: semua saham ditampilkan.</span>'}</div>`;
  const cell = (k, r) => {
    if (k === 'trend') return `<td><span class="t ${r.trend === 'Naik' ? 'pos' : r.trend === 'Turun' ? 'neg' : 'neu'}">${r.trend}${r.golden ? ' ✦' : ''}</span></td>`;
    if (k === 'volX') return `<td class="n ${r.volX >= 2 ? 'up' : ''}">${r.volX == null ? '—' : fmtNum(r.volX, '', 1) + 'x'}</td>`;
    if (k === 'rsi') return `<td class="n ${r.rsi > 70 ? 'dn' : r.rsi < 30 ? 'up' : ''}">${fmtNum(r.rsi, '', 0)}</td>`;
    const m = M[k], v = r[k];
    const c = m.unit === '%' && SIGNED.test(k) && k !== 'dHigh' && k !== 'dLow' ? cls(v) : '';
    return `<td class="n ${c}">${fmtMetric(m, v, r.cur)}</td>`;
  };
  $('scTable').innerHTML = `<thead><tr>${head.map(([k, t]) => `<th data-k="${k}" class="${k === 'code' || k === 'sector' || k === 'trend' ? '' : 'n'}" aria-sort="${sk === k ? (sd > 0 ? 'ascending' : 'descending') : 'none'}">${esc(t)}${sk === k ? (sd > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${
    list.map(r => `<tr data-s="${esc(r.s)}" tabindex="0"><td><b>${esc(r.code)}</b><span class="nm">${esc(r.name)}</span></td><td class="sec">${esc(r.sector)}</td>${cols.map(k => cell(k, r)).join('')}</tr>`).join('')
    || `<tr><td colspan="${head.length}" class="muted">Tidak ada saham yang cocok. Coba longgarkan aturannya.</td></tr>`}</tbody>`;
}

/* ---------- hubungan dengan halaman ---------- */
G.loadScreener = () => { fillSectors(); renderLists(); load(); };
G.scMarket = () => { fillSectors(); renderLists(); if (G.view === 'screener') load(); };
fillSectors(); renderLists();
if (G.view === 'screener') load();
}
