{
const $ = id => document.getElementById(id);
const LW = window.LightweightCharts;
const REFRESH_MS = 15000;
const API = '/api/getstock';
const DEFAULT_WATCH = {
  id: ['^JKSE', 'BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK', 'ASII.JK', 'GOTO.JK', 'ADRO.JK', 'ANTM.JK', 'UNVR.JK'],
  us: ['^GSPC', '^IXIC', 'AAPL', 'NVDA', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'JPM'],
};
const DEFAULT_SYM = { id: 'BBCA.JK', us: 'AAPL' };
// Interval candle. Batas Yahoo: 1m maks. 7 hari, 2m–30m maks. 60 hari, 60m maks. 730 hari.
const TFS = [
  { k: '1m', label: '1m', title: '1 menit (5 hari terakhir)', interval: '1m', range: '5d', intra: true },
  { k: '5m', label: '5m', title: '5 menit (1 bulan terakhir)', interval: '5m', range: '1mo', intra: true },
  { k: '15m', label: '15m', title: '15 menit (1 bulan terakhir)', interval: '15m', range: '1mo', intra: true },
  { k: '30m', label: '30m', title: '30 menit (1 bulan terakhir)', interval: '30m', range: '1mo', intra: true },
  { k: '1j', label: '1j', title: '1 jam (6 bulan terakhir)', interval: '60m', range: '6mo', intra: true },
  { k: '4j', label: '4j', title: '4 jam (1 tahun terakhir)', interval: '60m', range: '1y', intra: true, agg: 4 },
  { k: 'H', label: 'Harian', title: 'Harian (5 tahun terakhir)', interval: '1d', range: '5y' },
  { k: 'M', label: 'Mingguan', title: 'Mingguan (10 tahun terakhir)', interval: '1wk', range: '10y' },
  { k: 'B', label: 'Bulanan', title: 'Bulanan (seluruh data)', interval: '1mo', range: 'max' },
];
// Rentang tampilan untuk grafik harian
const ZOOMS = [
  { k: '1B', title: '1 bulan', days: 30 }, { k: '3B', title: '3 bulan', days: 91 }, { k: '6B', title: '6 bulan', days: 182 },
  { k: 'YTD', title: 'Sejak awal tahun', ytd: true }, { k: '1T', title: '1 tahun', days: 365 }, { k: '2T', title: '2 tahun', days: 730 },
  { k: '5T', title: '5 tahun', days: 1826 },
];
const US_IDX = ['^GSPC', '^IXIC', '^DJI', '^RUT', '^VIX', '^TNX', '^NDX'];
const symMarket = s => /\.JK$|^\^JK/.test(s) ? 'id' : US_IDX.includes(s) ? 'us' : /^[A-Z]{1,5}([.-][AB])?$/.test(s) ? 'us' : null;
const INDS = [
  { k: 'ma20', label: 'MA20', color: '#E8A90C', on: true },
  { k: 'ma50', label: 'MA50', color: '#3b82f6', on: true },
  { k: 'ma200', label: 'MA200', color: '#a855f7', on: false },
  { k: 'bb', label: 'Bollinger', color: '#64748b', on: false },
];

const ROUTES = ['beranda', 'pasar', 'gabungan', 'saham', 'multi', 'screener', 'prediksi', 'valuasi', 'backtest', 'bandingkan', 'korelasi', 'kalender', 'portofolio', 'akun'];
const hashSym = () => { const h = decodeURIComponent(location.hash.slice(1)); return h && !ROUTES.includes(h) ? h : ''; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const market0 = (hashSym() && symMarket(hashSym())) || store.get('market', 'id');
const state = {
  market: market0,
  symbol: hashSym() || store.get('sym_' + market0, DEFAULT_SYM[market0]),
  tf: TFS.some(t => t.k === store.get('tf')) ? store.get('tf') : 'H',
  zoom: ZOOMS.some(z => z.k === store.get('zoom')) ? store.get('zoom') : '6B',
  inds: Object.fromEntries(INDS.map(i => [i.k, store.get('ind_' + i.k, i.on)])),
  watch: store.get('watch_' + market0, market0 === 'id' ? store.get('watch', DEFAULT_WATCH.id).filter(x => symMarket(x) !== 'us') : DEFAULT_WATCH.us),
  live: true, timer: null, lastPrice: null, quotes: {}, daily: null, view: null, loadSeq: 0,
};

/* ---------- format ---------- */
const fmtNum = (v, cur, max) => {
  if (v == null || !isFinite(v)) return '—';
  const d = max ?? (cur === 'IDR' || Math.abs(v) >= 10000 ? 0 : 2);
  return v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
};
const fmtVol = v => v == null ? '—' : v >= 1e9 ? (v / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' M' : v >= 1e6 ? (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' jt' : v >= 1e3 ? (v / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' rb' : String(v);
const fmtPct = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'dn' : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = ms => new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

async function api(path) {
  const r = await fetch(path, { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

/* ---------- charts ---------- */
const base = {
  layout: { background: { color: 'transparent' }, textColor: '#9AA0C3', fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif', fontSize: 11 },
  grid: { vertLines: { color: 'rgba(160,165,205,.07)' }, horzLines: { color: 'rgba(160,165,205,.07)' } },
  rightPriceScale: { borderColor: '#2A2F57', minimumWidth: 72 },
  timeScale: { borderColor: '#2A2F57', timeVisible: true, secondsVisible: false },
  crosshair: { mode: 0, vertLine: { color: 'rgba(232,169,12,.5)', labelBackgroundColor: '#343A72' }, horzLine: { color: 'rgba(232,169,12,.5)', labelBackgroundColor: '#343A72' } },
  autoSize: true,
  localization: { locale: 'id-ID' },
  // Roda mouse dipakai untuk scroll halaman; zoom pakai roda hanya saat grafik diperbesar (maximize).
  // Geser (drag), cubit (pinch) di HP, dan tarik sumbu harga/waktu tetap bisa dipakai.
  handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
  handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
};

/* ---------- tema gelap / terang ---------- */
const CHARTS = new Set();
function chartTheme() {
  const light = document.documentElement.dataset.theme === 'light';
  const grid = light ? 'rgba(16,36,31,.07)' : 'rgba(160,165,205,.07)', border = light ? 'rgba(16,36,31,.15)' : '#2A2F57';
  return {
    layout: { textColor: light ? '#4b6159' : '#9AA0C3' },
    grid: { vertLines: { color: grid }, horzLines: { color: grid } },
    rightPriceScale: { borderColor: border }, timeScale: { borderColor: border },
    crosshair: { vertLine: { labelBackgroundColor: light ? '#171B36' : '#343A72' }, horzLine: { labelBackgroundColor: light ? '#171B36' : '#343A72' } },
  };
}
const regChart = ch => { CHARTS.add(ch); ch.applyOptions(chartTheme()); return ch; };
const dropChart = ch => { CHARTS.delete(ch); ch.remove(); };
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  store.set('theme', t);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#ffffff' : '#171B36');
  const b = $('themeBtn'); if (b) { b.title = t === 'light' ? 'Ganti ke tampilan gelap' : 'Ganti ke tampilan terang'; b.setAttribute('aria-label', b.title); }
  const o = chartTheme(); CHARTS.forEach(ch => { try { ch.applyOptions(o); } catch {} });
}
$('themeBtn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));
setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
const cMain = regChart(LW.createChart($('cMain'), base));
const sub = { ...base, layout: { ...base.layout, attributionLogo: false } };
const cRsi = regChart(LW.createChart($('cRsi'), { ...sub, timeScale: { ...base.timeScale, visible: false } }));
const cMacd = regChart(LW.createChart($('cMacd'), sub));

/* ---------- perbesar / perkecil grafik ---------- */
const chartsBox = document.querySelector('#v-saham .charts');
let maxed = false;
function setMax(on) {
  maxed = on;
  chartsBox.classList.toggle('max', on);
  document.body.classList.toggle('chart-max', on);
  const b = $('maxBtn');
  b.setAttribute('aria-pressed', on); b.title = on ? 'Perkecil grafik (Esc)' : 'Perbesar grafik: zoom dengan scroll mouse aktif';
  b.setAttribute('aria-label', b.title);
  b.innerHTML = on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg><span>Perkecil</span>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>Perbesar</span>';
  [cMain, cRsi, cMacd].forEach(ch => ch.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } }));
  $('wheelHint').hidden = true;
}
$('maxBtn').addEventListener('click', () => setMax(!maxed));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && maxed && !/input|textarea/i.test(document.activeElement?.tagName || '')) setMax(false); });
// beri tahu sekali-sekali cara zoom kalau pengguna scroll di atas grafik dalam tampilan biasa
let hintT = 0, hintShown = 0;
chartsBox.addEventListener('wheel', e => {
  if (maxed || e.ctrlKey || hintShown > 2 || !e.target.closest('.pane')) return;
  const h = $('wheelHint'); h.hidden = false; clearTimeout(hintT);
  hintT = setTimeout(() => { h.hidden = true; hintShown++; }, 1800);
}, { passive: true });
setMax(false);

const candle = cMain.addCandlestickSeries({ upColor: '#22c55e', downColor: '#ef4444', borderVisible: false, wickUpColor: '#22c55e', wickDownColor: '#ef4444' });
const vol = cMain.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
cMain.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
candle.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });
const line = (ch, color, w = 1.5, extra = {}) => ch.addLineSeries({ color, lineWidth: w, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, ...extra });
const ov = {
  ma20: line(cMain, '#E8A90C'), ma50: line(cMain, '#3b82f6'), ma200: line(cMain, '#a855f7'),
  bbU: line(cMain, '#64748b', 1, { lineStyle: 2 }), bbL: line(cMain, '#64748b', 1, { lineStyle: 2 }),
};
const rsiS = line(cRsi, '#E8A90C', 1.5, { lastValueVisible: true });
rsiS.createPriceLine({ price: 70, color: '#dc2626', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
rsiS.createPriceLine({ price: 30, color: '#16a34a', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
const macdH = cMacd.addHistogramSeries({ lastValueVisible: false, priceLineVisible: false });
const macdL = line(cMacd, '#3b82f6'), macdS = line(cMacd, '#f97316');

// Sinkronkan zoom/geser tiga grafik
let syncing = false;
[cMain, cRsi, cMacd].forEach(src => src.timeScale().subscribeVisibleLogicalRangeChange(r => {
  if (syncing || !r) return;
  syncing = true;
  [cMain, cRsi, cMacd].forEach(dst => dst !== src && dst.timeScale().setVisibleLogicalRange(r));
  syncing = false;
}));

/* ---------- data -> chart ---------- */
function prep(d, agg) {
  // Geser waktu ke zona waktu bursa agar sumbu jam sesuai jam bursa
  const seen = new Set();
  let out = [];
  for (const c of d.candles) {
    const t = c.time + (d.gmtoffset || 0);
    if (seen.has(t)) { out[out.length - 1] = { ...c, time: t }; continue; }
    seen.add(t); out.push({ ...c, time: t });
  }
  if (agg) { // gabungkan candle 1 jam menjadi blok 4 jam (per jam bursa)
    const g = [];
    for (const c of out) {
      const key = Math.floor(c.time / (agg * 3600));
      const l = g[g.length - 1];
      if (l && l.key === key) { l.high = Math.max(l.high, c.high); l.low = Math.min(l.low, c.low); l.close = c.close; l.volume += c.volume; }
      else g.push({ ...c, key, time: key * agg * 3600 });
    }
    out = g.map(({ key, ...c }) => c);
  }
  return out;
}
const toLine = (cs, vals) => cs.map((c, i) => vals[i] == null ? { time: c.time } : { time: c.time, value: vals[i] });

function draw(d, keepView) {
  const tf = TFS.find(t => t.k === state.tf);
  const cs = prep(d, d.interval === '60m' && tf.agg ? tf.agg : 0);
  const closes = cs.map(c => c.close);
  const prevRange = keepView ? cMain.timeScale().getVisibleLogicalRange() : null;
  const dec = d.currency === 'IDR' || (closes.at(-1) ?? 0) >= 10000 ? 0 : 2;
  const pf = { priceFormat: { type: 'price', precision: dec, minMove: dec ? 0.01 : 1 } };
  [candle, ov.ma20, ov.ma50, ov.ma200, ov.bbU, ov.bbL].forEach(x => x.applyOptions(pf));
  candle.setData(cs);
  vol.setData(cs.map(c => ({ time: c.time, value: c.volume, color: c.close >= c.open ? 'rgba(34,197,94,.28)' : 'rgba(239,68,68,.28)' })));
  const ma = { ma20: Ind.sma(closes, 20), ma50: Ind.sma(closes, 50), ma200: Ind.sma(closes, 200) };
  for (const k of ['ma20', 'ma50', 'ma200']) ov[k].setData(state.inds[k] ? toLine(cs, ma[k]) : []);
  const bb = Ind.bollinger(closes, 20, 2);
  ov.bbU.setData(state.inds.bb ? toLine(cs, bb.up) : []);
  ov.bbL.setData(state.inds.bb ? toLine(cs, bb.lo) : []);
  rsiS.setData(toLine(cs, Ind.rsi(closes, 14)));
  const m = Ind.macd(closes);
  macdL.setData(toLine(cs, m.line)); macdS.setData(toLine(cs, m.signal));
  macdH.setData(cs.map((c, i) => m.hist[i] == null ? { time: c.time } : { time: c.time, value: m.hist[i], color: m.hist[i] >= 0 ? '#16a34a99' : '#dc262699' }));

  const intra = !['1d', '1wk', '1mo'].includes(d.interval);
  [cMain, cRsi, cMacd].forEach(ch => ch.applyOptions({ timeScale: { timeVisible: intra } }));

  if (prevRange) cMain.timeScale().setVisibleLogicalRange(prevRange);
  else setView(cs);
  state.view = { cs, d };
  legend(cs.length - 1);
  if (window.GS && GS.onChart) GS.onChart(cs, d);
}

function setView(cs) {
  if (!cs.length) return;
  const tf = TFS.find(t => t.k === state.tf);
  if (tf.intra) return cMain.timeScale().setVisibleLogicalRange({ from: Math.max(0, cs.length - 150) - 0.5, to: cs.length - 0.5 + 4 });
  if (tf.k !== 'H') return cMain.timeScale().setVisibleLogicalRange({ from: Math.max(0, cs.length - 160) - 0.5, to: cs.length - 0.5 + 3 });
  const r = ZOOMS.find(x => x.k === state.zoom);
  const last = cs.at(-1).time;
  let from;
  if (r.ytd) { const y = new Date(last * 1000).getUTCFullYear(); from = Date.UTC(y, 0, 1) / 1000; }
  else from = last - r.days * 86400;
  let i = cs.findIndex(c => c.time >= from); if (i < 0) i = 0;
  cMain.timeScale().setVisibleLogicalRange({ from: i - 0.5, to: cs.length - 0.5 + 2 });
}

function legend(i) {
  const v = state.view; if (!v || i == null || !v.cs[i]) return;
  const c = v.cs[i], cur = v.d.currency, ch = c.close - c.open;
  const parts = [`<i>O <b>${fmtNum(c.open, cur)}</b></i>`, `<i>H <b>${fmtNum(c.high, cur)}</b></i>`, `<i>L <b>${fmtNum(c.low, cur)}</b></i>`, `<i>C <b class="${cls(ch)}">${fmtNum(c.close, cur)}</b></i>`, `<i>Vol <b>${fmtVol(c.volume)}</b></i>`];
  INDS.filter(x => state.inds[x.k] && x.k !== 'bb').forEach(x => parts.push(`<i style="color:${x.color}">${x.label}</i>`));
  $('legMain').innerHTML = parts.join('');
}
cMain.subscribeCrosshairMove(p => {
  const v = state.view; if (!v) return;
  if (!p || p.time == null) return legend(v.cs.length - 1);
  legend(v.cs.findIndex(c => c.time === p.time));
});

/* ---------- header & analysis ---------- */
function header(d) {
  const prev = ['1d', '1wk', '1mo'].includes(d.interval) ? null : d.previousClose;
  const daily = state.daily && state.daily.symbol === d.symbol ? state.daily : null;
  const dc = daily ? daily.candles : [];
  // Penutupan kemarin = candle harian kedua terakhir (bila tersedia)
  const pc = dc.length >= 2 ? dc.at(-2).close : (prev ?? d.regularPrevClose);
  const price = d.price;
  const ch = price != null && pc ? price - pc : null, pct = ch != null ? ch / pc * 100 : null;
  $('sym').textContent = d.symbol;
  $('name').textContent = d.name;
  const t = d.marketTime ? new Date(d.marketTime * 1000).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  $('meta').textContent = [d.exchange, d.currency, t && 'Harga per ' + t].filter(Boolean).join(' · ');
  const pe = $('price');
  if (state.lastPrice != null && price !== state.lastPrice && state.lastSym === d.symbol) {
    pe.classList.remove('flash-up', 'flash-dn'); void pe.offsetWidth;
    pe.classList.add(price > state.lastPrice ? 'flash-up' : 'flash-dn');
  }
  state.lastPrice = price; state.lastSym = d.symbol;
  pe.textContent = fmtNum(price, d.currency);
  $('chg').className = 'chg ' + cls(ch);
  $('chg').innerHTML = ch == null ? '' : `<span class="pill ${cls(ch)}">${ch > 0 ? '▲' : ch < 0 ? '▼' : ''} ${esc(fmtNum(Math.abs(ch), d.currency))} (${esc(fmtPct(pct))})</span> <span class="muted">hari ini</span>`;
  document.title = `${d.symbol} ${fmtNum(price, d.currency)} · GetStock`;
  return { pc, pct };
}

function analyze(daily, live) {
  const cs = daily.candles, cl = cs.map(c => c.close), n = cl.length;
  if (n < 30) { $('verdict').innerHTML = '<span class="muted">Data historis belum cukup untuk analisis.</span>'; $('signals').innerHTML = ''; return {}; }
  const last = live ?? cl.at(-1);
  const ma20 = Ind.sma(cl, 20).at(-1), ma50 = Ind.sma(cl, 50).at(-1), ma200 = Ind.sma(cl, 200).at(-1);
  const r = Ind.rsi(cl, 14).at(-1);
  const m = Ind.macd(cl), ml = m.line.at(-1), ms = m.signal.at(-1);
  const bb = Ind.bollinger(cl, 20, 2), bu = bb.up.at(-1), bl = bb.lo.at(-1);
  let crossed = null;
  for (let i = n - 1; i >= Math.max(1, n - 5); i--) {
    const a = m.hist[i], b = m.hist[i - 1];
    if (a != null && b != null && Math.sign(a) !== Math.sign(b)) { crossed = a > 0 ? 'naik' : 'turun'; break; }
  }
  const sig = [];
  let score = 0;
  // Tren
  if (ma50 != null && ma200 != null) {
    if (last > ma50 && ma50 > ma200) { score += 2; sig.push(['Tren', 'Harga di atas MA50 dan MA50 di atas MA200 (golden alignment).', 'Naik kuat', 'pos']); }
    else if (last < ma50 && ma50 < ma200) { score -= 2; sig.push(['Tren', 'Harga di bawah MA50 dan MA50 di bawah MA200.', 'Turun kuat', 'neg']); }
    else if (last > ma50) { score += 1; sig.push(['Tren', `Harga di atas MA50 (${fmtNum(ma50, daily.currency)}), tren jangka panjang belum searah.`, 'Naik', 'pos']); }
    else { score -= 1; sig.push(['Tren', `Harga di bawah MA50 (${fmtNum(ma50, daily.currency)}).`, 'Turun', 'neg']); }
  } else if (ma50 != null) {
    const up = last > ma50; score += up ? 1 : -1;
    sig.push(['Tren', `Harga ${up ? 'di atas' : 'di bawah'} MA50.`, up ? 'Naik' : 'Turun', up ? 'pos' : 'neg']);
  }
  // Jangka pendek
  if (ma20 != null) {
    const up = last > ma20; score += up ? 0.5 : -0.5;
    sig.push(['Jangka pendek', `Harga ${up ? 'di atas' : 'di bawah'} MA20 (${fmtNum(ma20, daily.currency)}).`, up ? 'Positif' : 'Negatif', up ? 'pos' : 'neg']);
  }
  // RSI
  if (r != null) {
    const rs = fmtNum(r, '', 1);
    if (r >= 70) { score -= 1; sig.push(['RSI 14', `${rs}: jenuh beli, rawan koreksi.`, 'Jenuh beli', 'neg']); }
    else if (r <= 30) { score += 1; sig.push(['RSI 14', `${rs}: jenuh jual, peluang pantulan.`, 'Jenuh jual', 'pos']); }
    else if (r >= 50) { score += 0.5; sig.push(['RSI 14', `${rs}: momentum cenderung positif.`, 'Momentum +', 'pos']); }
    else { score -= 0.5; sig.push(['RSI 14', `${rs}: momentum cenderung lemah.`, 'Momentum −', 'neg']); }
  }
  // MACD
  if (ml != null && ms != null) {
    const up = ml > ms; score += up ? 1 : -1;
    sig.push(['MACD', `Garis MACD ${up ? 'di atas' : 'di bawah'} sinyal${crossed ? `, baru saja cross ${crossed}` : ''}.`, up ? 'Bullish' : 'Bearish', up ? 'pos' : 'neg']);
  }
  // Bollinger
  if (bu != null) {
    const pos = (last - bl) / (bu - bl) * 100;
    if (last > bu) sig.push(['Bollinger', 'Harga menembus pita atas: kuat tapi rawan pullback.', 'Di atas pita', 'neu']);
    else if (last < bl) sig.push(['Bollinger', 'Harga di bawah pita bawah: tertekan, rawan pantul.', 'Di bawah pita', 'neu']);
    else sig.push(['Bollinger', `Posisi ${fmtNum(pos, '', 0)}% dalam pita (0 = bawah, 100 = atas).`, 'Dalam pita', 'neu']);
  }
  const max = 4.5, norm = Math.max(-1, Math.min(1, score / max));
  const label = norm >= 0.5 ? ['Cenderung naik kuat', 'up'] : norm >= 0.15 ? ['Cenderung naik', 'up'] : norm <= -0.5 ? ['Cenderung turun kuat', 'dn'] : norm <= -0.15 ? ['Cenderung turun', 'dn'] : ['Netral / sideways', ''];
  $('verdict').innerHTML = `<span class="vlabel ${label[1]}">${label[0]}</span><div class="gauge" title="Skor ${score.toFixed(1)}"><b style="left:${(norm + 1) * 50}%"></b></div>`;
  $('signals').innerHTML = sig.map(s => `<li><span class="k">${esc(s[0])}</span><span>${esc(s[1])}</span><span class="t ${s[3]}">${esc(s[2])}</span></li>`).join('');
  return { ma50, ma200, r };
}

function stats(d, daily, a, h) {
  const cs = daily.candles, cur = d.currency, last = d.price;
  const yr = cs.slice(-252).map(c => c.close);
  const ret = days => { const t = cs.at(-1)?.time - days * 86400; const c = cs.find(x => x.time >= t); return c && last ? (last / c.close - 1) * 100 : null; };
  const ytdStart = cs.find(c => new Date(c.time * 1000).getUTCFullYear() === new Date().getFullYear());
  const rows = [
    ['Harga terakhir', fmtNum(last, cur)],
    ['Penutupan sebelumnya', fmtNum(h.pc, cur)],
    ['Rentang hari ini', `${fmtNum(d.dayLow, cur)} – ${fmtNum(d.dayHigh, cur)}`],
    ['Volume hari ini', fmtVol(d.dayVolume ?? cs.at(-1)?.volume)],
    ['Rentang 52 minggu', `${fmtNum(daily.low52 ?? Math.min(...yr), cur)} – ${fmtNum(daily.high52 ?? Math.max(...yr), cur)}`],
    ['Return 1 bulan', fmtPct(ret(30)), true],
    ['Return 3 bulan', fmtPct(ret(91)), true],
    ['Return YTD', fmtPct(ytdStart && last ? (last / ytdStart.close - 1) * 100 : null), true],
    ['Return 1 tahun', fmtPct(ret(365)), true],
    ['Volatilitas (1 tahun)', yr.length > 20 ? fmtNum(Ind.volatility(yr), '', 1) + '%' : '—'],
    ['MA50 / MA200', `${fmtNum(a.ma50, cur)} / ${fmtNum(a.ma200, cur)}`],
  ];
  $('stats').innerHTML = rows.map(r => `<tr><th>${esc(r[0])}</th><td class="${r[2] ? cls(parseFloat(String(r[1]).replace(',', '.'))) : ''}">${esc(r[1])}</td></tr>`).join('');
}

/* ---------- load ---------- */
async function load(keepView = false) {
  const seq = ++state.loadSeq;
  const sym = state.symbol, tf = TFS.find(x => x.k === state.tf) || TFS[6];
  try {
    // data harian (analisis) dan data time frame (grafik) diambil bersamaan; kalau salah satu gagal, pakai yang lain
    const dailyP = api(`${API}/chart?symbol=${encodeURIComponent(sym)}&range=2y&interval=1d`);
    const viewP = tf.interval === '1d' && tf.range === '2y' ? dailyP : api(`${API}/chart?symbol=${encodeURIComponent(sym)}&range=${tf.range}&interval=${tf.interval}`);
    const [dr, vr] = await Promise.allSettled([dailyP, viewP]);
    if (seq !== state.loadSeq) return;
    if (dr.status === 'rejected' && vr.status === 'rejected') throw dr.reason;
    let daily = dr.status === 'fulfilled' ? dr.value : null, view = vr.status === 'fulfilled' ? vr.value : null;
    if (!view) { view = daily; state.tfFallback = tf.k; } else state.tfFallback = null;
    if (!daily) daily = state.daily && state.daily.symbol === view.symbol ? state.daily : view;
    if (!daily.candles || !daily.candles.length) throw new Error('Data harga kosong');
    state.daily = daily;
    $('err').hidden = !state.tfFallback;
    if (state.tfFallback) $('err').textContent = `Data time frame ${(TFS.find(t => t.k === state.tfFallback) || {}).title || state.tfFallback} belum bisa diambil, sementara menampilkan grafik harian. Akan dicoba lagi otomatis.`;
    draw(view, keepView);
    const h = header({ ...daily, price: view.price ?? daily.price, marketTime: view.marketTime ?? daily.marketTime });
    const a = analyze(daily, daily.price);
    stats(daily, daily, a, h);
    if (window.GS && GS.onStock) GS.onStock(daily, view, keepView);
    $('updated').textContent = 'Diperbarui ' + clock(Date.now()); $('updated').title = '';
    state.failN = 0;
    markWatch();
  } catch (e) {
    if (seq !== state.loadSeq) return;
    $('err').hidden = false;
    $('err').textContent = `Gagal memuat ${sym}: ${e.message}. Periksa simbol (saham IDX memakai akhiran .JK, mis. BBCA.JK).`;
    // gangguan sesaat (mis. Yahoo membatasi permintaan): coba lagi otomatis beberapa kali sebelum menyerah
    state.failN = (state.failN || 0) + 1;
    if (state.failN <= 3 && !/tidak ditemukan|tidak valid|no data|not found|delisted/i.test(e.message)) {
      $('updated').textContent = 'Menyambung ulang…'; $('updated').title = e.message;
      clearTimeout(state.retryT); state.retryT = setTimeout(() => { if (seq === state.loadSeq) load(true); }, 2500 * state.failN);
    } else if (/tidak ditemukan|tidak valid|kosong|no data|not found|delisted/i.test(e.message) && sym !== DEFAULT_SYM[state.market] && !(window.GS && GS.view === 'saham')) {
      // simbol tersimpan rusak/tidak ada: kembali ke saham bawaan tanpa mengganggu halaman lain
      state.failN = 0; store.set('sym_' + state.market, DEFAULT_SYM[state.market]); open(DEFAULT_SYM[state.market], true);
    } else { if (/tidak ditemukan|tidak valid|no data|not found|delisted/i.test(e.message)) state.failN = 0; $('updated').textContent = 'Gagal memuat'; $('updated').title = `${sym}: ${e.message}`; }
  }
}

function open(sym, quiet) {
  sym = String(sym).trim().toUpperCase();
  if (!sym) return;
  const changed = sym !== state.symbol || !state.daily;
  const m = symMarket(sym);
  if (m && m !== state.market) setMarket(m, true);
  state.symbol = sym; store.set('sym_' + state.market, sym);
  if (!quiet) {
    if (location.hash.slice(1) !== encodeURIComponent(sym)) history.replaceState(null, '', '#' + encodeURIComponent(sym));
    if (window.GS && GS.show) GS.show('saham', true);
  }
  if (changed || !quiet) { state.lastPrice = null; load(false); }
  markWatch();
}

/* ---------- watchlist ---------- */
function spark(vals, up) {
  if (!vals || vals.length < 2) return '';
  const mn = Math.min(...vals), mx = Math.max(...vals), w = 54, h = 24;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(h - 2 - (mx === mn ? 0.5 : (v - mn) / (mx - mn)) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="${up ? '#22c55e' : '#f87171'}" stroke-width="1.5"/></svg>`;
}
function renderWatch() {
  $('watch').innerHTML = state.watch.map(s => {
    const q = state.quotes[s] || {};
    return `<li data-s="${esc(s)}" class="${s === state.symbol ? 'sel' : ''}" tabindex="0">
      <div><div class="s">${esc(s.replace(/\.JK$/, ''))}</div><div class="n">${esc(q.error ? 'Tidak ditemukan' : q.name || '…')}</div></div>
      <div>${spark(q.spark, (q.change ?? 0) >= 0)}</div>
      <div class="r"><div class="p">${fmtNum(q.price, q.currency)}</div><div class="c pill sm ${cls(q.change)}">${fmtPct(q.changePct)}</div></div>
      <button class="x" data-rm="${esc(s)}" title="Hapus" aria-label="Hapus ${esc(s)}">×</button></li>`;
  }).join('');
}
function markWatch() { document.querySelectorAll('#watch li').forEach(li => li.classList.toggle('sel', li.dataset.s === state.symbol)); }
async function quotesFor(symbols) {
  // Server membatasi 10 simbol per permintaan: pecah lalu gabungkan
  const list = [...new Set(symbols)], parts = [];
  for (let i = 0; i < list.length; i += 10) parts.push(list.slice(i, i + 10));
  const res = await Promise.all(parts.map(p => api('/api/getstock/quote?symbols=' + encodeURIComponent(p.join(','))).catch(() => ({ quotes: [] }))));
  return res.flatMap(r => r.quotes || []);
}
async function loadQuotes() {
  if (!state.watch.length) return renderWatch();
  try {
    const qs = await quotesFor(state.watch);
    const old = state.quotes;
    state.quotes = {};
    qs.forEach(q => { state.quotes[q.symbol] = q; });
    renderWatch();
    qs.forEach(q => {
      const o = old[q.symbol];
      if (o && o.price != null && q.price != null && o.price !== q.price) {
        const el = document.querySelector(`#watch li[data-s="${CSS.escape(q.symbol)}"] .p`);
        el && el.classList.add(q.price > o.price ? 'flash-up' : 'flash-dn');
      }
    });
  } catch { renderWatch(); }
}
$('watch').addEventListener('click', e => {
  const rm = e.target.closest('[data-rm]');
  if (rm) { state.watch = state.watch.filter(s => s !== rm.dataset.rm); store.set('watch_' + state.market, state.watch); renderWatch(); if (!$('addForm').hidden) addCurBtn(); wlToast(rm.dataset.rm.replace(/\.JK$/, '') + ' dihapus dari watchlist.'); return; }
  const li = e.target.closest('li'); if (li) open(li.dataset.s);
});
$('watch').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s) open(e.target.dataset.s); });
/* tambah saham ke watchlist: buka formulir kecil, ketik kode (ada saran), Enter */
function wlToast(m) { const t = $('toast'); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(wlToast.t); wlToast.t = setTimeout(() => { t.hidden = true; }, 3000); }
function wlAdd(raw) {
  let s = String(raw || '').trim().toUpperCase(); if (!s) return false;
  if (GS.normSym) s = GS.normSym(s);
  if (state.market === 'id' && /^[A-Z]{4}$/.test(s)) s += '.JK';
  const code = s.replace(/\.JK$/, '');
  if (state.watch.includes(s)) { wlToast(code + ' sudah ada di watchlist.'); return false; }
  GS.addWatch(s); renderWatch(); wlToast(code + ' ditambahkan ke watchlist.');
  const li = [...document.querySelectorAll('#watch li')].find(x => x.dataset.s === s); if (li) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return true;
}
function addCurBtn() {
  const b = $('addCur'), has = state.watch.includes(state.symbol);
  b.hidden = has || !state.symbol; b.textContent = '+ ' + String(state.symbol || '').replace(/\.JK$/, '') + ' (yang sedang dibuka)';
}
function toggleAdd(show) {
  const f = $('addForm'); show = show ?? f.hidden;
  f.hidden = !show; $('addBtn').setAttribute('aria-expanded', show); $('addBtn').textContent = show ? 'Tutup' : '+ Tambah';
  if (show) { addCurBtn(); $('addIn').value = ''; $('addIn').focus(); }
}
$('addBtn').addEventListener('click', () => toggleAdd());
$('addForm').addEventListener('submit', e => { e.preventDefault(); if (wlAdd($('addIn').value)) { $('addIn').value = ''; addCurBtn(); } });
$('addIn').addEventListener('keydown', e => { if (e.key === 'Escape') toggleAdd(false); });
$('addCur').addEventListener('click', () => { wlAdd(state.symbol); addCurBtn(); });

