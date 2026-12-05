/* GetStock – fitur lanjutan: Pasar, Screener, Bandingkan, Portofolio & alert, serta panel detail saham
   (Insight GetWise, fundamental, support/resistance, kalkulator lot, simulasi). Memakai helper dari app.js (window.GS). */
{
const G = window.GS;
const { api, fmtNum, fmtVol, fmtPct, cls, esc, store } = G;
const LW = window.LightweightCharts;
const $ = id => document.getElementById(id);
const API = '/api/getstock';

/* ---------- daftar saham IDX likuid (kode, nama, sektor) ---------- */
const UNI_ID = [
  ['BBCA', 'Bank Central Asia', 'Keuangan'], ['BBRI', 'Bank Rakyat Indonesia', 'Keuangan'], ['BMRI', 'Bank Mandiri', 'Keuangan'],
  ['BBNI', 'Bank Negara Indonesia', 'Keuangan'], ['BRIS', 'Bank Syariah Indonesia', 'Keuangan'], ['BBTN', 'Bank Tabungan Negara', 'Keuangan'],
  ['ARTO', 'Bank Jago', 'Keuangan'], ['BNGA', 'Bank CIMB Niaga', 'Keuangan'],
  ['TLKM', 'Telkom Indonesia', 'Infrastruktur'], ['ISAT', 'Indosat Ooredoo Hutchison', 'Infrastruktur'], ['EXCL', 'XLSmart Telecom', 'Infrastruktur'],
  ['TOWR', 'Sarana Menara Nusantara', 'Infrastruktur'], ['MTEL', 'Dayamitra Telekomunikasi', 'Infrastruktur'], ['JSMR', 'Jasa Marga', 'Infrastruktur'],
  ['ADRO', 'AlamTri Resources Indonesia', 'Energi'], ['ADMR', 'Adaro Minerals Indonesia', 'Energi'], ['PTBA', 'Bukit Asam', 'Energi'],
  ['ITMG', 'Indo Tambangraya Megah', 'Energi'], ['MEDC', 'Medco Energi', 'Energi'], ['PGAS', 'Perusahaan Gas Negara', 'Energi'],
  ['AKRA', 'AKR Corporindo', 'Energi'], ['PGEO', 'Pertamina Geothermal', 'Energi'], ['HRUM', 'Harum Energy', 'Energi'],
  ['ANTM', 'Aneka Tambang', 'Barang baku'], ['INCO', 'Vale Indonesia', 'Barang baku'], ['MDKA', 'Merdeka Copper Gold', 'Barang baku'],
  ['MBMA', 'Merdeka Battery Materials', 'Barang baku'], ['AMMN', 'Amman Mineral', 'Barang baku'], ['TINS', 'Timah', 'Barang baku'],
  ['INKP', 'Indah Kiat Pulp & Paper', 'Barang baku'], ['TPIA', 'Chandra Asri', 'Barang baku'], ['BRPT', 'Barito Pacific', 'Barang baku'],
  ['SMGR', 'Semen Indonesia', 'Barang baku'], ['INTP', 'Indocement', 'Barang baku'],
  ['ICBP', 'Indofood CBP', 'Konsumen primer'], ['INDF', 'Indofood Sukses Makmur', 'Konsumen primer'], ['UNVR', 'Unilever Indonesia', 'Konsumen primer'],
  ['MYOR', 'Mayora Indah', 'Konsumen primer'], ['CPIN', 'Charoen Pokphand', 'Konsumen primer'], ['JPFA', 'Japfa Comfeed', 'Konsumen primer'],
  ['AMRT', 'Sumber Alfaria Trijaya', 'Konsumen primer'], ['HMSP', 'HM Sampoerna', 'Konsumen primer'], ['GGRM', 'Gudang Garam', 'Konsumen primer'],
  ['ACES', 'Aspirasi Hidup Indonesia', 'Konsumen non-primer'], ['MAPI', 'Mitra Adiperkasa', 'Konsumen non-primer'], ['ERAA', 'Erajaya Swasembada', 'Konsumen non-primer'],
  ['KLBF', 'Kalbe Farma', 'Kesehatan'], ['MIKA', 'Mitra Keluarga', 'Kesehatan'], ['SIDO', 'Sido Muncul', 'Kesehatan'],
  ['ASII', 'Astra International', 'Perindustrian'], ['UNTR', 'United Tractors', 'Perindustrian'],
  ['GOTO', 'GoTo Gojek Tokopedia', 'Teknologi'], ['BUKA', 'Bukalapak', 'Teknologi'], ['EMTK', 'Elang Mahkota Teknologi', 'Teknologi'],
  ['BSDE', 'Bumi Serpong Damai', 'Properti'], ['CTRA', 'Ciputra Development', 'Properti'], ['PWON', 'Pakuwon Jati', 'Properti'], ['SMRA', 'Summarecon Agung', 'Properti'],
];
/* ---------- saham AS berkapitalisasi besar ---------- */
const UNI_US = [
  ['AAPL', 'Apple', 'Teknologi'], ['MSFT', 'Microsoft', 'Teknologi'], ['NVDA', 'NVIDIA', 'Teknologi'], ['AVGO', 'Broadcom', 'Teknologi'],
  ['ORCL', 'Oracle', 'Teknologi'], ['CRM', 'Salesforce', 'Teknologi'], ['ADBE', 'Adobe', 'Teknologi'], ['AMD', 'AMD', 'Teknologi'],
  ['INTC', 'Intel', 'Teknologi'], ['CSCO', 'Cisco', 'Teknologi'], ['QCOM', 'Qualcomm', 'Teknologi'],
  ['GOOGL', 'Alphabet (Google)', 'Komunikasi'], ['META', 'Meta Platforms', 'Komunikasi'], ['NFLX', 'Netflix', 'Komunikasi'], ['DIS', 'Walt Disney', 'Komunikasi'],
  ['T', 'AT&T', 'Komunikasi'], ['VZ', 'Verizon', 'Komunikasi'],
  ['AMZN', 'Amazon', 'Konsumen non-primer'], ['TSLA', 'Tesla', 'Konsumen non-primer'], ['HD', 'Home Depot', 'Konsumen non-primer'],
  ['MCD', "McDonald's", 'Konsumen non-primer'], ['NKE', 'Nike', 'Konsumen non-primer'], ['SBUX', 'Starbucks', 'Konsumen non-primer'],
  ['WMT', 'Walmart', 'Konsumen primer'], ['COST', 'Costco', 'Konsumen primer'], ['PG', 'Procter & Gamble', 'Konsumen primer'],
  ['KO', 'Coca-Cola', 'Konsumen primer'], ['PEP', 'PepsiCo', 'Konsumen primer'],
  ['JPM', 'JPMorgan Chase', 'Keuangan'], ['BAC', 'Bank of America', 'Keuangan'], ['WFC', 'Wells Fargo', 'Keuangan'], ['GS', 'Goldman Sachs', 'Keuangan'],
  ['MS', 'Morgan Stanley', 'Keuangan'], ['V', 'Visa', 'Keuangan'], ['MA', 'Mastercard', 'Keuangan'], ['BRK-B', 'Berkshire Hathaway', 'Keuangan'],
  ['LLY', 'Eli Lilly', 'Kesehatan'], ['UNH', 'UnitedHealth', 'Kesehatan'], ['JNJ', 'Johnson & Johnson', 'Kesehatan'], ['MRK', 'Merck', 'Kesehatan'],
  ['ABBV', 'AbbVie', 'Kesehatan'], ['PFE', 'Pfizer', 'Kesehatan'],
  ['XOM', 'Exxon Mobil', 'Energi'], ['CVX', 'Chevron', 'Energi'], ['COP', 'ConocoPhillips', 'Energi'],
  ['CAT', 'Caterpillar', 'Perindustrian'], ['GE', 'GE Aerospace', 'Perindustrian'], ['BA', 'Boeing', 'Perindustrian'], ['HON', 'Honeywell', 'Perindustrian'], ['UPS', 'UPS', 'Perindustrian'],
  ['LIN', 'Linde', 'Barang baku'], ['NEE', 'NextEra Energy', 'Utilitas'], ['DUK', 'Duke Energy', 'Utilitas'],
];
const INFO = Object.fromEntries([...UNI_ID.map(u => [u[0] + '.JK', { code: u[0], name: u[1], sector: u[2] }]), ...UNI_US.map(u => [u[0], { code: u[0], name: u[1], sector: u[2] }])]);
const MK = {
  id: { uni: UNI_ID.map(u => u[0] + '.JK'), idx: '^JKSE', idxName: 'IHSG', idxLong: 'Indeks Harga Saham Gabungan', label: 'Indonesia', cur: 'IDR', cmp: ['BBCA.JK', 'BBRI.JK', 'BMRI.JK', '^JKSE'],
    global: [['^JKLQ45', 'LQ45'], ['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^N225', 'Nikkei 225'], ['^HSI', 'Hang Seng'], ['^STI', 'Straits Times'], ['IDR=X', 'USD/IDR'], ['GC=F', 'Emas (USD/oz)'], ['CL=F', 'Minyak WTI (USD)'], ['BTC-USD', 'Bitcoin (USD)']] },
  us: { uni: UNI_US.map(u => u[0]), idx: '^GSPC', idxName: 'S&P 500', idxLong: 'Indeks S&P 500', label: 'Amerika', cur: 'USD', cmp: ['AAPL', 'MSFT', 'NVDA', '^GSPC'],
    global: [['^IXIC', 'Nasdaq Composite'], ['^DJI', 'Dow Jones'], ['^RUT', 'Russell 2000'], ['^VIX', 'VIX (indeks ketakutan)'], ['^TNX', 'Imbal hasil obligasi 10 thn (%)'], ['DX-Y.NYB', 'Indeks dolar AS'], ['IDR=X', 'USD/IDR'], ['GC=F', 'Emas (USD/oz)'], ['CL=F', 'Minyak WTI (USD)'], ['BTC-USD', 'Bitcoin (USD)'], ['^JKSE', 'IHSG']] },
};
const mk = () => MK[G.state.market] || MK.id;
Object.assign(G, { MK, mk, INFO });
const sectorsOf = syms => [...new Set(syms.map(s => INFO[s]?.sector).filter(Boolean))];

const short = s => s.replace(/\.JK$/, '');
const normSym = s => { s = String(s || '').trim().toUpperCase(); return INFO[s + '.JK'] ? s + '.JK' : s; };
const fillUni = () => { $('uniList').innerHTML = mk().uni.map(s => `<option value="${esc(short(s))}">${esc(INFO[s].name)}</option>`).join(''); };
fillUni();

/* ---------- util ---------- */
const fmtBig = (v, cur) => cur === 'USD' ? fmtRp(v).replace('Rp', 'US$') : fmtRp(v);
const fmtRp = v => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v), sg = v < 0 ? '−' : '';
  if (a >= 1e12) return sg + 'Rp' + (a / 1e12).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' T';
  if (a >= 1e9) return sg + 'Rp' + (a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
  if (a >= 1e6) return sg + 'Rp' + (a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
  return sg + 'Rp' + Math.round(a).toLocaleString('id-ID');
};
const fmtRpFull0 = v => v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + 'Rp' + Math.round(Math.abs(v)).toLocaleString('id-ID');
const fmtMoney = (v, cur) => v == null || !isFinite(v) ? '—' : cur === 'IDR' || !cur ? fmtRpFull0(v) : (v < 0 ? '−' : '') + cur + ' ' + fmtNum(Math.abs(v), cur, 2);
const fmtRpFull = v => v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + 'Rp' + Math.round(Math.abs(v)).toLocaleString('id-ID');
const pct = (a, b) => a != null && b ? (a / b - 1) * 100 : null;
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const sum = a => a.reduce((x, y) => x + y, 0);
async function pool(tasks, n) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < tasks.length) { const k = i++; out[k] = await tasks[k](); } }));
  return out;
}
async function bulk(symbols, range, onProgress) {
  const parts = [];
  for (let i = 0; i < symbols.length; i += 10) parts.push(symbols.slice(i, i + 10));
  let done = 0;
  const res = await pool(parts.map(p => async () => {
    const r = await api(`${API}/bulk?range=${range}&symbols=${encodeURIComponent(p.join(','))}`).catch(() => ({ items: [] }));
    done += p.length; onProgress && onProgress(done, symbols.length);
    return r.items || [];
  }), 3);
  return res.flat().filter(x => x && !x.error && x.c && x.c.length);
}
function maxDrawdown(c) {
  let peak = -Infinity, dd = 0;
  for (const v of c) { peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); }
  return dd * 100;
}
function dailyStd(c) {
  const r = []; for (let i = 1; i < c.length; i++) r.push(c[i] / c[i - 1] - 1);
  const m = sum(r) / r.length; return Math.sqrt(sum(r.map(x => (x - m) ** 2)) / (r.length - 1)) * 100;
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 7000);
}
const chartOpts = {
  handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
  handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
  layout: { background: { color: 'transparent' }, textColor: '#9DB8AF', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif', attributionLogo: false },
  grid: { vertLines: { color: '#123a30' }, horzLines: { color: '#123a30' } },
  rightPriceScale: { borderColor: '#1b4236' }, timeScale: { borderColor: '#1b4236' }, autoSize: true, localization: { locale: 'id-ID' },
};

/* ---------- router ---------- */
const VIEWS = ['pasar', 'saham', 'screener', 'bandingkan', 'portofolio'];
G.view = null;
function show(v, fromOpen) {
  if (!VIEWS.includes(v)) v = 'pasar';
  const prev = G.view; G.view = v;
  VIEWS.forEach(x => { $('v-' + x).hidden = x !== v; });
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('aria-current', a.dataset.v === v));
  document.body.dataset.view = v;
  if (v !== prev) window.scrollTo(0, 0);
  if (v === 'pasar') loadPasar();
  if (v === 'screener') loadScreener();
  if (v === 'bandingkan') loadCmp();
  if (v === 'portofolio') refreshPf();
  if (v === 'saham') {
    if (location.hash === '#saham') history.replaceState(null, '', '#' + encodeURIComponent(G.state.symbol));
    if (!fromOpen && prev !== 'saham') G.reload();
  }
}
G.show = show;
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return show('pasar');
  if (VIEWS.includes(h)) return show(h);
  G.open(h);
}
window.addEventListener('hashchange', route);
document.addEventListener('click', e => {
  const a = e.target.closest('[data-open]');
  if (a) { e.preventDefault(); G.open(a.dataset.open); }
});

