/* GetStock – Beranda: ringkasan pasar hari ini dalam satu layar.
   - Indeks (IHSG / S&P 500), top naik/turun, paling aktif: dari /quote (sama seperti menu Pasar), diperbarui tiap 60 detik.
   - Sinyal baru, pola baru, sinyal terkuat, suasana teknikal, hasil screener gabungan teratas: dari /api/getstock/beranda
     (dihitung server dari data Screener gabungan, di-cache 5 menit), diperbarui tiap 5 menit.
   Pembaruan sengaja lebih jarang daripada menu Pasar (15 detik) supaya Beranda, halaman yang paling sering dibuka, tetap hemat kuota. */
{
const G = window.GS;
const { api, fmtNum, fmtPct, cls, esc } = G;
const $ = id => document.getElementById(id);
const QUOTE_MS = 60e3, SUM_MS = 5 * 60e3;
let qAt = 0, sAt = 0, sMk = null, qBusy = false, sBusy = false;

const short = s => s.replace(/\.JK$/, '');
const nameOf = (s, fb) => (G.INFO && G.INFO[s] && G.INFO[s].name) || fb || '';
const ago = ms => {
  const m = Math.round((Date.now() - ms) / 60e3);
  return m < 1 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 48 * 60 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`;
};
const pctF = (v, d = 0) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + (v * 100).toLocaleString('id-ID', { maximumFractionDigits: d }) + '%');
const lvlCls = l => (l == null ? 'neu' : l > 0 ? 'pos' : l < 0 ? 'neg' : 'neu');
const empty = t => `<li class="muted br-empty">${esc(t)}</li>`;
const link = (s, inner) => `<a href="#${esc(s)}" data-open="${esc(s)}">${inner}</a>`;

/* ---------- harga: indeks, naik/turun, paling aktif ---------- */
async function loadQuotes(force) {
  if (qBusy || (!force && Date.now() - qAt < QUOTE_MS)) return;
  qBusy = true; qAt = Date.now();
  const M = G.mk(), glob = M.global.slice(0, 4);
  try {
    const [qs, gq, ih] = await Promise.all([
      G.quotesFor(M.uni), G.quotesFor([M.idx, ...glob.map(g => g[0])]),
      api(`${G.API}/chart?symbol=${encodeURIComponent(M.idx)}&range=1d&interval=5m`).catch(() => null),
    ]);
    if (M !== G.mk()) return; // pasar diganti saat memuat
    renderQuotes(M, glob, qs.filter(q => !q.error && q.changePct != null), Object.fromEntries(gq.map(q => [q.symbol, q])), ih);
  } finally { qBusy = false; }
}
function spark(d, prev) {
  const cs = (d && d.candles) || [];
  if (cs.length < 2) return '';
  const v = cs.map(c => c.close), lo = Math.min(...v, prev ?? Infinity), hi = Math.max(...v, prev ?? -Infinity), w = 320, h = 70;
  const y = x => (hi === lo ? h / 2 : h - 4 - ((x - lo) / (hi - lo)) * (h - 8));
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${y(x).toFixed(1)}`).join(' ');
  const up = v.at(-1) >= (prev ?? v[0]), col = up ? 'var(--upT)' : 'var(--dnT)';
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${prev != null ? `<line x1="0" x2="${w}" y1="${y(prev)}" y2="${y(prev)}" class="br-prev"/>` : ''}<polygon points="0,${h} ${pts} ${w},${h}" fill="${col}" opacity=".12"/><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function renderQuotes(M, glob, ok, gmap, ih) {
  const j = gmap[M.idx];
  $('brIdxLab').textContent = M.idxName;
  if (j && !j.error) {
    $('brIdxPx').textContent = fmtNum(j.price, '', 2);
    $('brIdxChg').className = 'chg ' + cls(j.change);
    $('brIdxChg').textContent = `${j.change > 0 ? '+' : ''}${fmtNum(j.change, '', 2)} (${fmtPct(j.changePct)})`;
  }
  $('brIdxSpark').innerHTML = spark(ih, j && j.prevClose);
  const up = ok.filter(q => q.changePct > 0).length, dn = ok.filter(q => q.changePct < 0).length, flat = ok.length - up - dn;
  $('brBreadth').innerHTML = ok.length ? `<div class="bbar"><i class="u" style="flex:${up}"></i><i class="f" style="flex:${flat}"></i><i class="d" style="flex:${dn}"></i></div>
    <div class="blab"><span class="up">${up} naik</span><span class="muted">${flat} tetap</span><span class="dn">${dn} turun</span></div>
    <p class="muted small">Dari ${ok.length} saham ${M === G.MK.us ? 'AS berkapitalisasi besar' : 'IDX paling likuid'}</p>` : '';
  const t = ok.reduce((m, q) => Math.max(m, q.marketTime || 0), 0);
  $('brSub').textContent = t ? `Harga per ${new Date(t * 1000).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} · diperbarui tiap menit` : 'Data pasar belum bisa dimuat. Coba lagi sebentar.';
  $('brGlob').innerHTML = glob.map(([s, n]) => {
    const q = gmap[s]; if (!q || q.error) return '';
    return `<a class="gcard" href="#${esc(s)}" data-open="${esc(s)}"><span class="muted small">${esc(n)}</span><b>${fmtNum(q.price, q.currency, q.price > 1000 ? 0 : 2)}</b><span class="${cls(q.change)}">${fmtPct(q.changePct)}</span></a>`;
  }).join('');
  const row = (q, val, c) => `<li>${link(q.symbol, `<b>${esc(short(q.symbol))}</b><span class="nm">${esc(nameOf(q.symbol, q.name))}</span><span class="v">${fmtNum(q.price, q.currency)}</span><span class="c ${c}">${val}</span>`)}</li>`;
  const by = (f, d) => ok.slice().sort((a, b) => d * (f(a) - f(b)));
  $('brGain').innerHTML = by(q => q.changePct, -1).filter(q => q.changePct > 0).slice(0, 5).map(q => row(q, fmtPct(q.changePct), 'up')).join('') || empty('Belum ada saham yang naik.');
  $('brLose').innerHTML = by(q => q.changePct, 1).filter(q => q.changePct < 0).slice(0, 5).map(q => row(q, fmtPct(q.changePct), 'dn')).join('') || empty('Belum ada saham yang turun.');
  const big = v => (M.cur === 'USD' ? 'US$' : 'Rp') + (v >= 1e12 ? (v / 1e12).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' T' : v >= 1e9 ? (v / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M' : (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt');
  $('brAct').innerHTML = by(q => (q.price || 0) * (q.volume || 0), -1).slice(0, 5).map(q => row(q, big(q.price * q.volume), cls(q.change))).join('') || empty('Data belum tersedia.');
}

/* ---------- ringkasan teknikal & screener (dari server) ---------- */
async function loadSummary(force) {
  const m = G.state.market;
  if (sBusy || (!force && sMk === m && Date.now() - sAt < SUM_MS)) return;
  sBusy = true;
  try {
    const d = await api(`${G.API}/beranda?market=${m}`);
    if (m !== G.state.market) return;
    sAt = Date.now(); sMk = m; renderSummary(d);
  } catch (e) {
    $('brTechInfo').textContent = 'Ringkasan sinyal belum bisa dimuat: ' + e.message;
  } finally { sBusy = false; }
}
function renderSummary(d) {
  $('brTechInfo').textContent = d.withTech
    ? `Dihitung dari ${d.withTech} saham di Screener gabungan${d.techAt ? ` · pembaruan terakhir ${ago(d.techAt)}` : ''}. Sinyal & pola memakai candle harian.`
    : 'Data sinyal sedang disiapkan server. Coba lagi beberapa menit lagi.';
  // suasana teknikal
  const md = d.mood || {};
  $('brMood').innerHTML = md.n ? `<div class="bbar"><i class="u" style="flex:${md.buy}"></i><i class="f" style="flex:${md.neutral}"></i><i class="d" style="flex:${md.sell}"></i></div>
    <div class="blab"><span class="up">${md.buy} beli</span><span class="muted">${md.neutral} netral</span><span class="dn">${md.sell} jual</span></div>
    <p class="br-mood-txt">${moodText(md)}</p>
    <p class="muted small">${md.uptrend} saham dalam uptrend (harga &gt; MA50 &gt; MA200), ${md.downtrend} dalam downtrend.</p>` : '<p class="muted small">Belum ada data.</p>';
  // sinyal berubah
  const ch = d.changed || { up: [], down: [] };
  const chRow = c => `<li>${link(c.s, `<b>${esc(c.code)}</b><span class="nm">${esc(c.name)}</span><span class="br-sig"><span class="t ${lvlCls(c.fromL)}">${esc(c.from)}</span><i aria-label="menjadi">→</i><span class="t ${lvlCls(c.toL)}">${esc(c.to)}</span></span>`)}</li>`;
  $('brChUp').innerHTML = ch.up.map(chRow).join('') || empty('Belum ada sinyal yang membaik.');
  $('brChDn').innerHTML = ch.down.map(chRow).join('') || empty('Belum ada sinyal yang melemah.');
  $('brChN').textContent = ch.nUp || ch.nDown ? `${ch.nUp} membaik, ${ch.nDown} melemah` : '';
  // pola baru
  const pt = d.patterns || { list: [] };
  $('brPat').innerHTML = pt.list.map(p => `<li>${link(p.s, `<b>${esc(p.code)}</b><span class="nm">${esc(p.name)}</span><span class="br-pn ${p.dir > 0 ? 'up' : p.dir < 0 ? 'dn' : 'muted'}">${p.dir > 0 ? '▲' : p.dir < 0 ? '▼' : '•'} ${esc(p.pattern)}</span><span class="c muted">${p.age ? 'kemarin' : 'terbaru'}</span>`)}</li>`).join('') || empty('Belum ada pola baru di 2 candle terakhir.');
  $('brPatN').textContent = pt.n ? `${pt.bull} bullish, ${pt.bear} bearish` : '';
  // sinyal terkuat
  const st = d.strong || { buy: [], sell: [] };
  const stRow = r => `<li>${link(r.s, `<b>${esc(r.code)}</b><span class="nm">${esc(r.name)}</span><span class="v">${fmtNum(r.price, r.cur)}</span><span class="c muted">${r.rs ? 'RS ' + r.rs : ''}</span>`)}</li>`;
  $('brBuy').innerHTML = st.buy.map(stRow).join('') || empty('Tidak ada saham dengan sinyal beli kuat searah 3 timeframe.');
  $('brSell').innerHTML = st.sell.map(stRow).join('') || empty('Tidak ada saham dengan sinyal jual kuat searah 3 timeframe.');
  // screener gabungan teratas
  $('brPresets').innerHTML = (d.presets || []).map(p => `<div class="card br-pre">
    <div class="br-pre-h"><span class="ic" aria-hidden="true">${p.ic}</span><div><h3>${esc(p.name)}</h3><p class="muted small">${esc(p.desc)}</p></div></div>
    <ol class="rank">${p.rows.map(r => `<li>${link(r.s, `<b>${esc(r.code)}</b><span class="nm">${esc(r.name)}</span><span class="v">${fmtNum(r.price, r.cur)}</span><span class="c">${p.id === 'kualitas-momentum' || p.id === 'pemimpin' ? (r.rs ? 'RS ' + r.rs : '—') : `<span class="${r.mos > 0 ? 'up' : 'dn'}">MoS ${pctF(r.mos)}</span>`}</span>`)}</li>`).join('') || empty('Belum ada saham yang cocok hari ini.')}</ol>
    <button type="button" class="link-btn" data-preset="${esc(p.id)}">${p.count > 5 ? `Lihat semua ${p.count} saham` : 'Buka di Screener gabungan'} →</button>
  </div>`).join('');
}
function moodText(m) {
  const b = m.buy / m.n, s = m.sell / m.n;
  if (b >= 0.6) return 'Mayoritas saham bersinyal beli: suasana teknikal sedang kuat.';
  if (s >= 0.6) return 'Mayoritas saham bersinyal jual: suasana teknikal sedang lemah.';
  if (b > s + 0.15) return 'Lebih banyak saham bersinyal beli daripada jual.';
  if (s > b + 0.15) return 'Lebih banyak saham bersinyal jual daripada beli.';
  return 'Sinyal beli dan jual berimbang: pasar belum punya arah yang jelas.';
}

/* ---------- event ---------- */
$('brPresets').addEventListener('click', e => {
  const b = e.target.closest('[data-preset]'); if (b && G.gbPreset) G.gbPreset(b.dataset.preset);
});
function load(force) { loadQuotes(force); loadSummary(force); }
G.loaders = G.loaders || {};
G.loaders.beranda = () => load(false);
const prevMarket = G.onMarket;
G.onMarket = (m, x) => { prevMarket && prevMarket(m, x); qAt = 0; if (G.view === 'beranda') load(true); };
const prevTick = G.tick;
G.tick = () => { prevTick && prevTick(); if (G.view === 'beranda') load(false); };
if (G.view === 'beranda') load(false);
}
