/* GetStock – tampilan deteksi pola (penanda di grafik utama + daftar) dan tabel sinyal multi-timeframe.
   Mesin hitungnya di pola.js (window.Pola). Disambungkan ke app.js lewat GS.onChart dan GS.onStock (hook sebelumnya tetap dipanggil). */
{
const G = window.GS, P = window.Pola;
const { api, fmtNum, esc, store } = G;
const $ = id => document.getElementById(id);
const API = '/api/getstock';
const RECENT = 60;        // pola dalam 60 candle terakhir masuk daftar
const CANDLE_BARS = 150;  // penanda candlestick hanya untuk 150 candle terakhir supaya grafik tidak penuh

/* ---------- tombol "Pola" di toolbar grafik ---------- */
let on = store.get('ind_pola', true);
const seg = document.createElement('div');
seg.className = 'seg pola-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Penanda pola');
seg.innerHTML = '<button type="button" id="polaBtn" title="Tandai pola candlestick dan pola grafik secara otomatis"><span class="sw" style="background:#22c55e"></span>Pola</button>';
document.querySelector('#v-saham .chart-top').insertBefore(seg, $('maxBtn'));
const btn = $('polaBtn');
btn.setAttribute('aria-pressed', on);
btn.addEventListener('click', () => { on = !on; store.set('ind_pola', on); btn.setAttribute('aria-pressed', on); paint(); });

/* ---------- kartu: sinyal multi-timeframe + pola terdeteksi ---------- */
const box = document.createElement('section');
box.className = 'grid2 pola-grid';
box.innerHTML = `
  <div class="card" id="mtfCard">
    <h2>Sinyal multi-timeframe</h2>
    <div id="mtfAll" class="mtf-all"></div>
    <div class="scroll"><table class="tbl mtf" id="mtfTbl"></table></div>
    <details class="mtf-det"><summary>Rincian per indikator</summary><div class="scroll"><table class="tbl mtf" id="mtfDet"></table></div></details>
    <p class="muted small">Gabungan 8 rata-rata bergerak (harga di atas = beli) dan 6 osilator (RSI, Stochastic, MACD, CCI, Williams %R, Momentum) di tiap timeframe. Candle minggu/bulan berjalan ikut dihitung. Ini alat bantu analisis, <b>bukan rekomendasi</b> beli atau jual.</p>
  </div>
  <div class="card" id="polaCard">
    <h2>Pola terdeteksi <span class="muted small" id="polaTf"></span></h2>
    <ul id="polaList" class="pola-list"><li class="muted">Memuat…</li></ul>
    <p class="muted small">Ditandai otomatis dari candle di grafik (${RECENT} candle terakhir). Pola grafik baru terlihat beberapa candle setelah titik baliknya terbentuk. Pola bisa gagal; gunakan bersama analisis lain, <b>bukan rekomendasi</b>.</p>
  </div>`;
const anchor = $('verdict').closest('section');
anchor.parentNode.insertBefore(box, anchor.nextSibling);

/* ---------- penanda di grafik ---------- */
let found = [], csNow = [], neckLine = null;
const UP = '#22c55e', DN = '#ef4444', NEU = '#94a3b8';
function markerText(p) {
  if (p.kind === 'candle') return p.short;
  if (p.type === 'doubleBottom' || p.type === 'doubleTop') return p.name + (p.confirmed ? '' : '?');
  if (p.type === 'bullDiv' || p.type === 'bearDiv') return 'Div RSI';
  return p.name;
}
function paint() {
  if (neckLine) { try { G.candle.removePriceLine(neckLine); } catch {} neckLine = null; }
  if (!on || !csNow.length) { G.candle.setMarkers([]); return; }
  const n = csNow.length;
  const mk = found.filter(p => p.kind !== 'candle' || p.i >= n - CANDLE_BARS).map(p => ({
    time: p.time,
    position: p.dir > 0 ? 'belowBar' : 'aboveBar',
    shape: p.dir > 0 ? 'arrowUp' : p.dir < 0 ? 'arrowDown' : 'circle',
    color: p.dir > 0 ? UP : p.dir < 0 ? DN : NEU,
    text: markerText(p),
  }));
  G.candle.setMarkers(mk.sort((a, b) => a.time - b.time));
  // garis leher pola double terbaru yang masih relevan
  const dbl = [...found].reverse().find(p => p.neck != null && p.i >= n - RECENT);
  if (dbl) neckLine = G.candle.createPriceLine({ price: dbl.neck, color: dbl.dir > 0 ? UP : DN, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: 'Garis leher' });
}