/* ======================= PASAR ======================= */
let pasarAt = 0, ihsgChart = null, ihsgSeries = null, ihsgPrev = null;
async function loadPasar(force) {
  if (!force && Date.now() - pasarAt < 25000) return;
  pasarAt = Date.now();
  const M = mk();
  $('pasarTitle').textContent = `Ringkasan pasar ${M.label} hari ini`;
  $('idxLabel').textContent = `${M.idxName} · ${M.idx}`;
  const [qs, gq, ih] = await Promise.all([
    G.quotesFor(M.uni), G.quotesFor([M.idx, ...M.global.map(g => g[0])]),
    api(`${API}/chart?symbol=${encodeURIComponent(M.idx)}&range=1d&interval=5m`).catch(() => null),
  ]);
  if (M !== mk()) return; // pasar diganti saat memuat
  const ok = qs.filter(q => !q.error && q.changePct != null);
  const gmap = Object.fromEntries(gq.map(q => [q.symbol, q]));
  // IHSG
  const j = gmap[M.idx];
  if (j && !j.error) {
    $('ihsgPx').textContent = fmtNum(j.price, '', 2);
    $('ihsgChg').className = 'chg ' + cls(j.change);
    $('ihsgChg').textContent = `${j.change > 0 ? '+' : ''}${fmtNum(j.change, '', 2)} (${fmtPct(j.changePct)})`;
  }
  if (ih && ih.candles && ih.candles.length) drawIhsg(ih, j);
  const up = ok.filter(q => q.changePct > 0).length, dn = ok.filter(q => q.changePct < 0).length, flat = ok.length - up - dn;
  $('breadth').innerHTML = ok.length ? `<div class="bbar"><i class="u" style="flex:${up}"></i><i class="f" style="flex:${flat}"></i><i class="d" style="flex:${dn}"></i></div>
    <div class="blab"><span class="up">${up} naik</span><span class="muted">${flat} tetap</span><span class="dn">${dn} turun</span></div>` : '';
  const t = ok.reduce((m, q) => Math.max(m, q.marketTime || 0), 0);
  $('pasarSub').textContent = ok.length
    ? `${ok.length} saham ${M.label === 'Indonesia' ? 'IDX paling likuid' : 'AS berkapitalisasi besar'} · data per ${new Date(t * 1000).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} · diperbarui otomatis`
    : 'Data pasar belum bisa dimuat. Coba lagi sebentar.';
  // rank
  const row = (q, val, c) => `<li><a href="#${esc(q.symbol)}" data-open="${esc(q.symbol)}"><b>${esc(short(q.symbol))}</b><span class="nm">${esc(INFO[q.symbol]?.name || q.name || '')}</span><span class="v">${fmtNum(q.price, q.currency)}</span><span class="c ${c}">${val}</span></a></li>`;
  const by = (f, d) => ok.slice().sort((a, b) => d * (f(a) - f(b)));
  $('gainers').innerHTML = by(q => q.changePct, -1).filter(q => q.changePct > 0).slice(0, 8).map(q => row(q, fmtPct(q.changePct), 'up')).join('') || '<li class="muted">Belum ada saham yang naik.</li>';
  $('losers').innerHTML = by(q => q.changePct, 1).filter(q => q.changePct < 0).slice(0, 8).map(q => row(q, fmtPct(q.changePct), 'dn')).join('') || '<li class="muted">Belum ada saham yang turun.</li>';
  $('active').innerHTML = by(q => (q.price || 0) * (q.volume || 0), -1).slice(0, 8).map(q => row(q, fmtBig(q.price * q.volume, q.currency), cls(q.change))).join('');
  // heatmap
  $('heat').innerHTML = sectorsOf(M.uni).map(sec => {
    const items = ok.filter(q => INFO[q.symbol]?.sector === sec).sort((a, b) => (b.price * b.volume) - (a.price * a.volume));
    if (!items.length) return '';
    const avg = sum(items.map(q => q.changePct)) / items.length;
    return `<div class="hsec"><div class="hhead"><b>${esc(sec)}</b><span class="${cls(avg)}">${fmtPct(avg)}</span></div><div class="htiles">${items.map(q => {
      const k = Math.max(-1, Math.min(1, q.changePct / 4));
      const bg = k >= 0 ? `rgba(22,163,74,${0.15 + k * 0.75})` : `rgba(220,38,38,${0.15 - k * 0.75})`;
      return `<a class="tile" href="#${esc(q.symbol)}" data-open="${esc(q.symbol)}" style="background:${bg}" title="${esc(INFO[q.symbol]?.name || '')}"><b>${esc(short(q.symbol))}</b><span>${fmtPct(q.changePct)}</span></a>`;
    }).join('')}</div></div>`;
  }).join('');
  // global
  $('glob').innerHTML = M.global.map(([s, n]) => {
    const q = gmap[s];
    if (!q || q.error) return '';
    return `<a class="gcard" href="#${esc(s)}" data-open="${esc(s)}"><span class="muted small">${esc(n)}</span><b>${fmtNum(q.price, q.currency, q.price > 1000 ? 0 : 2)}</b><span class="${cls(q.change)}">${fmtPct(q.changePct)}</span></a>`;
  }).join('');
}
function drawIhsg(d, q) {
  if (!ihsgChart) {
    ihsgChart = LW.createChart($('cIhsg'), { ...chartOpts, timeScale: { ...chartOpts.timeScale, timeVisible: true, secondsVisible: false }, handleScroll: false, handleScale: false });
    ihsgSeries = ihsgChart.addAreaSeries({ lineWidth: 2, priceLineVisible: false });
  }
  const prev = q && q.prevClose != null ? q.prevClose : d.previousClose;
  const upDay = d.price >= prev;
  ihsgSeries.applyOptions({ lineColor: upDay ? '#22c55e' : '#f87171', topColor: upDay ? 'rgba(34,197,94,.3)' : 'rgba(248,113,113,.3)', bottomColor: 'rgba(0,0,0,0)' });
  const seen = new Set();
  ihsgSeries.setData(d.candles.map(c => ({ time: c.time + (d.gmtoffset || 0), value: c.close })).filter(p => !seen.has(p.time) && seen.add(p.time)));
  if (ihsgPrev) ihsgSeries.removePriceLine(ihsgPrev);
  if (prev) ihsgPrev = ihsgSeries.createPriceLine({ price: prev, color: '#9DB8AF', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: 'Tutup kemarin' });
  ihsgChart.timeScale().fitContent();
}

