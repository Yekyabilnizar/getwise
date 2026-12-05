/* GetStock – menu Kalender: aksi korporasi saham pilihan (dividen, stock split, jadwal laporan keuangan).
   Data dari Yahoo Finance lewat /api/getstock/events (di-cache 6 jam). */
{
const G = window.GS;
const { fmtNum, fmtPct, cls, esc, store, api } = G;
const $ = id => document.getElementById(id);
const TYPES = { ex: ['Ex-dividen', 'kd-ex'], pay: ['Pembayaran dividen', 'kd-pay'], div: ['Dividen', 'kd-ex'], earn: ['Laporan keuangan', 'kd-earn'], split: ['Stock split', 'kd-split'] };
let st = { mode: 'next', type: 'all', data: {}, loading: null };
const key = () => 'kal_' + G.state.market;
const day = t => new Date(t * 1000).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const now = () => Date.now() / 1000;

$('kdMode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; st.mode = b.dataset.m; $('kdMode').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); render(); });
$('kdType').addEventListener('change', () => { st.type = $('kdType').value; render(); });
$('kdQ').addEventListener('input', render);
$('kdList').addEventListener('click', e => { const a = e.target.closest('[data-s]'); if (a) G.open(a.dataset.s); });
$('kdTop').addEventListener('click', e => { const a = e.target.closest('tr[data-s]'); if (a) G.open(a.dataset.s); });

async function load(force) {
  const m = G.state.market, c = store.get(key(), null);
  if (!force && c && Date.now() - c.t < 6 * 3600e3) { st.data[m] = c.items; render(); return; }
  if (st.loading === m) return; st.loading = m;
  const uni = G.mk().uni, parts = [];
  for (let i = 0; i < uni.length; i += 5) parts.push(uni.slice(i, i + 5));
  let done = 0; $('kdInfo').textContent = `Mengambil data 0/${uni.length} saham…`;
  const res = await G.pool(parts.map(p => async () => {
    const r = await api(`/api/getstock/events?symbols=${encodeURIComponent(p.join(','))}`).catch(() => ({ items: [] }));
    done += p.length; if (G.state.market === m) $('kdInfo').textContent = `Mengambil data ${done}/${uni.length} saham…`;
    return r.items || [];
  }), 3);
  st.loading = null;
  const items = res.flat().filter(x => x && !x.error);
  if (items.length) store.set('kal_' + m, { t: Date.now(), items });
  st.data[m] = items; if (G.state.market === m) render();
}

function rows() {
  const items = st.data[G.state.market] || [], out = [], t0 = now(), yearAgo = t0 - 365 * 86400;
  items.forEach(x => {
    const last = x.dividends.at(-1), amt = last ? last.amount : null;
    const y = (a) => (a && x.price ? (a / x.price) * 100 : null);
    if (x.exDividendDate) out.push({ t: x.exDividendDate, type: 'ex', x, amt: x.exDividendDate > (last?.date || 0) + 86400 * 20 ? null : amt });
    if (x.dividendDate) out.push({ t: x.dividendDate, type: 'pay', x, amt: null });
    x.earningsDates.forEach(t => out.push({ t, type: 'earn', x }));
    x.dividends.forEach(d => { if (d.date >= yearAgo && Math.abs(d.date - (x.exDividendDate || 0)) > 3 * 86400) out.push({ t: d.date, type: 'div', x, amt: d.amount, yld: y(d.amount) }); });
    x.splits.forEach(s => out.push({ t: s.date, type: 'split', x, ratio: s.ratio, num: s.num, den: s.den }));
  });
  out.forEach(r => { if (r.amt != null && r.yld == null) r.yld = r.x.price ? (r.amt / r.x.price) * 100 : null; });
  return out;
}

function render() {
  const items = st.data[G.state.market];
  if (!items) { $('kdList').innerHTML = '<p class="muted">Memuat kalender…</p>'; return; }
  const t0 = now() - 86400, q = $('kdQ').value.trim().toUpperCase();
  let rs = rows().filter(r => (st.mode === 'next' ? r.t >= t0 : r.t < t0 + 86400 && r.t > now() - 5 * 365 * 86400));
  if (st.type !== 'all') rs = rs.filter(r => (st.type === 'div' ? ['ex', 'pay', 'div'].includes(r.type) : r.type === st.type));
  if (q) rs = rs.filter(r => r.x.symbol.includes(q) || (r.x.name || '').toUpperCase().includes(q));
  rs.sort((a, b) => (st.mode === 'next' ? a.t - b.t : b.t - a.t));
  if (st.mode === 'past') rs = rs.filter(r => r.type === 'split' || r.t > now() - 365 * 86400 || r.type === 'earn');
  $('kdInfo').textContent = `${items.length} saham ${G.mk().label} dipantau · data dari Yahoo Finance, diperbarui tiap 6 jam`;
  if (!rs.length) { $('kdList').innerHTML = `<p class="muted">${st.mode === 'next' ? 'Belum ada jadwal mendatang yang diumumkan untuk filter ini.' : 'Tidak ada aksi korporasi pada periode ini.'}</p>`; }
  else {
    const groups = new Map();
    rs.slice(0, 300).forEach(r => { const m = new Date(r.t * 1000).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }); if (!groups.has(m)) groups.set(m, []); groups.get(m).push(r); });
    $('kdList').innerHTML = [...groups].map(([m, list]) => `<h3 class="kd-month">${esc(m)}</h3><ul class="kd-ul">${list.map(r => {
      const [label, c] = TYPES[r.type], cur = r.x.currency;
      const det = r.type === 'split' ? `Rasio ${esc(r.ratio)} ${r.num > r.den ? '(pemecahan saham)' : '(penggabungan saham / reverse split)'}`
        : r.type === 'earn' ? 'Perkiraan tanggal rilis laporan keuangan'
        : r.amt != null ? `${fmtNum(r.amt, cur)} per saham${r.yld != null ? ` · yield ±${fmtNum(r.yld, '', 2)}%` : ''}` : (r.type === 'ex' ? (r.x.dividends.length ? `Nilai belum diumumkan · dividen terakhir ${fmtNum(r.x.dividends.at(-1).amount, cur)}` : 'Nilai dividen belum diumumkan') : '');
      return `<li><time class="kd-d"><b>${new Date(r.t * 1000).getDate()}</b><span>${new Date(r.t * 1000).toLocaleDateString('id-ID', { weekday: 'short' })}</span></time>
        <span class="kd-tag ${c}">${label}</span>
        <button type="button" class="kd-s" data-s="${esc(r.x.symbol)}"><b>${esc(G.short(r.x.symbol))}</b><span>${esc(G.INFO[r.x.symbol]?.name || r.x.name)}</span></button>
        <span class="kd-det">${det}</span></li>`;
    }).join('')}</ul>`).join('');
  }
  // peringkat dividen 12 bulan
  const yearAgo = now() - 365 * 86400;
  const top = items.map(x => { const a = x.dividends.filter(d => d.date >= yearAgo).reduce((s, d) => s + d.amount, 0); return { x, a, n: x.dividends.filter(d => d.date >= yearAgo).length, y: x.price && a ? (a / x.price) * 100 : 0 }; })
    .filter(r => r.a > 0).sort((a, b) => b.y - a.y).slice(0, 15);
  $('kdTop').innerHTML = top.length ? `<thead><tr><th>Kode</th><th class="n">Dividen 12 bln</th><th class="n">Yield</th></tr></thead><tbody>${top.map(r => `<tr data-s="${esc(r.x.symbol)}"><td><b>${esc(G.short(r.x.symbol))}</b><span class="nm">${esc(G.INFO[r.x.symbol]?.name || r.x.name)}</span></td><td class="n">${fmtNum(r.a, r.x.currency)}<span class="nm">${r.n}× dibagikan</span></td><td class="n up">${fmtNum(r.y, '', 2)}%</td></tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="muted">Belum ada data dividen.</td></tr></tbody>';
}

G.loaders = G.loaders || {};
G.loaders.kalender = () => load(false);
const prevMarket = G.onMarket;
G.onMarket = (m, x) => { prevMarket && prevMarket(m, x); if (G.view === 'kalender') load(false); };
if (G.view === 'kalender') load(false);
}