/* ---------- toolbar ---------- */
function renderToolbar() {
  $('tfs').innerHTML = TFS.map(t => `<button type="button" data-t="${t.k}" title="${t.title}" aria-pressed="${t.k === state.tf}">${t.label}</button>`).join('');
  $('ranges').hidden = state.tf !== 'H';
  $('ranges').innerHTML = ZOOMS.map(r => `<button type="button" data-r="${r.k}" title="${r.title}" aria-pressed="${r.k === state.zoom}">${r.k}</button>`).join('');
  $('inds').innerHTML = INDS.map(i => `<button type="button" data-i="${i.k}" aria-pressed="${!!state.inds[i.k]}"><span class="sw" style="background:${i.color}"></span>${i.label}</button>`).join('');
}
$('tfs').addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b || b.dataset.t === state.tf) return;
  state.tf = b.dataset.t; store.set('tf', state.tf); renderToolbar(); load(false);
});
$('ranges').addEventListener('click', e => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  state.zoom = b.dataset.r; store.set('zoom', state.zoom); renderToolbar();
  if (state.view) setView(state.view.cs);
});
$('inds').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b) return;
  state.inds[b.dataset.i] = !state.inds[b.dataset.i]; store.set('ind_' + b.dataset.i, state.inds[b.dataset.i]);
  renderToolbar(); if (state.view) draw(state.view.d, true);
});

