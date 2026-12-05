{
const $ = id => document.getElementById(id);
const LW = window.LightweightCharts;
const REFRESH_MS = 15000;
const API = '/api/getstock';
const DEFAULT_WATCH = ['^JKSE', 'BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK', 'ASII.JK', 'GOTO.JK', 'ADRO.JK', 'AAPL', 'NVDA', 'MSFT', '^GSPC'];
const RANGES = [
  { k: '1H', title: '1 hari (5 menit)', range: '1d', interval: '5m', intra: true },
  { k: '5H', title: '5 hari (15 menit)', range: '5d', interval: '15m', intra: true },
  { k: '1B', title: '1 bulan', days: 30 },
  { k: '3B', title: '3 bulan', days: 91 },
  { k: '6B', title: '6 bulan', days: 182 },
  { k: 'YTD', title: 'Sejak awal tahun', ytd: true },
  { k: '1T', title: '1 tahun', days: 365 },
  { k: '2T', title: '2 tahun', days: 730 },
  { k: '5T', title: '5 tahun (mingguan)', range: '5y', interval: '1wk', weekly: true },
];
const INDS = [
  { k: 'ma20', label: 'MA20', color: '#E8A90C', on: true },
  { k: 'ma50', label: 'MA50', color: '#3b82f6', on: true },
  { k: 'ma200', label: 'MA200', color: '#a855f7', on: false },
  { k: 'bb', label: 'Bollinger', color: '#64748b', on: false },
];

const ROUTES = ['pasar', 'saham', 'screener', 'bandingkan', 'portofolio'];
const hashSym = () => { const h = decodeURIComponent(location.hash.slice(1)); return h && !ROUTES.includes(h) ? h : ''; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const state = {
  symbol: hashSym() || store.get('sym', 'BBCA.JK'),
  range: store.get('range', '6B'),
  inds: Object.fromEntries(INDS.map(i => [i.k, store.get('ind_' + i.k, i.on)])),
  watch: store.get('watch', DEFAULT_WATCH),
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
  layout: { background: { color: 'transparent' }, textColor: '#8b95a7', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' },
  grid: { vertLines: { color: '#123a30' }, horzLines: { color: '#123a30' } },
  rightPriceScale: { borderColor: '#1b4236', minimumWidth: 72 },
  timeScale: { borderColor: '#1b4236', timeVisible: true, secondsVisible: false },
  crosshair: { mode: 0 },
  autoSize: true,
  localization: { locale: 'id-ID' },
};
const cMain = LW.createChart($('cMain'), base);
const sub = { ...base, layout: { ...base.layout, attributionLogo: false } };
const cRsi = LW.createChart($('cRsi'), { ...sub, timeScale: { ...base.timeScale, visible: false } });
const cMacd = LW.createChart($('cMacd'), sub);

const candle = cMain.addCandlestickSeries({ upColor: '#16a34a', downColor: '#dc2626', borderVisible: false, wickUpColor: '#16a34a', wickDownColor: '#dc2626' });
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
function prep(d) {
  // Geser waktu ke zona waktu bursa agar sumbu jam sesuai jam bursa
  const seen = new Set(), out = [];
  for (const c of d.candles) {
    const t = c.time + (d.gmtoffset || 0);
    if (seen.has(t)) { out[out.length - 1] = { ...c, time: t }; continue; }
    seen.add(t); out.push({ ...c, time: t });
  }
  return out;
}
const toLine = (cs, vals) => cs.map((c, i) => vals[i] == null ? { time: c.time } : { time: c.time, value: vals[i] });

function draw(d, keepView) {
  const cs = prep(d);
  const closes = cs.map(c => c.close);
  const prevRange = keepView ? cMain.timeScale().getVisibleLogicalRange() : null;
  const dec = d.currency === 'IDR' || (closes.at(-1) ?? 0) >= 10000 ? 0 : 2;
  const pf = { priceFormat: { type: 'price', precision: dec, minMove: dec ? 0.01 : 1 } };
  [candle, ov.ma20, ov.ma50, ov.ma200, ov.bbU, ov.bbL].forEach(x => x.applyOptions(pf));
  candle.setData(cs);
  vol.setData(cs.map(c => ({ time: c.time, value: c.volume, color: c.close >= c.open ? '#16a34a55' : '#dc262655' })));
  const ma = { ma20: Ind.sma(closes, 20), ma50: Ind.sma(closes, 50), ma200: Ind.sma(closes, 200) };
  for (const k of ['ma20', 'ma50', 'ma200']) ov[k].setData(state.inds[k] ? toLine(cs, ma[k]) : []);
  const bb = Ind.bollinger(closes, 20, 2);
  ov.bbU.setData(state.inds.bb ? toLine(cs, bb.up) : []);
  ov.bbL.setData(state.inds.bb ? toLine(cs, bb.lo) : []);
  rsiS.setData(toLine(cs, Ind.rsi(closes, 14)));
  const m = Ind.macd(closes);
  macdL.setData(toLine(cs, m.line)); macdS.setData(toLine(cs, m.signal));
  macdH.setData(cs.map((c, i) => m.hist[i] == null ? { time: c.time } : { time: c.time, value: m.hist[i], color: m.hist[i] >= 0 ? '#16a34a99' : '#dc262699' }));

  const intra = d.interval !== '1d' && d.interval !== '1wk';
  [cMain, cRsi, cMacd].forEach(ch => ch.applyOptions({ timeScale: { timeVisible: intra } }));

  if (prevRange) cMain.timeScale().setVisibleLogicalRange(prevRange);
  else setView(cs);
  state.view = { cs, d };
  legend(cs.length - 1);
}

function setView(cs) {
  const r = RANGES.find(x => x.k === state.range);
  if (!cs.length) return;
  if (r.intra || r.weekly) return cMain.timeScale().fitContent();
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
  const prev = d.interval === '1d' || d.interval === '1wk' ? null : d.previousClose;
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
  $('chg').textContent = ch == null ? '' : `${ch > 0 ? '+' : ''}${fmtNum(ch, d.currency)} (${fmtPct(pct)}) hari ini`;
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
  const sym = state.symbol, r = RANGES.find(x => x.k === state.range) || RANGES[4];
  try {
    const dailyP = api(`${API}/chart?symbol=${encodeURIComponent(sym)}&range=2y&interval=1d`);
    const viewP = r.range ? api(`${API}/chart?symbol=${encodeURIComponent(sym)}&range=${r.range}&interval=${r.interval}`) : dailyP;
    const [daily, view] = await Promise.all([dailyP, viewP]);
    if (seq !== state.loadSeq) return;
    state.daily = daily;
    $('err').hidden = true;
    draw(view, keepView);
    const h = header(view.interval === '1d' ? daily : { ...view, dayHigh: daily.dayHigh, dayLow: daily.dayLow, dayVolume: daily.dayVolume });
    const a = analyze(daily, daily.price);
    stats(daily, daily, a, h);
    if (window.GS && GS.onStock) GS.onStock(daily, view, keepView);
    $('updated').textContent = 'Diperbarui ' + clock(Date.now());
    markWatch();
  } catch (e) {
    if (seq !== state.loadSeq) return;
    $('err').hidden = false;
    $('err').textContent = `Gagal memuat ${sym}: ${e.message}. Periksa simbol (saham IDX memakai akhiran .JK, mis. BBCA.JK).`;
    $('updated').textContent = 'Gagal memuat';
  }
}

function open(sym, quiet) {
  sym = String(sym).trim().toUpperCase();
  if (!sym) return;
  const changed = sym !== state.symbol || !state.daily;
  state.symbol = sym; store.set('sym', sym);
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
      <div><div class="s">${esc(s)}</div><div class="n">${esc(q.error ? 'Tidak ditemukan' : q.name || '…')}</div></div>
      <div>${spark(q.spark, (q.change ?? 0) >= 0)}</div>
      <div class="r"><div class="p">${fmtNum(q.price, q.currency)}</div><div class="c ${cls(q.change)}">${fmtPct(q.changePct)}</div></div>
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
  if (rm) { state.watch = state.watch.filter(s => s !== rm.dataset.rm); store.set('watch', state.watch); renderWatch(); return; }
  const li = e.target.closest('li'); if (li) open(li.dataset.s);
});
$('watch').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s) open(e.target.dataset.s); });
$('addBtn').addEventListener('click', () => {
  GS.addWatch(state.symbol);
});