const TF_NAME = { '1m': '1 menit', '2m': '2 menit', '5m': '5 menit', '15m': '15 menit', '30m': '30 menit', '60m': '1 jam', '90m': '90 menit', '1d': 'harian', '1wk': 'mingguan', '1mo': 'bulanan' };
function fmtTime(t, intra) {
  return new Date(t * 1000).toLocaleString('id-ID', intra ? { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}
function renderList(d) {
  const n = csNow.length, intra = !['1d', '1wk', '1mo'].includes(d.interval);
  const tf = G.TFS.find(t => t.k === G.state.tf);
  $('polaTf').textContent = '· ' + (d.interval === '60m' && tf && tf.agg ? '4 jam' : TF_NAME[d.interval] || d.interval);
  const cur = d.currency;
  const rec = found.filter(p => p.i >= n - RECENT).reverse().slice(0, 8);
  if (!rec.length) { $('polaList').innerHTML = `<li class="muted">Tidak ada pola yang jelas dalam ${RECENT} candle terakhir.</li>`; return; }
  $('polaList').innerHTML = rec.map(p => {
    const tone = p.dir > 0 ? ['pos', 'Bullish'] : p.dir < 0 ? ['neg', 'Bearish'] : ['neu', 'Netral'];
    let extra = '';
    if (p.neck != null) extra = p.confirmed
      ? `Terkonfirmasi. Garis leher ${fmtNum(p.neck, cur)}${p.target != null ? `, target teoretis ${fmtNum(p.target, cur)}` : ''}.`
      : `Menunggu konfirmasi: harga perlu menutup ${p.dir > 0 ? 'di atas' : 'di bawah'} ${fmtNum(p.neck, cur)}.`;
    else if (p.level != null) extra = `Level ${fmtNum(p.level, cur)}${p.volX ? `, volume ${fmtNum(p.volX, '', 1)}× rata-rata` : ''}.`;
    else if (p.rsi) extra = `RSI ${fmtNum(p.rsi[0], '', 0)} → ${fmtNum(p.rsi[1], '', 0)}.`;
    const ago = n - 1 - p.i;
    return `<li data-i="${p.i}" tabindex="0" title="Klik untuk melihat di grafik"><div class="pl-h"><b>${esc(p.name)}</b><span class="t ${tone[0]}">${tone[1]}</span></div>
      <div class="muted small">${esc(fmtTime(p.time, intra))} · ${ago === 0 ? 'candle terakhir' : ago + ' candle lalu'} · ${p.kind === 'candle' ? 'pola candlestick' : 'pola grafik'}</div>
      <div class="small">${esc(p.desc)}${extra ? ' ' + esc(extra) : ''}</div></li>`;
  }).join('');
}
function goTo(i) {
  const n = csNow.length; if (!n) return;
  G.chart.timeScale().setVisibleLogicalRange({ from: Math.max(-0.5, i - 60), to: Math.min(n + 3, i + 30) });
  document.querySelector('#v-saham .charts').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('polaList').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) goTo(+li.dataset.i); });
$('polaList').addEventListener('keydown', e => { const li = e.target.closest('li[data-i]'); if (li && e.key === 'Enter') goTo(+li.dataset.i); });

const prevChart = G.onChart;
G.onChart = (cs, d) => {
  const r = prevChart && prevChart(cs, d);
  try {
    csNow = cs; found = P.detect(cs);
    paint(); renderList(d);
  } catch (e) { console.warn('pola', e); }
  return r;
};

/* ---------- sinyal multi-timeframe ---------- */
const TFX = [
  { k: 'd', label: 'Harian' },
  { k: 'w', label: 'Mingguan', q: 'range=10y&interval=1wk' },
  { k: 'm', label: 'Bulanan', q: 'range=max&interval=1mo' },
];
const cache = {}; // simbol -> { w: {d, at}, m: {d, at} }
const TTL = 5 * 60 * 1000;
let mtfSym = null;
async function fetchTf(sym, tf) {
  const c = (cache[sym] = cache[sym] || {});
  const hit = c[tf.k];
  if (hit && (Date.now() - hit.at < TTL || hit.busy)) return hit.d;
  c[tf.k] = { d: hit ? hit.d : null, at: hit ? hit.at : 0, busy: true };
  try {
    const d = await api(`${API}/chart?symbol=${encodeURIComponent(sym)}&${tf.q}`);
    c[tf.k] = { d, at: Date.now() };
    return d;
  } catch { c[tf.k] = { d: hit ? hit.d : null, at: Date.now() - TTL + 30000 }; return hit ? hit.d : null; } // coba lagi 30 dtk kemudian
}
// sesuaikan candle terakhir minggu/bulan dengan harga terbaru supaya ketiga timeframe memakai harga yang sama
function withLive(cs, px) {
  if (!cs || !cs.length || px == null) return cs;
  const l = cs.at(-1);
  return [...cs.slice(0, -1), { ...l, close: px, high: Math.max(l.high, px), low: Math.min(l.low, px) }];
}
const pill = s => s.level == null ? '<span class="t neu">Data kurang</span>' : `<span class="t ${s.level > 0 ? 'pos' : s.level < 0 ? 'neg' : 'neu'}">${esc(s.label)}</span>`;
const cnt = s => `<span class="mtf-c"><b class="up">${s.buy}</b>/<b>${s.neu}</b>/<b class="dn">${s.sell}</b></span>`;
const sigTxt = v => v == null ? '<span class="muted">—</span>' : v > 0 ? '<span class="up">Beli</span>' : v < 0 ? '<span class="dn">Jual</span>' : '<span class="muted">Netral</span>';