/* ---------- search ---------- */
let sTimer, sItems = [], sAct = -1;
const sugg = $('sugg'), q = $('q');
function showSugg() {
  sugg.hidden = !sItems.length;
  sugg.innerHTML = sItems.map((x, i) => `<li data-s="${esc(x.symbol)}" class="${i === sAct ? 'act' : ''}"><b>${esc(x.symbol)}</b><span>${esc(x.name)} · ${esc(x.exchange)}</span></li>`).join('');
}
q.addEventListener('input', () => {
  clearTimeout(sTimer);
  const v = q.value.trim();
  if (!v) { sItems = []; return showSugg(); }
  sTimer = setTimeout(async () => {
    try { const j = await api(API + '/search?q=' + encodeURIComponent(v)); if (q.value.trim() === v) { sItems = j.results; sAct = -1; showSugg(); } } catch {}
  }, 250);
});
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sAct = Math.max(-1, Math.min(sItems.length - 1, sAct + (e.key === 'ArrowDown' ? 1 : -1))); showSugg(); }
  if (e.key === 'Escape') { sItems = []; showSugg(); }
});
sugg.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(li.dataset.s); } });
$('searchForm').addEventListener('submit', e => { e.preventDefault(); pick(sAct >= 0 ? sItems[sAct].symbol : q.value); });
q.addEventListener('blur', () => setTimeout(() => { sItems = []; showSugg(); }, 150));
function pick(s) { q.value = ''; sItems = []; showSugg(); q.blur(); open(s); }