/* ---------- toolbar ---------- */
function renderToolbar() {
  $('ranges').innerHTML = RANGES.map(r => `<button type="button" data-r="${r.k}" title="${r.title}" aria-pressed="${r.k === state.range}">${r.k}</button>`).join('');
  $('inds').innerHTML = INDS.map(i => `<button type="button" data-i="${i.k}" aria-pressed="${!!state.inds[i.k]}"><span style="color:${i.color}">●</span> ${i.label}</button>`).join('');
}
$('ranges').addEventListener('click', e => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  const prev = RANGES.find(x => x.k === state.range), next = RANGES.find(x => x.k === b.dataset.r);
  state.range = next.k; store.set('range', next.k); renderToolbar();
  // Rentang harian memakai data yang sama: cukup geser tampilan
  if (!prev.range && !next.range && state.view) setView(state.view.cs); else load(false);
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

/* ---------- live refresh ---------- */
function tick() {
  if (document.hidden) return;
  if (!window.GS || GS.view === 'saham') load(true);
  loadQuotes();
  if (window.GS && GS.tick) GS.tick();
}
function setLive(on) {
  state.live = on; clearInterval(state.timer);
  if (on) state.timer = setInterval(tick, REFRESH_MS);
  $('liveBtn').classList.toggle('on', on); $('liveBtn').setAttribute('aria-pressed', on);
  $('liveTxt').textContent = on ? 'Live · 15 dtk' : 'Jeda';
}
$('liveBtn').addEventListener('click', () => setLive(!state.live));
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.live) tick(); });

window.GS = Object.assign(window.GS || {}, { state, api, open, reload: () => load(false), quotesFor, fmtNum, fmtVol, fmtPct, cls, esc, clock, store, ROUTES, hashSym,
  addWatch(s) { if (!state.watch.includes(s)) { state.watch.push(s); store.set('watch', state.watch); loadQuotes(); } } });
renderToolbar(); renderWatch();
open(state.symbol, true); loadQuotes(); setLive(true);
}