function renderMtf(res, cur) {
  const all = P.combine(res.map(r => r && r.s));
  const gauge = s => `<div class="gauge" title="Skor ${s.score.toFixed(2)}"><b style="left:${(s.score + 1) * 50}%"></b></div>`;
  $('mtfAll').innerHTML = all
    ? `<div class="mtf-sum"><span>Gabungan ${all.n} timeframe</span>${pill(all)}</div>${gauge(all)}<p class="small muted">${all.agree ? 'Ketiga timeframe searah, sinyal lebih kuat.' : 'Timeframe belum searah: perhatikan timeframe yang sesuai rencana kamu (harian untuk jangka pendek, mingguan/bulanan untuk jangka panjang).'}</p>`
    : '<p class="muted">Data belum cukup untuk menghitung sinyal.</p>';
  $('mtfTbl').innerHTML = `<thead><tr><th>Timeframe</th><th>Ringkasan</th><th class="n" title="Beli / Netral / Jual">Rata-rata bergerak</th><th class="n" title="Beli / Netral / Jual">Osilator</th></tr></thead><tbody>` +
    TFX.map((t, i) => {
      const r = res[i];
      if (!r) return `<tr><td>${t.label}</td><td colspan="3" class="muted small">${r === null ? 'Data belum tersedia' : 'Memuat…'}</td></tr>`;
      return `<tr><td>${t.label}</td><td>${pill(r.s.summary)}</td><td class="n">${cnt(r.s.maSum)}</td><td class="n">${cnt(r.s.oscSum)}</td></tr>`;
    }).join('') + '</tbody>';
  const rows = res.find(r => r) ? [...res.find(r => r).s.ma, ...res.find(r => r).s.osc].map(x => x.k) : [];
  const fmtV = (k, v) => v == null ? '—' : Math.abs(v) < 0.005 ? '0' : /^(sma|ema)/.test(k) ? fmtNum(v, cur) : fmtNum(v, '', k === 'macd' || k === 'mom' ? 2 : 1);
  $('mtfDet').innerHTML = `<thead><tr><th>Indikator</th>${TFX.map(t => `<th class="n">${t.label}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(k => {
      let name = k;
      const cells = res.map(r => {
        if (!r) return '<td class="n muted">—</td>';
        const x = [...r.s.ma, ...r.s.osc].find(y => y.k === k); name = x.name;
        return `<td class="n"><span class="mtf-v">${esc(fmtV(k, x.value))}</span> ${sigTxt(x.sig)}</td>`;
      });
      return `<tr><td>${esc(name)}</td>${cells.join('')}</tr>`;
    }).join('') + '</tbody>';
}

let mtfSeq = 0;
async function updateMtf(daily) {
  const sym = daily.symbol, seq = ++mtfSeq, px = daily.price;
  if (sym !== mtfSym) { mtfSym = sym; renderMtf([undefined, undefined, undefined], daily.currency); }
  const dRes = daily.candles && daily.candles.length >= 30 ? { s: P.signals(daily.candles) } : null;
  const [w, m] = await Promise.all(TFX.slice(1).map(t => fetchTf(sym, t)));
  if (seq !== mtfSeq || sym !== mtfSym) return;
  const mk = d => d && d.candles && d.candles.length >= 15 ? { s: P.signals(withLive(d.candles, px)) } : null;
  renderMtf([dRes, mk(w), mk(m)], daily.currency);
}

const prevStock = G.onStock;
G.onStock = (daily, ...rest) => {
  const r = prevStock && prevStock(daily, ...rest);
  if (daily && daily.candles) updateMtf(daily).catch(e => console.warn('mtf', e));
  return r;
};
}