/* ---------- pasar Indonesia / AS ---------- */
function setMarket(m, fromOpen) {
  if (m !== 'id' && m !== 'us') return;
  const changed = m !== state.market;
  state.market = m; store.set('market', m);
  document.documentElement.dataset.market = m;
  document.querySelectorAll('#mkt button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  if (!changed) return;
  state.watch = store.get('watch_' + m, DEFAULT_WATCH[m]); state.quotes = {};
  renderWatch(); loadQuotes();
  if (!fromOpen) {
    const sym = store.get('sym_' + m, DEFAULT_SYM[m]);
    if (window.GS && GS.view === 'saham') open(sym); else { state.symbol = sym; state.daily = null; open(sym, true); }
    if (window.GS && GS.onMarket) GS.onMarket(m);
  } else if (window.GS && GS.onMarket) GS.onMarket(m, true);
}
// watchlist berubah dari tab lain atau sinkronisasi akun (akun.js)
window.addEventListener('storage', e => { if (e.key === 'watch_' + state.market) { state.watch = store.get(e.key, state.watch); renderWatch(); loadQuotes(); } });
$('mkt').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setMarket(b.dataset.m); });

/* ---------- live refresh ---------- */
/* Hemat kuota server (Workers gratis: 100.000 permintaan/hari): tiap putaran memanggil 2–5 API.
   Segarkan tiap 15 detik hanya saat bursa buka dan halaman sedang dipakai; saat bursa tutup atau
   tidak ada sentuhan/klik 20 menit, cukup tiap 5 menit. Kripto/valas (24 jam) tetap 15 detik. */
