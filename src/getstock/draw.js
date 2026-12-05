/* GetStock – alat coret-coret di grafik: garis tren, garis tren diperpanjang, garis horizontal & vertikal,
   kotak, Fibonacci retracement, teks, dan penggaris (ukur). Gambar disimpan per saham di browser (localStorage)
   dalam koordinat waktu + harga, jadi tetap di tempatnya saat interval atau zoom berubah. */
{
const G = window.GS;
const { fmtNum, fmtPct, store } = G;
const $ = id => document.getElementById(id);
const chart = G.chart, series = G.candle, ts = chart.timeScale();
const cv = $('dcanvas'), ctx = cv.getContext('2d'), pane = cv.parentElement, host = $('cMain'), txt = $('dtext');

const COLORS = ['#E8A90C', '#38bdf8', '#f472b6', '#22c55e', '#ef4444', '#ffffff'];
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const TOOLS = [
  ['cursor', 'Kursor (geser & zoom grafik)', I('<path d="M5 3l14 8-6 1.5L10 19z"/>')],
  ['trend', 'Garis tren', I('<path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.8"/><circle cx="20" cy="5" r="1.8"/>')],
  ['ray', 'Garis tren diperpanjang', I('<path d="M4 19L21 4"/><circle cx="4" cy="19" r="1.8"/><circle cx="11" cy="13" r="1.8"/>')],
  ['hline', 'Garis horizontal (support/resistance)', I('<path d="M2 12h20"/><circle cx="12" cy="12" r="1.8"/>')],
  ['vline', 'Garis vertikal', I('<path d="M12 2v20"/><circle cx="12" cy="12" r="1.8"/>')],
  ['rect', 'Kotak (area konsolidasi)', I('<rect x="4" y="6" width="16" height="12" rx="1"/>')],
  ['fib', 'Fibonacci retracement', I('<path d="M3 5h18M3 9.5h18M3 13h18M3 19h18" /><path d="M5 19L19 5" stroke-dasharray="2 2"/>')],
  ['text', 'Teks / catatan', I('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>')],
  ['measure', 'Ukur (persentase & jumlah candle)', I('<path d="M4 20L20 4M7 17l2 2M10 14l2 2M13 11l2 2M16 8l2 2"/>')],
  ['eraser', 'Penghapus (klik gambar untuk menghapus)', I('<path d="M16 3l5 5-11 11H5l-2-2z"/><path d="M9 9l6 6"/>')],
];
const ACTIONS = [
  ['magnet', 'Magnet: tempelkan titik ke harga O/H/L/C terdekat', I('<path d="M6 3v8a6 6 0 0012 0V3h-4v8a2 2 0 01-4 0V3z"/>')],
  ['color', 'Ganti warna', ''],
  ['undo', 'Batalkan gambar terakhir (Ctrl+Z)', I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>')],
  ['clear', 'Hapus semua gambar di saham ini', I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')],
];

let tool = 'cursor', color = store.get('dcolor', COLORS[0]), magnet = store.get('dmagnet', false);
let shapes = [], sym = null, pending = null, measure = null, drag = null, clearArm = 0, bars = [], dirty = true, lastSig = '';

/* ---------- toolbar ---------- */
function renderTools() {
  $('dtools').innerHTML = TOOLS.map(([k, t, ic]) => `<button type="button" data-tool="${k}" title="${t}" aria-label="${t}" aria-pressed="${tool === k}">${ic}</button>`).join('')
    + '<span class="sep"></span>' + ACTIONS.map(([k, t, ic]) => `<button type="button" data-act="${k}" title="${t}" aria-label="${t}"${k === 'magnet' ? ` aria-pressed="${magnet}"` : ''}${k === 'clear' && clearArm ? ' class="arm"' : ''}>${k === 'color' ? `<i class="cdot" style="background:${color}"></i>` : ic}</button>`).join('');
  pane.classList.toggle('drawing', tool !== 'cursor');
  cv.style.cursor = tool === 'eraser' ? 'not-allowed' : tool === 'cursor' ? '' : 'crosshair';
}
$('dtools').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tool) { setTool(b.dataset.tool); return; }
  const a = b.dataset.act;
  if (a === 'magnet') { magnet = !magnet; store.set('dmagnet', magnet); toast(magnet ? 'Magnet aktif: titik menempel ke harga candle terdekat.' : 'Magnet nonaktif.'); }
  if (a === 'color') { color = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length]; store.set('dcolor', color); }
  if (a === 'undo') undo();
  if (a === 'clear') {
    if (!shapes.length) return;
    if (Date.now() - clearArm < 3000) { shapes = []; save(); clearArm = 0; toast('Semua gambar dihapus.'); }
    else { clearArm = Date.now(); toast('Klik sekali lagi untuk menghapus semua gambar.'); setTimeout(() => { clearArm = 0; renderTools(); }, 3000); }
  }
  renderTools(); dirty = true;
});
function setTool(t) { tool = t; pending = null; if (t !== 'measure') measure = null; hideText(); renderTools(); dirty = true; }
function toast(m) { const el = $('toast'); el.textContent = m; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3500); }