/* ======================= SCREENER ======================= */
const PRESETS = [
  ['semua', 'Semua saham', () => true],
  ['uptrend', 'Uptrend kuat (harga > MA50 > MA200)', r => r.ma50 && r.ma200 && r.price > r.ma50 && r.ma50 > r.ma200],
  ['golden', 'Golden cross baru (20 hari terakhir)', r => r.golden],
  ['high', 'Dekat harga tertinggi 52 minggu (≤ 5%)', r => r.dHigh != null && r.dHigh >= -5],
  ['vol', 'Lonjakan volume (≥ 2x rata-rata 20 hari)', r => r.volX >= 2],
  ['oversold', 'Jenuh jual (RSI < 30)', r => r.rsi != null && r.rsi < 30],
  ['overbought', 'Jenuh beli (RSI > 70)', r => r.rsi != null && r.rsi > 70],
  ['drop', 'Turun dalam (≥ 30% dari puncak 52 minggu)', r => r.dHigh != null && r.dHigh <= -30],
  ['downtrend', 'Downtrend (harga < MA50 < MA200)', r => r.ma50 && r.ma200 && r.price < r.ma50 && r.ma50 < r.ma200],
];
const COLS = [
  ['code', 'Kode'], ['sector', 'Sektor'], ['price', 'Harga', 1], ['d1', '1H', 1], ['m1', '1B', 1], ['m3', '3B', 1], ['ytd', 'YTD', 1],
  ['rsi', 'RSI', 1], ['trend', 'Tren'], ['dHigh', 'Vs puncak 52M', 1], ['volX', 'Vol/rata²', 1],
];
let scRows = null, scAt = 0, scSort = ['d1', -1], scLoading = false, scMk = null;
$('scPreset').innerHTML = PRESETS.map(p => `<option value="${p[0]}">${esc(p[1])}</option>`).join('');
const fillSectors = () => { $('scSector').innerHTML = '<option value="">Semua sektor</option>' + sectorsOf(mk().uni).map(s => `<option>${esc(s)}</option>`).join(''); };
fillSectors();
$('scPreset').value = store.get('scPreset', 'semua');
['scPreset', 'scSector', 'scText'].forEach(id => $(id).addEventListener('input', () => { if (id === 'scPreset') store.set('scPreset', $(id).value); renderScreener(); }));
$('scTable').addEventListener('click', e => {
  const th = e.target.closest('th[data-k]');
  if (th) { const k = th.dataset.k; scSort = [k, scSort[0] === k ? -scSort[1] : (k === 'code' || k === 'sector' || k === 'trend' ? 1 : -1)]; renderScreener(); return; }
  const tr = e.target.closest('tr[data-s]'); if (tr) G.open(tr.dataset.s);
});
function metrics(it) {
  const c = it.c, v = it.v, n = c.length, price = it.price ?? c[n - 1];
  const back = k => (n > k ? c[n - 1 - k] : null);
  const ma50a = Ind.sma(c, 50), ma200a = Ind.sma(c, 200);
  const ma50 = ma50a[n - 1], ma200 = ma200a[n - 1];
  let golden = false;
  for (let i = Math.max(1, n - 20); i < n; i++) if (ma50a[i - 1] != null && ma200a[i - 1] != null && ma50a[i - 1] <= ma200a[i - 1] && ma50a[i] > ma200a[i]) golden = true;
  const y = new Date().getFullYear();
  const yi = it.t.findIndex(t => new Date(t * 1000).getFullYear() === y);
  const ytdBase = yi > 0 ? c[yi - 1] : yi === 0 ? c[0] : null;
  const hi = Math.max(...c.slice(-252));
  const avgV = sum(v.slice(-21, -1)) / Math.max(1, v.slice(-21, -1).length);
  const trend = ma50 && ma200 ? (price > ma50 && ma50 > ma200 ? 'Naik' : price < ma50 && ma50 < ma200 ? 'Turun' : 'Campuran') : '—';
  return {
    s: it.symbol, code: short(it.symbol), name: INFO[it.symbol]?.name || it.name, sector: INFO[it.symbol]?.sector || '', price, cur: it.currency,
    d1: pct(price, back(1)), m1: pct(price, back(21)), m3: pct(price, back(63)), ytd: pct(price, ytdBase),
    rsi: Ind.rsi(c, 14)[n - 1], ma50, ma200, golden, trend, dHigh: pct(price, hi), volX: avgV ? v[n - 1] / avgV : null,
  };
}
async function loadScreener() {
  if (scLoading) return;
  const m = G.state.market;
  if (scRows && scMk === m && Date.now() - scAt < 300000) return renderScreener();
  scLoading = true; scRows = null; $('scTable').innerHTML = '';
  const uni = mk().uni;
  $('scInfo').textContent = 'Memuat data 1 tahun untuk ' + uni.length + ' saham…';
  const items = await bulk(uni, '1y', (d, t) => { $('scInfo').textContent = `Memuat data… ${d}/${t} saham`; });
  scRows = items.map(metrics); scAt = Date.now(); scLoading = false; scMk = m;
  if (m !== G.state.market) return loadScreener();
  renderScreener();
}
function renderScreener() {
  if (!scRows) return;
  const p = PRESETS.find(x => x[0] === $('scPreset').value) || PRESETS[0];
  const sec = $('scSector').value, q = $('scText').value.trim().toLowerCase();
  const [k, d] = scSort;
  const rows = scRows.filter(r => p[2](r) && (!sec || r.sector === sec) && (!q || r.code.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q)))
    .sort((a, b) => { const x = a[k], y = b[k]; if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? d * x.localeCompare(y) : d * (x - y); });
  $('scInfo').textContent = `${rows.length} dari ${scRows.length} saham cocok · data harian, diperbarui tiap 5 menit`;
  const pc = v => `<td class="n ${cls(v)}">${fmtPct(v)}</td>`;
  $('scTable').innerHTML = `<thead><tr>${COLS.map(c => `<th data-k="${c[0]}" class="${c[2] ? 'n' : ''}" aria-sort="${k === c[0] ? (d > 0 ? 'ascending' : 'descending') : 'none'}">${c[1]}${k === c[0] ? (d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr data-s="${esc(r.s)}" tabindex="0"><td><b>${esc(r.code)}</b><span class="nm">${esc(r.name)}</span></td><td class="sec">${esc(r.sector)}</td>
      <td class="n">${fmtNum(r.price, r.cur)}</td>${pc(r.d1)}${pc(r.m1)}${pc(r.m3)}${pc(r.ytd)}
      <td class="n ${r.rsi > 70 ? 'dn' : r.rsi < 30 ? 'up' : ''}">${fmtNum(r.rsi, '', 0)}</td>
      <td><span class="t ${r.trend === 'Naik' ? 'pos' : r.trend === 'Turun' ? 'neg' : 'neu'}">${r.trend}${r.golden ? ' ✦' : ''}</span></td>
      ${pc(r.dHigh)}<td class="n ${r.volX >= 2 ? 'up' : ''}">${r.volX == null ? '—' : fmtNum(r.volX, '', 1) + 'x'}</td></tr>`).join('') || `<tr><td colspan="${COLS.length}" class="muted">Tidak ada saham yang cocok dengan filter ini.</td></tr>`}</tbody>`;
}
$('scTable').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s) G.open(e.target.dataset.s); });

