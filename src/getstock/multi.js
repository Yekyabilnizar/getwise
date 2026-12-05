/* GetStock – Multi grafik: pantau sampai 4 saham sekaligus (kiri atas, kanan atas, kiri bawah, kanan bawah).
   Tiap panel punya kode saham & time frame sendiri; pilihan disimpan per pasar di browser. */
{
const G = window.GS, LW = window.LightweightCharts;
const { fmtNum, fmtPct, cls, esc, store, api } = G;
const $ = id => document.getElementById(id);
const POS = ['Kiri atas', 'Kanan atas', 'Kiri bawah', 'Kanan bawah'];
const TF = [['5m', '5 menit', '5d', '5m'], ['15m', '15 menit', '1mo', '15m'], ['1j', '1 jam', '3mo', '60m'], ['H', 'Harian', '1y', '1d'], ['M', 'Mingguan', '5y', '1wk']];
const DEF = { id: ['BBCA.JK', 'BBRI.JK', 'TLKM.JK', '^JKSE'], us: ['AAPL', 'MSFT', 'NVDA', '^GSPC'] };
const key = () => 'multi_' + G.state.market;
let cfg = null, panels = [], tickN = 0;

function loadCfg() {
  cfg = store.get(key(), null) || { layout: 4, panels: DEF[G.state.market].map(sym => ({ sym, tf: 'H' })) };
}
const save = () => store.set(key(), cfg);
function toSym(v) {
  let s = String(v || '').trim().toUpperCase(); if (!s) return null;
  s = G.normSym(s);
  if (G.state.market === 'id' && /^[A-Z]{4}$/.test(s)) s += '.JK';
  return s;
}

/* ---------- tata letak ---------- */
$('mLayout').innerHTML = [[1, 'Satu grafik', '<rect x="3" y="4" width="18" height="16" rx="2"/>'], [2, 'Dua grafik', '<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="16" rx="2"/>'], [4, 'Empat grafik (2×2)', '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>']]
  .map(([n, t, svg]) => `<button type="button" data-l="${n}" title="${t}" aria-label="${t}"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg><span>${n}</span></button>`).join('');
$('mLayout').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return; cfg.layout = +b.dataset.l; save(); build(); });

function build() {
  panels.forEach(p => G.dropChart(p.chart)); panels = [];
  $('mLayout').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.l === cfg.layout));
  const grid = $('mGrid'); grid.className = 'mgrid l' + cfg.layout;
  grid.innerHTML = cfg.panels.slice(0, cfg.layout).map((p, i) => `<section class="mp" data-i="${i}" aria-label="Grafik ${POS[i]}">
    <div class="mp-h">
      <span class="mp-pos" title="${POS[i]}">${i + 1}</span>
      <form class="mp-f"><input class="mp-sym" list="uniList" value="${esc(p.sym.replace(/\.JK$/, ''))}" aria-label="Kode saham panel ${i + 1}" spellcheck="false"></form>
      <select class="mp-tf" aria-label="Time frame panel ${i + 1}">${TF.map(t => `<option value="${t[0]}"${t[0] === p.tf ? ' selected' : ''}>${t[1]}</option>`).join('')}</select>
      <span class="mp-q"><b class="mp-px">…</b><span class="mp-ch"></span></span>
      <button type="button" class="mp-open" title="Buka analisis lengkap" aria-label="Buka analisis lengkap"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1h5"/></svg></button>
    </div>
    <div class="mp-name muted small"></div>
    <div class="mp-c"></div>
    <div class="mp-leg small"><span><i style="background:#E8A90C"></i>MA20</span><span><i style="background:#3b82f6"></i>MA50</span></div>
  </section>`).join('');
  grid.querySelectorAll('.mp').forEach((el, i) => {
    const chart = G.regChart(LW.createChart(el.querySelector('.mp-c'), {
      layout: { background: { color: 'transparent' }, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', fontSize: 11, attributionLogo: false },
      rightPriceScale: { minimumWidth: 60 }, timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 3 },
      crosshair: { mode: 0 }, autoSize: true, localization: { locale: 'id-ID' },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
    }));
    const candle = chart.addCandlestickSeries({ upColor: '#22c55e', downColor: '#ef4444', borderVisible: false, wickUpColor: '#22c55e', wickDownColor: '#ef4444' });
    const vol = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'v', lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('v').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    candle.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.2 } });
    const ln = c => chart.addLineSeries({ color: c, lineWidth: 1.5, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
    const p = { el, i, chart, candle, vol, ma20: ln('#E8A90C'), ma50: ln('#3b82f6'), req: 0 };
    panels.push(p);
    el.querySelector('.mp-f').addEventListener('submit', e => { e.preventDefault(); const s = toSym(el.querySelector('.mp-sym').value); if (s) { cfg.panels[i].sym = s; save(); loadPanel(p, true); } });
    el.querySelector('.mp-sym').addEventListener('change', () => el.querySelector('.mp-f').requestSubmit());
    el.querySelector('.mp-tf').addEventListener('change', e => { cfg.panels[i].tf = e.target.value; save(); loadPanel(p, true); });
    el.querySelector('.mp-open').addEventListener('click', () => G.open(cfg.panels[i].sym));
    loadPanel(p, true);
  });
}