/* ---------- penyimpanan ---------- */
const key = s => 'draw_' + s;
function load(s) { sym = s; shapes = store.get(key(s), []); pending = null; measure = null; dirty = true; }
function save() { store.set(key(sym), shapes); dirty = true; }
function undo() { if (shapes.length) { shapes.pop(); save(); } }

/* ---------- konversi waktu/harga <-> piksel ---------- */
function step() { // jarak waktu khas antar-candle (abaikan jeda malam/akhir pekan)
  let m = Infinity;
  for (let i = Math.max(1, bars.length - 30); i < bars.length; i++) m = Math.min(m, bars[i] - bars[i - 1]);
  return isFinite(m) && m > 0 ? m : 86400;
}
function timeToLogical(t) {
  const n = bars.length; if (!n) return null;
  if (t <= bars[0]) return (t - bars[0]) / step();
  if (t >= bars[n - 1]) return n - 1 + (t - bars[n - 1]) / step();
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (bars[mid] <= t) lo = mid; else hi = mid; }
  return lo + (t - bars[lo]) / (bars[hi] - bars[lo]);
}
function logicalToTime(l) {
  const n = bars.length; if (!n) return null;
  if (l <= 0) return bars[0] + l * step();
  if (l >= n - 1) return bars[n - 1] + (l - (n - 1)) * step();
  const i = Math.floor(l); return bars[i] + (l - i) * (bars[i + 1] - bars[i]);
}
const tx = t => { const l = timeToLogical(t); return l == null ? null : ts.logicalToCoordinate(l); };
const py = p => series.priceToCoordinate(p);
function fromXY(x, y) {
  const l = ts.coordinateToLogical(x); if (l == null) return null;
  let price = series.coordinateToPrice(y);
  if (magnet && G.state.view) {
    const c = G.state.view.cs[Math.round(Math.max(0, Math.min(bars.length - 1, l)))];
    if (c) price = [c.open, c.high, c.low, c.close].reduce((a, b) => Math.abs(b - price) < Math.abs(a - price) ? b : a);
  }
  return { t: magnet ? bars[Math.round(Math.max(0, Math.min(bars.length - 1, l)))] ?? logicalToTime(l) : logicalToTime(l), p: price };
}