/* ======================= BANDINGKAN ======================= */
const CMP_COLORS = ['#E8A90C', '#3b82f6', '#22c55e', '#f472b6', '#a78bfa'];
const CMP_RANGES = [['3B', '3mo'], ['6B', '6mo'], ['1T', '1y'], ['2T', '2y'], ['5T', '5y']];
const cmpKey = () => 'cmp_' + G.state.market;
let cmpList = store.get(cmpKey(), store.get('cmp', mk().cmp)), cmpRange = store.get('cmpRange', '1y');
let cmpChart = null, cmpSeries = [];
$('cmpRanges').innerHTML = CMP_RANGES.map(([k, r]) => `<button type="button" data-r="${r}">${k}</button>`).join('');
$('cmpRanges').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { cmpRange = b.dataset.r; store.set('cmpRange', cmpRange); loadCmp(); } });
$('cmpForm').addEventListener('submit', e => {
  e.preventDefault();
  const s = normSym($('cmpIn').value); $('cmpIn').value = '';
  if (!s || cmpList.includes(s)) return;
  if (cmpList.length >= 5) return toast('Maksimal 5 saham. Hapus salah satu dulu.');
  cmpList.push(s); store.set(cmpKey(), cmpList); loadCmp();
});
$('cmpChips').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { cmpList = cmpList.filter(x => x !== b.dataset.rm); store.set(cmpKey(), cmpList); loadCmp(); } });
G.compareWith = s => { if (!cmpList.includes(s)) { cmpList = [s, ...cmpList].slice(0, 5); store.set(cmpKey(), cmpList); } location.hash = 'bandingkan'; };
async function loadCmp() {
  document.querySelectorAll('#cmpRanges button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === cmpRange));
  const label = s => s === '^JKSE' ? 'IHSG' : s === '^GSPC' ? 'S&P 500' : s === '^IXIC' ? 'Nasdaq' : short(s);
  $('cmpChips').innerHTML = cmpList.map((s, i) => `<span class="chip"><i style="background:${CMP_COLORS[i]}"></i>${esc(label(s))}<button type="button" data-rm="${esc(s)}" aria-label="Hapus ${esc(s)}">×</button></span>`).join('');
  if (!cmpChart) cmpChart = LW.createChart($('cCmp'), { ...chartOpts, rightPriceScale: { borderColor: '#1b4236', mode: 0 } });
  cmpSeries.forEach(s => cmpChart.removeSeries(s)); cmpSeries = [];
  if (!cmpList.length) { $('cmpTable').innerHTML = ''; return; }
  const items = await bulk(cmpList, cmpRange);
  const map = Object.fromEntries(items.map(i => [i.symbol, i]));
  const rows = [];
  cmpList.forEach((s, i) => {
    const it = map[s]; if (!it) { rows.push({ s, err: true }); return; }
    const c = it.c, b0 = c[0];
    const ser = cmpChart.addLineSeries({ color: CMP_COLORS[i], lineWidth: 2, priceLineVisible: false, title: label(s), priceFormat: { type: 'custom', formatter: v => fmtPct(v) } });
    const seen = new Set();
    ser.setData(it.t.map((t, k) => ({ time: t, value: (c[k] / b0 - 1) * 100 })).filter(p => !seen.has(p.time) && seen.add(p.time)));
    cmpSeries.push(ser);
    const r = []; for (let k = 1; k < c.length; k++) r.push((c[k] / c[k - 1] - 1) * 100);
    const per = cmpRange === '5y' ? 52 : 252;
    rows.push({ s, i, name: s === '^JKSE' ? 'Indeks Harga Saham Gabungan' : s === '^GSPC' ? 'Indeks S&P 500' : INFO[s]?.name || it.name, ret: pct(c[c.length - 1], b0),
      vol: Ind.volatility(c, per), mdd: maxDrawdown(c), best: Math.max(...r), worst: Math.min(...r) });
  });
  cmpChart.timeScale().fitContent();
  const unit = cmpRange === '5y' ? 'Minggu' : 'Hari';
  $('cmpTable').innerHTML = `<thead><tr><th>Saham</th><th class="n">Return</th><th class="n">Volatilitas/thn</th><th class="n">Penurunan terdalam</th><th class="n">${unit} terbaik</th><th class="n">${unit} terburuk</th></tr></thead><tbody>${
    rows.map(r => r.err ? `<tr><td colspan="6" class="muted">${esc(r.s)}: data tidak ditemukan. Untuk saham IDX di luar daftar, tambahkan .JK (mis. BUMI.JK).</td></tr>`
      : `<tr data-s="${esc(r.s)}"><td><i class="dot2" style="background:${CMP_COLORS[r.i]}"></i><b>${esc(label(r.s))}</b><span class="nm">${esc(r.name || '')}</span></td>
        <td class="n ${cls(r.ret)}">${fmtPct(r.ret)}</td><td class="n">${fmtNum(r.vol, '', 1)}%</td><td class="n dn">${fmtPct(r.mdd)}</td><td class="n up">${fmtPct(r.best)}</td><td class="n dn">${fmtPct(r.worst)}</td></tr>`).join('')}</tbody>`;
}
$('cmpTable').addEventListener('click', e => { const tr = e.target.closest('tr[data-s]'); if (tr) G.open(tr.dataset.s); });

/* ======================= PORTOFOLIO & ALERT ======================= */
let pf = store.get('pf', []), alerts = store.get('alerts', []), pfQuotes = {};
const PF_COLORS = ['#E8A90C', '#22c55e', '#3b82f6', '#f472b6', '#a78bfa', '#14b8a6', '#f97316', '#eab308', '#64748b'];
$('pfForm').addEventListener('submit', e => {
  e.preventDefault();
  const s = normSym($('pfSym').value), lot = num($('pfLot').value), avg = num($('pfAvg').value);
  if (!s || !lot || lot <= 0 || avg == null || avg < 0) return;
  const ex = pf.find(h => h.s === s);
  if (ex) { // gabungkan: harga rata-rata tertimbang
    const tot = ex.lot + lot; ex.avg = (ex.avg * ex.lot + avg * lot) / tot; ex.lot = tot;
    toast(`${short(s)} digabung: ${tot} lot, rata-rata ${fmtNum(ex.avg, 'IDR')}.`);
  } else pf.push({ s, lot, avg });
  store.set('pf', pf); e.target.reset(); refreshPf();
});
$('pfTable').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]');
  if (b) { pf = pf.filter(h => h.s !== b.dataset.rm); store.set('pf', pf); renderPf(); return; }
  const tr = e.target.closest('tr[data-s]'); if (tr && !e.target.closest('button')) G.open(tr.dataset.s);
});
$('alForm').addEventListener('submit', e => {
  e.preventDefault();
  const s = normSym($('alSym').value), px = num($('alPx').value);
  if (!s || px == null) return;
  alerts.push({ id: Date.now(), s, dir: $('alDir').value, px, on: true, hit: null });
  store.set('alerts', alerts); e.target.reset(); refreshPf();
});
$('alList').addEventListener('click', e => {
  const b = e.target.closest('[data-al]'); if (!b) return;
  const id = +b.dataset.al;
  if (b.dataset.act === 'rm') alerts = alerts.filter(a => a.id !== id);
  else { const a = alerts.find(x => x.id === id); if (a) { a.on = true; a.hit = null; } }
  store.set('alerts', alerts); renderAlerts();
});
$('notifBtn').addEventListener('click', async () => {
  if (!('Notification' in window)) return toast('Browser ini tidak mendukung notifikasi.');
  try { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Notifikasi browser aktif.' : 'Izin notifikasi tidak diberikan.'); } catch { toast('Notifikasi tidak bisa diaktifkan di sini.'); }
});
G.alertFor = (s, price) => { $('alSym').value = short(s); $('alPx').value = price ? Math.round(price) : ''; location.hash = 'portofolio'; setTimeout(() => $('alPx').focus(), 50); };
async function refreshPf() {
  const syms = [...new Set([...pf.map(h => h.s), ...alerts.filter(a => a.on || G.view === 'portofolio').map(a => a.s)])];
  if (syms.length) { const qs = await G.quotesFor(syms); qs.forEach(q => { pfQuotes[q.symbol] = q; }); }
  checkAlerts();
  if (G.view === 'portofolio') { renderPf(); renderAlerts(); }
}
function renderPf() {
  let tv = 0, tc = 0, td = 0;
  const rows = pf.map(h => {
    const q = pfQuotes[h.s] || {}, lotSize = h.s.endsWith('.JK') ? 100 : 100, sh = h.lot * lotSize;
    const price = q.price ?? null, val = price != null ? price * sh : null, cost = h.avg * sh;
    const pl = val != null ? val - cost : null, day = q.change != null ? q.change * sh : null;
    const cu = q.currency || (h.s.endsWith('.JK') ? 'IDR' : '');
    if (val != null && cu === 'IDR') { tv += val; tc += cost; td += day || 0; } // total hanya untuk aset rupiah
    return { h, q, price, val, cost, pl, day, cur: cu, idr: cu === 'IDR' };
  });
  const foreign = rows.filter(r => !r.idr).length;
  const tpl = tv - tc;
  $('pfSum').innerHTML = pf.length ? [
    ['Nilai portofolio', fmtRpFull(tv), ''], ['Modal', fmtRpFull(tc), ''],
    ['Untung/rugi', `${fmtRpFull(tpl)} <small>(${fmtPct(pct(tv, tc))})</small>`, cls(tpl)], ['Hari ini', fmtRpFull(td), cls(td)],
  ].map(([k, v, c]) => `<div class="card kpi"><span class="muted small">${k}</span><b class="${c}">${v}</b></div>`).join('') : '';
  $('pfTable').innerHTML = pf.length ? `<thead><tr><th>Kode</th><th class="n">Lot</th><th class="n">Harga rata²</th><th class="n">Harga terakhir</th><th class="n">Nilai</th><th class="n">Untung/rugi</th><th class="n">Hari ini</th><th class="n">Porsi</th><th></th></tr></thead><tbody>${
    rows.map(r => `<tr data-s="${esc(r.h.s)}"><td><b>${esc(short(r.h.s))}</b><span class="nm">${esc(INFO[r.h.s]?.name || r.q.name || '')}</span></td>
      <td class="n">${fmtNum(r.h.lot, '', 0)}</td><td class="n">${fmtNum(r.h.avg, r.cur)}</td><td class="n">${fmtNum(r.price, r.cur)}</td>
      <td class="n">${fmtMoney(r.val, r.cur)}</td><td class="n ${cls(r.pl)}">${fmtMoney(r.pl, r.cur)}<span class="nm">${fmtPct(pct(r.val, r.cost))}</span></td>
      <td class="n ${cls(r.day)}">${fmtMoney(r.day, r.cur)}</td><td class="n">${tv && r.idr && r.val != null ? fmtNum(r.val / tv * 100, '', 1) + '%' : '—'}</td>
      <td><button type="button" class="xbtn" data-rm="${esc(r.h.s)}" aria-label="Hapus ${esc(r.h.s)}">×</button></td></tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="muted">Belum ada kepemilikan. Tambahkan saham yang kamu punya lewat formulir di atas.</td></tr></tbody>';
  const al = rows.filter(r => r.val && r.idr);
  $('pfAlloc').innerHTML = (tv ? `<div class="abar">${al.map((r, i) => `<i style="flex:${r.val};background:${PF_COLORS[i % PF_COLORS.length]}" title="${esc(short(r.h.s))}"></i>`).join('')}</div>
    <div class="alab">${al.map((r, i) => `<span><i style="background:${PF_COLORS[i % PF_COLORS.length]}"></i>${esc(short(r.h.s))} ${fmtNum(r.val / tv * 100, '', 1)}%</span>`).join('')}</div>` : '')
    + (foreign ? `<p class="muted small">Total, porsi, dan grafik alokasi hanya menghitung saham dalam rupiah. ${foreign} saham dalam mata uang asing ditampilkan terpisah di tabel.</p>` : '');
}
function renderAlerts() {
  $('alList').innerHTML = alerts.length ? alerts.map(a => {
    const q = pfQuotes[a.s], cur = q?.currency || 'IDR';
    const dist = q?.price ? pct(a.px, q.price) : null;
    return `<li class="${a.on ? '' : 'hit'}"><b>${esc(short(a.s))}</b><span>${a.dir === 'above' ? 'naik ke ≥' : 'turun ke ≤'} ${fmtNum(a.px, cur)}</span>
      <span class="muted small">${a.on ? (q?.price ? `harga kini ${fmtNum(q.price, cur)} (${fmtPct(dist)} lagi)` : 'menunggu data') : 'tercapai ' + new Date(a.hit).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</span>
      <span class="acts">${a.on ? '' : `<button type="button" class="linkbtn" data-al="${a.id}" data-act="re">Aktifkan lagi</button>`}<button type="button" class="xbtn" data-al="${a.id}" data-act="rm" aria-label="Hapus alert">×</button></span></li>`;
  }).join('') : '<li class="muted">Belum ada alert.</li>';
}
function checkAlerts() {
  let changed = false;
  alerts.forEach(a => {
    const q = pfQuotes[a.s]; if (!a.on || !q || q.price == null) return;
    if ((a.dir === 'above' && q.price >= a.px) || (a.dir === 'below' && q.price <= a.px)) {
      a.on = false; a.hit = Date.now(); changed = true;
      const msg = `${short(a.s)} ${a.dir === 'above' ? 'naik ke' : 'turun ke'} ${fmtNum(q.price, q.currency)} (target ${fmtNum(a.px, q.currency)})`;
      toast('🔔 Alert: ' + msg);
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('GetStock alert', { body: msg, icon: '/static/img/logo.svg' }); } catch {}
    }
  });
  if (changed) { store.set('alerts', alerts); renderAlerts(); }
}