const SLOW_EVERY = 20, IDLE_MS = 20 * 60e3;
let tickN = 0, lastAct = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, () => { const was = isSlow(); lastAct = Date.now(); if (was && state.live) { liveLabel(); tick(true); } }, { passive: true, capture: true }));
function marketOpen(m, d = new Date()) {
  const day = d.getUTCDay(), t = d.getUTCHours() * 60 + d.getUTCMinutes(), wk = day >= 1 && day <= 5;
  if (m === 'id') return wk && t >= 115 && t <= 560;        // 08:55–16:20 WIB
  if (m === 'us') return wk && t >= 805 && t <= 1265;       // ±09:25–16:05 New York (EDT/EST)
  return true;
}
function isSlow() {
  if (Date.now() - lastAct > IDLE_MS) return true;
  const sm = symMarket(state.symbol);
  return !marketOpen(state.market) && (sm === null ? false : !marketOpen(sm));
}
function liveLabel() { $('liveTxt').textContent = !state.live ? 'Jeda' : isSlow() ? 'Live · 5 mnt' : 'Live · 15 dtk'; }
function tick(force) {
  if (document.hidden) return;
  if (force !== true && isSlow() && ++tickN % SLOW_EVERY) return liveLabel();
  liveLabel();
  if (!window.GS || GS.view === 'saham' || state.failN || state.tfFallback) load(true);
  loadQuotes();
  if (window.GS && GS.tick) GS.tick();
}
function setLive(on) {
  state.live = on; clearInterval(state.timer);
  if (on) state.timer = setInterval(tick, REFRESH_MS);
  $('liveBtn').classList.toggle('on', on); $('liveBtn').setAttribute('aria-pressed', on);
  liveLabel();
}
$('liveBtn').addEventListener('click', () => setLive(!state.live));
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.live) tick(true); });

window.GS = Object.assign(window.GS || {}, { regChart, dropChart, chartTheme, TFS, setMax, state, api, open, setMarket, symMarket, chart: cMain, candle, reload: () => load(false), quotesFor, fmtNum, fmtVol, fmtPct, cls, esc, clock, store, ROUTES, hashSym,
  addWatch(s) { if (!state.watch.includes(s)) { state.watch.push(s); store.set('watch_' + state.market, state.watch); loadQuotes(); } } });
document.documentElement.dataset.market = state.market;
document.querySelectorAll('#mkt button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === state.market));
renderToolbar(); renderWatch();
open(state.symbol, true); loadQuotes(); setLive(true);
}