/* ---------- render ---------- */
function size() {
  const r = host.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.round(r.width), h = Math.round(r.height);
  if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  return { w, h, dpr };
}
const fmtP = p => fmtNum(p, G.state.view?.d.currency);
function label(x, y, text, col, align = 'left') {
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 10;
  const lx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  ctx.fillStyle = 'rgba(6,32,26,.85)'; ctx.fillRect(lx, y - 9, w, 18);
  ctx.fillStyle = col; ctx.fillText(text, lx + 5, y + 4);
}
function drawShape(s, W) {
  const c = s.c || COLORS[0];
  ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 1.6; ctx.setLineDash([]);
  const x1 = tx(s.a.t), y1 = py(s.a.p), x2 = s.b ? tx(s.b.t) : null, y2 = s.b ? py(s.b.p) : null;
  if (x1 == null || y1 == null) return;
  ctx.beginPath();
  switch (s.type) {
    case 'trend': case 'ray': {
      if (x2 == null || y2 == null) return;
      let ex = x2, ey = y2;
      if (s.type === 'ray' && x2 !== x1) { ex = x2 > x1 ? W : 0; ey = y1 + (y2 - y1) * (ex - x1) / (x2 - x1); }
      ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      [[x1, y1], [x2, y2]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); });
      break;
    }
    case 'hline':
      ctx.moveTo(0, y1); ctx.lineTo(W, y1); ctx.stroke(); label(W - 4, y1, fmtP(s.a.p), c, 'right'); break;
    case 'vline':
      ctx.moveTo(x1, 0); ctx.lineTo(x1, cv.height); ctx.stroke(); break;
    case 'rect': {
      if (x2 == null || y2 == null) return;
      ctx.globalAlpha = 0.14; ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.globalAlpha = 1; ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)); break;
    }
    case 'fib': {
      if (x2 == null) return;
      const L = Math.min(x1, x2), R = W;
      FIB.forEach((lv, i) => {
        const p = s.b.p + (s.a.p - s.b.p) * lv, y = py(p); if (y == null) return;
        const next = FIB[i + 1] != null ? py(s.b.p + (s.a.p - s.b.p) * FIB[i + 1]) : null;
        if (next != null && lv < 1) { ctx.globalAlpha = 0.06 + (i % 2) * 0.05; ctx.fillRect(L, Math.min(y, next), R - L, Math.abs(next - y)); ctx.globalAlpha = 1; }
        ctx.beginPath(); ctx.setLineDash(lv === 0 || lv === 1 ? [] : [4, 3]); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
        label(L + 2, y - 10, `${lv} · ${fmtP(p)}`, c);
      });
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      break;
    }
    case 'text':
      ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(6,32,26,.8)'; const w = ctx.measureText(s.text).width + 12; ctx.fillRect(x1, y1 - 12, w, 22);
      ctx.fillStyle = c; ctx.fillRect(x1, y1 - 12, 3, 22); ctx.fillText(s.text, x1 + 7, y1 + 4); break;
  }
}
function drawMeasure(m) {
  const x1 = tx(m.a.t), y1 = py(m.a.p), x2 = tx(m.b.t), y2 = py(m.b.p);
  if ([x1, y1, x2, y2].some(v => v == null)) return;
  const up = m.b.p >= m.a.p, col = up ? '#22c55e' : '#ef4444';
  ctx.fillStyle = col; ctx.globalAlpha = 0.16; ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)); ctx.globalAlpha = 1;
  ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  const nb = Math.round(timeToLogical(m.b.t) - timeToLogical(m.a.t)), cur = G.state.view?.d.currency;
  const t = `${fmtPct((m.b.p / m.a.p - 1) * 100)} · ${m.b.p >= m.a.p ? '+' : '−'}${fmtNum(Math.abs(m.b.p - m.a.p), cur)} · ${Math.abs(nb)} candle`;
  label((x1 + x2) / 2, Math.min(y1, y2) - 14, t, '#fff', 'center');
}
function render() {
  const { w, h, dpr } = size();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const W = w - (chart.priceScale('right').width() || 0), H = h - (ts.height() || 0);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  shapes.forEach(s => drawShape(s, W));
  if (pending && pending.b) drawShape({ ...pending, c: color }, W);
  if (measure && measure.b) drawMeasure(measure);
  ctx.restore();
}
function loop() {
  if (G.view === 'saham' && bars.length) {
    const r = ts.getVisibleLogicalRange(), ref = G.state.view?.cs.at(-1)?.close;
    const sig = [r && r.from.toFixed(3), r && r.to.toFixed(3), host.clientWidth, host.clientHeight, ref != null && py(ref)?.toFixed(2), shapes.length].join('|');
    if (dirty || sig !== lastSig) { lastSig = sig; dirty = false; render(); }
  }
  requestAnimationFrame(loop);
}