/* ======================= DETAIL SAHAM ======================= */
const profCache = {}, benchCache = {};
let cur = { sym: null, daily: null, prof: null, bench: null };
G.onStock = async (daily, view, keepView) => {
  const sym = daily.symbol;
  const first = sym !== cur.sym;
  cur.daily = daily;
  $('lotPx').placeholder = fmtNum(daily.price, '', daily.currency === 'IDR' ? 0 : 2);
  if (first) {
    cur = { sym, daily, prof: null, bench: null };
    $('lotPx').value = '';
    $('insight').innerHTML = '<li class="muted">Menyusun insight…</li>';
    $('fund').innerHTML = '<p class="muted">Memuat data fundamental…</p>';
    renderActions(daily);
    const bsym = daily.currency === 'IDR' ? '^JKSE' : daily.currency === 'USD' ? '^GSPC' : null;
    const [prof, bench] = await Promise.all([
      profCache[sym] !== undefined ? profCache[sym] : api(`${API}/profile?symbol=${encodeURIComponent(sym)}`).catch(() => null),
      !bsym || bsym === sym ? null : benchCache[bsym] || api(`${API}/chart?symbol=${encodeURIComponent(bsym)}&range=2y&interval=1d`).catch(() => null),
    ]);
    if (cur.sym !== sym) return;
    profCache[sym] = prof; if (bench) benchCache[bsym] = bench;
    cur.prof = prof; cur.bench = bench;
    renderFund(prof, daily);
  }
  if (!first && keepView) { calcLot(); return; }
  renderInsight(); renderLevels(daily); calcLot(); calcSim();
};
function renderActions(d) {
  let bar = document.getElementById('actBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'actBar'; bar.className = 'actbar'; document.querySelector('#v-saham .quote > div').appendChild(bar); }
  bar.innerHTML = `<button type="button" class="btn-s ghost2" id="aWatch">+ Watchlist</button><button type="button" class="btn-s ghost2" id="aCmp">Bandingkan</button><button type="button" class="btn-s ghost2" id="aAlert">🔔 Pasang alert</button>`;
  $('aWatch').onclick = () => { G.addWatch(d.symbol); toast(short(d.symbol) + ' ditambahkan ke watchlist.'); };
  $('aCmp').onclick = () => G.compareWith(d.symbol);
  $('aAlert').onclick = () => G.alertFor(d.symbol, cur.daily?.price);
}
function benchName() { const b = cur.bench; return b ? (b.symbol === '^JKSE' ? 'IHSG' : 'S&P 500') : null; }
function retDays(cs, days, price) {
  if (!cs.length) return null;
  const t = cs[cs.length - 1].time - days * 86400;
  const c = cs.find(x => x.time >= t);
  return c ? pct(price ?? cs[cs.length - 1].close, c.close) : null;
}
function renderInsight() {
  const d = cur.daily, cs = d.candles, c = cs.map(x => x.close), n = c.length, price = d.price ?? c[n - 1], p = cur.prof, cu = d.currency;
  const nm = short(d.symbol), out = [];
  const add = (tone, html) => out.push(`<li class="${tone}">${html}</li>`);
  if (n < 30) { $('insight').innerHTML = '<li class="muted">Data historis belum cukup untuk insight.</li>'; return; }
  // 1. kinerja vs pasar
  const r3 = retDays(cs, 91, price), bn = benchName();
  if (r3 != null) {
    const br = cur.bench ? retDays(cur.bench.candles, 91, cur.bench.price) : null;
    let t = `Dalam 3 bulan terakhir, ${esc(nm)} ${r3 >= 0 ? 'naik' : 'turun'} <b>${fmtPct(r3)}</b>`;
    if (br != null) t += r3 > br + 1 ? `, <b>lebih kuat</b> dari ${bn} (${fmtPct(br)}).` : r3 < br - 1 ? `, <b>tertinggal</b> dari ${bn} (${fmtPct(br)}).` : `, sejalan dengan ${bn} (${fmtPct(br)}).`;
    else t += '.';
    add(r3 >= 0 ? 'pos' : 'neg', t);
  }
  // 2. posisi 52 minggu
  const yr = c.slice(-252), hi = d.high52 ?? Math.max(...yr), lo = d.low52 ?? Math.min(...yr);
  const fh = pct(price, hi), fl = pct(price, lo);
  add(fh > -5 ? 'pos' : fh < -30 ? 'neg' : 'neu', fh > -1 ? `Harga sedang berada <b>di sekitar titik tertinggi 52 minggu</b> (${fmtNum(hi, cu)}).`
    : `Harga <b>${fmtPct(fh).replace('-', '').replace('−', '')} di bawah</b> titik tertinggi 52 minggu (${fmtNum(hi, cu)}) dan ${fmtPct(fl)} dari titik terendahnya (${fmtNum(lo, cu)}).`);
  // 3. tren
  const ma50 = Ind.sma(c, 50)[n - 1], ma200 = Ind.sma(c, 200)[n - 1];
  if (ma50 && ma200) {
    if (price > ma50 && ma50 > ma200) add('pos', 'Tren <b>naik</b>: harga di atas rata-rata 50 hari dan 200 hari. Pembeli masih dominan.');
    else if (price < ma50 && ma50 < ma200) add('neg', 'Tren <b>turun</b>: harga di bawah rata-rata 50 hari dan 200 hari. Tekanan jual masih terasa.');
    else if (price > ma200) add('neu', 'Tren jangka panjang masih naik (di atas rata-rata 200 hari), tapi jangka menengah sedang <b>melemah atau konsolidasi</b>.');
    else add('neu', 'Harga di bawah rata-rata 200 hari, tapi mulai <b>mencoba bangkit</b> dalam jangka menengah.');
  }
  // 4. risiko
  const sd = dailyStd(yr), vol = sd * Math.sqrt(252), mdd = maxDrawdown(yr);
  add(vol < 20 ? 'pos' : vol > 35 ? 'neg' : 'neu', `Rata-rata harga bergerak <b>±${fmtNum(sd, '', 1)}% per hari</b> (volatilitas ${vol < 20 ? 'rendah' : vol > 35 ? 'tinggi' : 'sedang'}). Penurunan terdalam dari puncak dalam setahun: <b>${fmtPct(mdd)}</b>.`);
  // 5. volume
  const v = cs.map(x => x.volume), avgV = sum(v.slice(-21, -1)) / 20, vx = avgV ? v[n - 1] / avgV : null;
  if (vx != null && vx >= 1.8) add('neu', `Volume transaksi terakhir <b>${fmtNum(vx, '', 1)}x rata-rata</b> 20 hari: ada minat besar. Perhatikan apakah harga ikut bergerak searah.`);
  else if (vx != null && vx <= 0.5) add('neu', `Volume transaksi terakhir hanya ${fmtNum(vx, '', 1)}x rata-rata 20 hari: pasar sedang sepi untuk saham ini.`);
  // 6. RSI
  const rsi = Ind.rsi(c, 14)[n - 1];
  if (rsi >= 70) add('neg', `RSI ${fmtNum(rsi, '', 0)}: harga sudah naik cepat (<b>jenuh beli</b>). Kenaikan bisa tertahan atau terkoreksi dulu.`);
  else if (rsi <= 30) add('pos', `RSI ${fmtNum(rsi, '', 0)}: harga sudah turun dalam (<b>jenuh jual</b>). Sering jadi area pantulan, tapi bukan jaminan.`);
  // 7. fundamental
  if (p) {
    if (p.pe != null && p.pe > 0) add('neu', `PER <b>${fmtNum(p.pe, '', 1)}x</b>: investor membayar ${fmtNum(p.pe, '', 1)} rupiah untuk setiap 1 rupiah laba tahunan.${p.pbv != null ? ` PBV ${fmtNum(p.pbv, '', 1)}x terhadap nilai buku.` : ''}`);
    else if (p.pe == null && p.eps != null && p.eps < 0) add('neg', 'Perusahaan masih <b>merugi</b> (EPS negatif), jadi PER tidak bisa dipakai untuk menilai harga.');
    if (p.roe != null) add(p.roe >= 0.15 ? 'pos' : p.roe < 0.05 ? 'neg' : 'neu', `ROE <b>${fmtNum(p.roe * 100, '', 1)}%</b>: laba yang dihasilkan dari modal sendiri ${p.roe >= 0.15 ? 'tergolong tinggi' : p.roe < 0.05 ? 'masih rendah' : 'tergolong wajar'}.`);
    if (p.dividendYield != null && p.dividendYield > 0) add('pos', `Dividend yield sekitar <b>${fmtNum(p.dividendYield * 100, '', 1)}% per tahun</b> dari harga sekarang (berdasarkan data dividen terakhir).`);
    if (p.der != null && p.der > 150 && p.sector !== 'Financial Services') add('neg', `Utang cukup besar: DER sekitar <b>${fmtNum(p.der / 100, '', 1)}x</b> modal.`);
    if (p.revenueGrowth != null) add(p.revenueGrowth >= 0 ? 'pos' : 'neg', `Pendapatan ${p.revenueGrowth >= 0 ? 'tumbuh' : 'turun'} <b>${fmtPct(p.revenueGrowth * 100)}</b> dibanding periode yang sama tahun lalu.`);
  }
  $('insight').innerHTML = out.join('') + '<li class="disc muted small">Insight dibuat otomatis dari data, bukan rekomendasi beli atau jual. Selalu sesuaikan dengan tujuan dan profil risikomu.</li>';
}
function renderFund(p, d) {
  if (!p) { $('fund').innerHTML = '<p class="muted">Data fundamental belum tersedia untuk saham ini. Grafik dan analisis teknikal tetap bisa dipakai.</p>'; return; }
  const cu = p.currency || d.currency, x = (v, m = 1, dg = 1, suf = '') => v == null ? '—' : fmtNum(v * m, '', dg) + suf;
  const rows = [
    ['Sektor', [p.sector, p.industry].filter(Boolean).join(' · ') || '—'],
    ['Kapitalisasi pasar', cu === 'IDR' ? fmtRp(p.marketCap) : fmtMoney(p.marketCap, cu)],
    ['PER (TTM)', x(p.pe, 1, 1, 'x')], ['PBV', x(p.pbv, 1, 2, 'x')], ['EPS (TTM)', p.eps == null ? '—' : fmtNum(p.eps, cu)],
    ['ROE', x(p.roe, 100, 1, '%')], ['ROA', x(p.roa, 100, 1, '%')], ['Margin laba bersih', x(p.npm, 100, 1, '%')],
    ['DER', p.der == null ? '—' : fmtNum(p.der / 100, '', 2) + 'x'], ['Dividend yield', x(p.dividendYield, 100, 2, '%')],
    ['Payout ratio', x(p.payoutRatio, 100, 0, '%')], ['Pertumbuhan pendapatan (YoY)', p.revenueGrowth == null ? '—' : fmtPct(p.revenueGrowth * 100)],
    ['Beta', x(p.beta, 1, 2)],
  ];
  $('fund').innerHTML = `<table class="stats">${rows.map(r => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</table>
    ${p.summary ? `<details class="about"><summary>Tentang perusahaan</summary><p>${esc(p.summary)}</p><p class="muted small">Teks dari Yahoo Finance (bahasa Inggris).${p.website ? ` Situs: ${esc(p.website)}` : ''}</p></details>` : ''}
    <p class="muted small">Sumber: Yahoo Finance, data 12 bulan terakhir (TTM). Diperbarui berkala.</p>`;
}
function renderLevels(d) {
  const cs = d.candles.slice(-126), price = d.price ?? cs[cs.length - 1].close, w = 5, hs = [], ls = [];
  for (let i = w; i < cs.length - w; i++) {
    const win = cs.slice(i - w, i + w + 1);
    if (cs[i].high === Math.max(...win.map(x => x.high))) hs.push(cs[i].high);
    if (cs[i].low === Math.min(...win.map(x => x.low))) ls.push(cs[i].low);
  }
  const cluster = (arr, dir) => {
    const out = [];
    arr.sort((a, b) => dir * (a - b)).forEach(v => { if (!out.some(o => Math.abs(o / v - 1) < 0.015)) out.push(v); });
    return out.slice(0, 2);
  };
  const res = cluster(hs.filter(v => v > price * 1.003), 1), sup = cluster(ls.filter(v => v < price * 0.997), -1);
  if (!res.length) res.push(Math.max(...cs.map(x => x.high)));
  const cu = d.currency;
  const line = (lab, v, k) => `<div class="lv ${k}"><span>${lab}</span><b>${fmtNum(v, cu)}</b><span class="muted">${k === 'now' ? '' : fmtPct(pct(v, price))}</span></div>`;
  $('levels').innerHTML = [...res.map((v, i) => [`Resistance ${i + 1}`, v, 'res']).reverse(), ['Harga sekarang', price, 'now'], ...sup.map((v, i) => [`Support ${i + 1}`, v, 'sup'])]
    .map(x => line(...x)).join('') || '<p class="muted">Belum cukup data.</p>';
}
function calcLot() {
  const d = cur.daily; if (!d) return;
  const idr = d.currency === 'IDR', lotSize = idr ? 100 : 1, unit = idr ? 'lot' : 'lembar';
  $('lotModalL').textContent = `Modal (${idr ? 'Rp' : d.currency})`;
  $('lotPxL').textContent = idr ? 'Harga per lembar' : `Harga per lembar (${d.currency})`;
  const modal = num($('lotModal').value) || 0, px = num($('lotPx').value) ?? d.price, fb = (num($('lotFeeB').value) || 0) / 100, fs = (num($('lotFeeS').value) || 0) / 100;
  if (!px) return;
  const lots = Math.floor(modal / (px * lotSize * (1 + fb))), cost = lots * lotSize * px, fee = cost * fb, rest = modal - cost - fee;
  const be = px * (1 + fb) / (1 - fs);
  const m = v => idr ? fmtRpFull(v) : fmtMoney(v, d.currency);
  $('lotOut').innerHTML = `<div class="big"><b>${fmtNum(lots, '', 0)} ${unit}</b>${idr ? `<span class="muted"> = ${fmtNum(lots * 100, '', 0)} lembar</span>` : ''}</div>
    <table class="stats"><tr><th>Nilai saham</th><td>${m(cost)}</td></tr><tr><th>Fee beli</th><td>${m(fee)}</td></tr><tr><th>Sisa modal</th><td>${m(rest)}</td></tr>
    <tr><th>Harga impas (setelah fee jual)</th><td>${fmtNum(be, d.currency, idr ? 0 : 2)} <span class="muted">(${fmtPct(pct(be, px))})</span></td></tr></table>`;
}
function calcSim() {
  const d = cur.daily; if (!d) return;
  const idr = d.currency === 'IDR';
  $('simAmtL').textContent = `Nominal (${idr ? 'Rp' : d.currency})`;
  const amt = num($('simAmt').value) || 0, days = +$('simPer').value, cs = d.candles, price = d.price ?? cs[cs.length - 1].close;
  const t0 = cs[cs.length - 1].time - days * 86400, i0 = cs.findIndex(c => c.time >= t0);
  if (i0 < 0) { $('simOut').innerHTML = '<p class="muted">Data belum cukup untuk periode ini.</p>'; return; }
  const p0 = cs[i0].close, val = amt / p0 * price, r = pct(price, p0);
  const win = cs.slice(i0).map(c => c.close), low = Math.min(...win) / p0 * amt;
  const br = cur.bench ? retDays(cur.bench.candles, days, cur.bench.price) : null;
  const m = v => idr ? fmtRpFull(v) : fmtMoney(v, d.currency);
  $('simOut').innerHTML = `<div class="big"><span class="muted small">Nilai sekarang</span><b class="${cls(r)}">${m(val)}</b><span class="${cls(r)}">${m(val - amt)} (${fmtPct(r)})</span></div>
    <table class="stats"><tr><th>Harga beli saat itu</th><td>${fmtNum(p0, d.currency)} <span class="muted">(${new Date(cs[i0].time * 1000).toLocaleDateString('id-ID', { dateStyle: 'medium' })})</span></td></tr>
    <tr><th>Nilai terendah selama periode</th><td>${m(low)}</td></tr>
    ${br != null ? `<tr><th>Jika beli ${benchName()} saja</th><td class="${cls(br)}">${m(amt * (1 + br / 100))} (${fmtPct(br)})</td></tr>` : ''}</table>`;
}
['lotModal', 'lotPx', 'lotFeeB', 'lotFeeS'].forEach(id => $(id).addEventListener('input', calcLot));
['simAmt', 'simPer'].forEach(id => $(id).addEventListener('input', calcSim));

/* ---------- ganti pasar ---------- */
G.onMarket = m => {
  fillUni(); fillSectors(); pasarAt = 0;
  cmpList = store.get(cmpKey(), mk().cmp);
  if (G.view === 'pasar') loadPasar(true);
  if (G.view === 'screener') loadScreener();
  if (G.view === 'bandingkan') loadCmp();
};

/* ---------- refresh berkala (dipanggil app.js tiap 15 detik) ---------- */
let tickN = 0;
G.tick = () => {
  tickN++;
  if (G.view === 'pasar') loadPasar(true);
  if (G.view === 'portofolio' || alerts.some(a => a.on) || (pf.length && tickN % 4 === 0)) refreshPf();
};

route();
refreshPf();
}