/* ---------- data ---------- */
async function loadPanel(p, fit) {
  const c = cfg.panels[p.i], tf = TF.find(t => t[0] === c.tf) || TF[3], id = ++p.req;
  const el = p.el;
  if (fit) { el.classList.add('loading'); el.querySelector('.mp-sym').value = c.sym.replace(/\.JK$/, ''); }
  try {
    const d = await api(`/api/getstock/chart?symbol=${encodeURIComponent(c.sym)}&range=${tf[2]}&interval=${tf[3]}`);
    if (id !== p.req) return;
    const off = d.gmtoffset || 0, seen = new Map();
    d.candles.forEach(k => { if (k.close != null) seen.set(k.time + off, { ...k, time: k.time + off }); });
    const cs = [...seen.values()].sort((a, b) => a.time - b.time);
    const prec = d.currency === 'IDR' ? 0 : 2, pf = { type: 'price', precision: prec, minMove: prec ? 0.01 : 1 };
    p.candle.applyOptions({ priceFormat: pf }); p.ma20.applyOptions({ priceFormat: pf }); p.ma50.applyOptions({ priceFormat: pf });
    p.candle.setData(cs.map(k => ({ time: k.time, open: k.open, high: k.high, low: k.low, close: k.close })));
    p.vol.setData(cs.map(k => ({ time: k.time, value: k.volume || 0, color: k.close >= k.open ? 'rgba(34,197,94,.35)' : 'rgba(239,68,68,.35)' })));
    const closes = cs.map(k => k.close), m20 = Ind.sma(closes, 20), m50 = Ind.sma(closes, 50);
    p.ma20.setData(cs.map((k, j) => (m20[j] == null ? { time: k.time } : { time: k.time, value: m20[j] })));
    p.ma50.setData(cs.map((k, j) => (m50[j] == null ? { time: k.time } : { time: k.time, value: m50[j] })));
    p.chart.applyOptions({ timeScale: { timeVisible: tf[3] !== '1d' && tf[3] !== '1wk' } });
    if (fit) { const n = cs.length; p.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - (tf[3] === '1d' ? 130 : 120)), to: n + 2 }); }
    // ringkasan harga: perubahan dibanding penutupan sebelumnya
    const price = d.price ?? closes.at(-1), prev = d.regularPrevClose ?? d.prevClose ?? (closes.length > 1 ? closes.at(-2) : null);
    const ch = price != null && prev ? (price / prev - 1) * 100 : null;
    el.querySelector('.mp-px').textContent = fmtNum(price, d.currency);
    const chEl = el.querySelector('.mp-ch'); chEl.className = 'mp-ch pill ' + cls(ch); chEl.textContent = fmtPct(ch);
    el.querySelector('.mp-name').textContent = G.INFO[c.sym]?.name || d.name || c.sym;
    el.classList.remove('err');
  } catch (e) {
    if (id !== p.req) return;
    el.classList.add('err'); el.querySelector('.mp-name').textContent = 'Gagal memuat ' + c.sym + ': ' + e.message;
    el.querySelector('.mp-px').textContent = '—'; el.querySelector('.mp-ch').textContent = '';
  } finally { if (id === p.req) el.classList.remove('loading'); }
}

/* ---------- hubungan dengan halaman ---------- */
G.loadMulti = () => { if (!cfg) { loadCfg(); build(); } else panels.forEach(p => loadPanel(p, false)); };
const prevMarket = G.onMarket, prevTick = G.tick;
G.onMarket = (m, x) => { prevMarket && prevMarket(m, x); loadCfg(); if (G.view === 'multi') build(); else { panels.forEach(p => G.dropChart(p.chart)); panels = []; cfg = null; } };
G.tick = () => { prevTick && prevTick(); if (G.view === 'multi' && ++tickN % 2 === 0) panels.forEach(p => loadPanel(p, false)); };
if (G.view === 'multi') G.loadMulti();
}