/* ---------- interaksi ---------- */
const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const TWO = ['trend', 'ray', 'rect', 'fib', 'measure'];
function distSeg(px, py_, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py_ - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py_ - ay - t * dy);
}
function hit(x, y) {
  const W = cv.clientWidth - (chart.priceScale('right').width() || 0);
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i], x1 = tx(s.a.t), y1 = py(s.a.p), x2 = s.b ? tx(s.b.t) : null, y2 = s.b ? py(s.b.p) : null;
    let d = Infinity;
    if (s.type === 'hline') d = Math.abs(y - y1);
    else if (s.type === 'vline') d = Math.abs(x - x1);
    else if (s.type === 'text') d = x >= x1 - 4 && x <= x1 + 160 && Math.abs(y - y1) < 14 ? 0 : Infinity;
    else if (s.type === 'rect' || s.type === 'fib') {
      const L = Math.min(x1, x2), R = s.type === 'fib' ? W : Math.max(x1, x2), T = Math.min(y1, y2), B = Math.max(y1, y2);
      d = x >= L - 6 && x <= R + 6 && y >= T - 6 && y <= B + 6 ? 0 : Infinity;
    } else if (x2 != null) {
      let ex = x2, ey = y2;
      if (s.type === 'ray' && x2 !== x1) { ex = x2 > x1 ? W : 0; ey = y1 + (y2 - y1) * (ex - x1) / (x2 - x1); }
      d = distSeg(x, y, x1, y1, ex, ey);
    }
    if (d < 8) return i;
  }
  return -1;
}
cv.addEventListener('pointerdown', e => {
  if (tool === 'cursor') return;
  e.preventDefault();
  const { x, y } = pt(e), p = fromXY(x, y); if (!p) return;
  if (tool === 'eraser') { const i = hit(x, y); if (i >= 0) { shapes.splice(i, 1); save(); } return; }
  if (tool === 'hline' || tool === 'vline') { shapes.push({ type: tool, a: p, c: color }); save(); setTool('cursor'); return; }
  if (tool === 'text') { showText(x, y, p); return; }
  if (tool === 'measure') { measure = { a: p, b: p }; drag = { x, y }; cv.setPointerCapture(e.pointerId); dirty = true; return; }
  if (pending) { pending.b = p; commit(); return; }
  pending = { type: tool, a: p, b: p }; drag = { x, y }; cv.setPointerCapture(e.pointerId); dirty = true;
});
cv.addEventListener('pointermove', e => {
  if (tool === 'cursor') return;
  const { x, y } = pt(e), p = fromXY(x, y); if (!p) return;
  if (measure && drag) { measure.b = p; dirty = true; }
  if (pending) { pending.b = p; dirty = true; }
  if (tool === 'eraser') cv.style.cursor = hit(x, y) >= 0 ? 'pointer' : 'not-allowed';
});
cv.addEventListener('pointerup', e => {
  if (!drag) return;
  const { x, y } = pt(e), moved = Math.hypot(x - drag.x, y - drag.y) > 6;
  drag = null;
  if (tool === 'measure') return; // hasil ukur tetap terlihat sampai klik berikutnya
  if (pending && moved) commit(); // tarik-lepas; kalau hanya klik, tunggu klik kedua
});
function commit() {
  if (!pending || !pending.b) return;
  shapes.push({ type: pending.type, a: pending.a, b: pending.b, c: color });
  pending = null; save(); setTool('cursor');
}
function showText(x, y, p) {
  txt.hidden = false; txt.value = ''; txt.style.left = (x + cv.offsetLeft) + 'px'; txt.style.top = (y - 16) + 'px'; txt.dataset.t = p.t; txt.dataset.p = p.p;
  setTimeout(() => txt.focus(), 0);
}
function hideText() { txt.hidden = true; }
txt.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const v = txt.value.trim();
    if (v) { shapes.push({ type: 'text', a: { t: +txt.dataset.t, p: +txt.dataset.p }, text: v, c: color }); save(); }
    hideText(); setTool('cursor');
  }
  if (e.key === 'Escape') { hideText(); setTool('cursor'); }
});
txt.addEventListener('blur', () => setTimeout(hideText, 100));
document.addEventListener('keydown', e => {
  if (G.view !== 'saham' || /input|select|textarea/i.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'Escape') { setTool('cursor'); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if (e.altKey && !e.ctrlKey) { // pintasan: Alt+T tren, Alt+H horizontal, Alt+F fibonacci, Alt+R kotak
    const m = { t: 'trend', h: 'hline', v: 'vline', f: 'fib', r: 'rect', m: 'measure' }[e.key.toLowerCase()];
    if (m) { e.preventDefault(); setTool(m); }
  }
});

/* ---------- hubungan dengan app.js ---------- */
G.onChart = (cs, d) => {
  bars = cs.map(c => c.time);
  if (d.symbol !== sym) load(d.symbol);
  dirty = true;
};
new ResizeObserver(() => { dirty = true; }).observe(host);
renderTools();
requestAnimationFrame(loop);
}
