/* GetStock – alat coret-coret di grafik: garis tren, garis tren diperpanjang, garis horizontal & vertikal,
   kotak, Fibonacci retracement, teks, dan penggaris (ukur). Semua gambar bisa diedit:
   klik untuk memilih, tarik titik ujung untuk mengubah, tarik badan gambar untuk memindahkan,
   lalu ubah warna, tebal, gaya garis, gandakan, atau hapus lewat panel kecil di atas gambar.
   Gambar disimpan per saham di browser (localStorage) dalam koordinat waktu + harga,
   jadi tetap di tempatnya saat interval atau zoom berubah. */
{
const G = window.GS;
const { fmtNum, fmtPct, store } = G;
const $ = id => document.getElementById(id);
const chart = G.chart, series = G.candle, ts = chart.timeScale();
const cv = $('dcanvas'), ctx = cv.getContext('2d'), pane = cv.parentElement, host = $('cMain'), txt = $('dtext'), ed = $('dedit');

const COLORS = ['#E8A90C', '#38bdf8', '#f472b6', '#22c55e', '#ef4444', '#a78bfa', '#ffffff'];
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const TOOLS = [
  ['cursor', 'Kursor: geser grafik, klik gambar untuk memilih & mengedit', I('<path d="M5 3l14 8-6 1.5L10 19z"/>')],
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
  ['color', 'Warna untuk gambar baru', ''],
  ['undo', 'Batalkan perubahan terakhir (Ctrl+Z)', I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>')],
  ['clear', 'Hapus semua gambar di saham ini', I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')],
];

let tool = 'cursor', color = store.get('dcolor', COLORS[0]), magnet = store.get('dmagnet', false);
let shapes = [], hist = [], sym = null, pending = null, measure = null, drag = null, clearArm = 0, bars = [], dirty = true, lastSig = '';
let sel = -1, edit = null, hover = null, editingText = -1;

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
  if (a === 'color') {
    color = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length]; store.set('dcolor', color);
    if (sel >= 0 && shapes[sel]) { snap(); shapes[sel].c = color; save(); renderEditor(); }
  }
  if (a === 'undo') undo();
  if (a === 'clear') {
    if (!shapes.length) return;
    if (Date.now() - clearArm < 3000) { snap(); shapes = []; select(-1); save(); clearArm = 0; toast('Semua gambar dihapus. Tekan Ctrl+Z untuk mengembalikan.'); }
    else { clearArm = Date.now(); toast('Klik sekali lagi untuk menghapus semua gambar.'); setTimeout(() => { clearArm = 0; renderTools(); }, 3000); }
  }
  renderTools(); dirty = true;
});
function setTool(t) { tool = t; pending = null; if (t !== 'measure') measure = null; if (t !== 'cursor') select(-1); hideText(); renderTools(); dirty = true; }
function toast(m) { const el = $('toast'); el.textContent = m; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3500); }

/* ---------- penyimpanan & riwayat (undo) ---------- */
const key = s => 'draw_' + s;
function load(s) { sym = s; shapes = store.get(key(s), []); hist = []; pending = null; measure = null; select(-1); dirty = true; }
function save() { store.set(key(sym), shapes); dirty = true; }
function snap() { hist.push(JSON.stringify(shapes)); if (hist.length > 80) hist.shift(); }
function undo() {
  if (!hist.length) return;
  shapes = JSON.parse(hist.pop());
  if (sel >= shapes.length) select(-1); else if (sel >= 0) renderEditor();
  save();
}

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
  if (price == null) return null;
  if (magnet && G.state.view && bars.length) {
    const i = Math.round(Math.max(0, Math.min(bars.length - 1, l))), c = G.state.view.cs[i];
    if (c) { price = [c.open, c.high, c.low, c.close].reduce((a, b) => Math.abs(b - price) < Math.abs(a - price) ? b : a); return { t: bars[i], p: price }; }
  }
  return { t: logicalToTime(l), p: price };
}
const shiftPt = (q, dl, dp) => ({ t: dl ? logicalToTime(timeToLogical(q.t) + dl) : q.t, p: q.p + dp });

/* ---------- render ---------- */
function size() {
  const r = host.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.round(r.width), h = Math.round(r.height);
  if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  return { w, h, dpr };
}
const plotW = () => cv.clientWidth - (chart.priceScale('right').width() || 0);
const fmtP = p => fmtNum(p, G.state.view?.d.currency);
function label(x, y, text, col, align = 'left') {
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 10;
  const lx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  ctx.fillStyle = 'rgba(6,32,26,.85)'; ctx.fillRect(lx, y - 9, w, 18);
  ctx.fillStyle = col; ctx.fillText(text, lx + 5, y + 4);
}
function rayEnd(x1, y1, x2, y2, W) {
  if (x2 === x1) return [x2, y2];
  const ex = x2 > x1 ? W : 0; return [ex, y1 + (y2 - y1) * (ex - x1) / (x2 - x1)];
}
// titik pegangan (handle) tiap gambar, dalam koordinat data
function handles(s) {
  if (s.type === 'hline' || s.type === 'vline' || s.type === 'text') return [['a', s.a]];
  if (s.type === 'rect') return [['a', s.a], ['b', s.b], ['ab', { t: s.a.t, p: s.b.p }], ['ba', { t: s.b.t, p: s.a.p }]];
  return [['a', s.a], ['b', s.b]];
}
function textWidth(s) { ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif'; return ctx.measureText(s.text || '').width + 12; }
function drawShape(s, W, idx = -1) {
  const selected = idx >= 0 && idx === sel, hov = idx >= 0 && hover && hover.i === idx;
  const c = s.c || COLORS[0], lw = (s.w || 2) * (selected || hov ? 1.3 : 1);
  ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = lw; ctx.setLineDash(s.d ? [8, 5] : []);
  const x1 = tx(s.a.t), y1 = py(s.a.p), x2 = s.b ? tx(s.b.t) : null, y2 = s.b ? py(s.b.p) : null;
  if (x1 == null || y1 == null) return;
  ctx.beginPath();
  switch (s.type) {
    case 'trend': case 'ray': {
      if (x2 == null || y2 == null) return;
      const [ex, ey] = s.type === 'ray' ? rayEnd(x1, y1, x2, y2, W) : [x2, y2];
      ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      if (!selected) { ctx.setLineDash([]); [[x1, y1], [x2, y2]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill(); }); }
      break;
    }
    case 'hline':
      ctx.moveTo(0, y1); ctx.lineTo(W, y1); ctx.stroke(); ctx.setLineDash([]); label(W - 4, y1, fmtP(s.a.p), c, 'right'); break;
    case 'vline':
      ctx.moveTo(x1, 0); ctx.lineTo(x1, cv.clientHeight); ctx.stroke(); break;
    case 'rect': {
      if (x2 == null || y2 == null) return;
      const L = Math.min(x1, x2), T = Math.min(y1, y2), RW = Math.abs(x2 - x1), RH = Math.abs(y2 - y1);
      ctx.globalAlpha = 0.14; ctx.fillRect(L, T, RW, RH); ctx.globalAlpha = 1; ctx.strokeRect(L, T, RW, RH); break;
    }
    case 'fib': {
      if (x2 == null) return;
      const L = Math.min(x1, x2), R = W;
      ctx.lineWidth = Math.max(1, lw - 0.6);
      FIB.forEach((lv, i) => {
        const p = s.b.p + (s.a.p - s.b.p) * lv, y = py(p); if (y == null) return;
        const next = FIB[i + 1] != null ? py(s.b.p + (s.a.p - s.b.p) * FIB[i + 1]) : null;
        if (next != null && lv < 1) { ctx.globalAlpha = 0.06 + (i % 2) * 0.05; ctx.fillRect(L, Math.min(y, next), R - L, Math.abs(next - y)); ctx.globalAlpha = 1; }
        ctx.beginPath(); ctx.setLineDash(s.d || (lv !== 0 && lv !== 1) ? [4, 3] : []); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
        label(L + 2, y - 10, `${lv} · ${fmtP(p)}`, c);
      });
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      break;
    }
    case 'text': {
      ctx.setLineDash([]);
      const w = textWidth(s);
      ctx.fillStyle = 'rgba(6,32,26,.8)'; ctx.fillRect(x1, y1 - 12, w, 22);
      ctx.fillStyle = c; ctx.fillRect(x1, y1 - 12, 3, 22); ctx.fillText(s.text, x1 + 7, y1 + 4);
      if (selected || hov) { ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.strokeRect(x1 - 1.5, y1 - 13.5, w + 3, 25); }
      break;
    }
  }
  if (selected) { // pegangan yang bisa ditarik
    ctx.setLineDash([]);
    handles(s).forEach(([k, p]) => {
      const x = tx(p.t), y = py(p.p); if (x == null || y == null) return;
      const big = hover && hover.i === idx && hover.part === k || edit && edit.part === k;
      ctx.beginPath(); ctx.arc(x, y, big ? 7 : 5.5, 0, 7); ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#fff' : '#06201a'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.stroke();
    });
  }
}
function drawMeasure(m) {
  const x1 = tx(m.a.t), y1 = py(m.a.p), x2 = tx(m.b.t), y2 = py(m.b.p);
  if ([x1, y1, x2, y2].some(v => v == null)) return;
  const up = m.b.p >= m.a.p, col = up ? '#22c55e' : '#ef4444';
  ctx.fillStyle = col; ctx.globalAlpha = 0.16; ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)); ctx.globalAlpha = 1;
  ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  const nb = Math.round(timeToLogical(m.b.t) - timeToLogical(m.a.t)), cur = G.state.view?.d.currency;
  const t = `${fmtPct((m.b.p / m.a.p - 1) * 100)} · ${up ? '+' : '−'}${fmtNum(Math.abs(m.b.p - m.a.p), cur)} · ${Math.abs(nb)} candle`;
  label((x1 + x2) / 2, Math.min(y1, y2) - 14, t, '#fff', 'center');
}
function render() {
  const { w, h, dpr } = size();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const W = plotW(), H = h - (ts.height() || 0);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  shapes.forEach((s, i) => drawShape(s, W, i));
  if (pending && pending.b) drawShape({ ...pending, c: color }, W);
  if (measure && measure.b) drawMeasure(measure);
  ctx.restore();
  placeEditor();
}
function loop() {
  if (G.view === 'saham' && bars.length) {
    const r = ts.getVisibleLogicalRange(), ref = G.state.view?.cs.at(-1)?.close;
    const sig = [r && r.from.toFixed(3), r && r.to.toFixed(3), host.clientWidth, host.clientHeight, ref != null && py(ref)?.toFixed(2), shapes.length].join('|');
    if (dirty || sig !== lastSig) { lastSig = sig; dirty = false; render(); }
  }
  requestAnimationFrame(loop);
}

/* ---------- deteksi gambar di bawah kursor ---------- */
const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function distSeg(px, py_, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py_ - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py_ - ay - t * dy);
}
// hasil: { i, part }, part = 'a' | 'b' | 'ab' | 'ba' (pegangan) atau 'body'
function hitTest(x, y, tol = 8) {
  const W = plotW();
  if (x < 0 || x > W || y < 0 || y > cv.clientHeight - (ts.height() || 0)) return null;
  if (sel >= 0 && shapes[sel]) for (const [k, p] of handles(shapes[sel])) {
    const hx = tx(p.t), hy = py(p.p);
    if (hx != null && hy != null && Math.hypot(x - hx, y - hy) <= tol + 3) return { i: sel, part: k };
  }
  const order = shapes.map((_, i) => i).reverse();
  if (sel >= 0) order.sort((a, b) => (b === sel) - (a === sel)); // yang terpilih didahulukan
  for (const i of order) {
    const s = shapes[i], x1 = tx(s.a.t), y1 = py(s.a.p), x2 = s.b ? tx(s.b.t) : null, y2 = s.b ? py(s.b.p) : null;
    if (x1 == null || y1 == null) continue;
    let d = Infinity;
    if (s.type === 'hline') d = Math.abs(y - y1);
    else if (s.type === 'vline') d = Math.abs(x - x1);
    else if (s.type === 'text') d = x >= x1 - 4 && x <= x1 + textWidth(s) + 4 && Math.abs(y - y1) < 14 ? 0 : Infinity;
    else if (x2 == null || y2 == null) continue;
    else if (s.type === 'rect') {
      const L = Math.min(x1, x2), R = Math.max(x1, x2), T = Math.min(y1, y2), B = Math.max(y1, y2);
      d = x >= L - tol && x <= R + tol && y >= T - tol && y <= B + tol ? 0 : Infinity;
    } else if (s.type === 'fib') {
      const L = Math.min(x1, x2), T = Math.min(y1, y2), B = Math.max(y1, y2);
      d = x >= L - tol && y >= T - tol && y <= B + tol ? 0 : Infinity;
    } else {
      const [ex, ey] = s.type === 'ray' ? rayEnd(x1, y1, x2, y2, W) : [x2, y2];
      d = distSeg(x, y, x1, y1, ex, ey);
    }
    if (d <= tol) return { i, part: 'body' };
  }
  return null;
}

/* ---------- memilih & panel edit ---------- */
function select(i) {
  sel = i;
  if (i < 0 || !shapes[i]) { sel = -1; ed.hidden = true; } else renderEditor();
  dirty = true;
}
function renderEditor() {
  const s = shapes[sel]; if (!s) { ed.hidden = true; return; }
  const W = s.w || 2, isText = s.type === 'text';
  ed.innerHTML = COLORS.map(c => `<button type="button" class="sw${(s.c || COLORS[0]) === c ? ' on' : ''}" data-c="${c}" style="--c:${c}" title="Warna" aria-label="Warna ${c}"></button>`).join('')
    + '<span class="sep"></span>'
    + (isText
      ? `<button type="button" data-txt title="Ubah teks (atau klik dua kali)" aria-label="Ubah teks">${I('<path d="M4 20h4L19 9l-4-4L4 16z"/>')}</button>`
      : `<button type="button" data-w title="Tebal garis (${W})" aria-label="Tebal garis ${W}">${I(`<path d="M4 12h16" stroke-width="${W + 0.4}"/>`)}<small>${W}</small></button>`
      + `<button type="button" data-d aria-pressed="${!!s.d}" title="Garis putus-putus" aria-label="Garis putus-putus">${I('<path d="M3 12h4M10 12h4M17 12h4"/>')}</button>`)
    + `<button type="button" data-dup title="Gandakan" aria-label="Gandakan">${I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 012-2h10"/>')}</button>`
    + `<button type="button" data-del class="del" title="Hapus (tombol Delete)" aria-label="Hapus gambar">${I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')}</button>`;
  ed.hidden = false; placeEditor();
}
function placeEditor() {
  if (ed.hidden || sel < 0 || !shapes[sel]) return;
  const s = shapes[sel], pts = handles(s).map(([, p]) => [tx(p.t), py(p.p)]).filter(([x, y]) => x != null && y != null);
  const W = plotW(), H = cv.clientHeight - (ts.height() || 0), ew = ed.offsetWidth || 260, eh = ed.offsetHeight || 38;
  let x = W / 2, y = 8;
  if (pts.length) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    if (s.type !== 'hline') x = (Math.min(...xs) + Math.max(...xs)) / 2;
    y = Math.min(...ys) - eh - 16;
    if (y < 4) y = Math.max(...ys) + 18;
  }
  x = Math.max(4, Math.min(W - ew - 4, x - ew / 2));
  y = Math.max(4, Math.min(H - eh - 4, y));
  ed.style.left = Math.round(x + cv.offsetLeft) + 'px'; ed.style.top = Math.round(y + cv.offsetTop) + 'px';
}
ed.addEventListener('pointerdown', e => e.stopPropagation());
ed.addEventListener('click', e => {
  const b = e.target.closest('button'), s = shapes[sel]; if (!b || !s) return;
  if (b.dataset.c) { snap(); s.c = b.dataset.c; color = b.dataset.c; store.set('dcolor', color); renderTools(); }
  else if (b.hasAttribute('data-w')) { snap(); s.w = ((s.w || 2) % 4) + 1; }
  else if (b.hasAttribute('data-d')) { snap(); s.d = !s.d; }
  else if (b.hasAttribute('data-txt')) { startTextEdit(sel); return; }
  else if (b.hasAttribute('data-dup')) {
    snap();
    const c = JSON.parse(JSON.stringify(s)), dp = (series.coordinateToPrice(0) - series.coordinateToPrice(24)) || 0;
    const dl = s.type === 'hline' ? 0 : 4, dv = s.type === 'vline' ? 0 : -dp;
    c.a = shiftPt(c.a, dl, dv); if (c.b) c.b = shiftPt(c.b, dl, dv);
    shapes.push(c); save(); select(shapes.length - 1); return;
  }
  else if (b.hasAttribute('data-del')) { removeSel(); return; }
  save(); renderEditor();
});
function hintOnce() { if (!store.get('dhint', false)) { store.set('dhint', true); toast('Tips: tarik titik bulat untuk mengubah garis, tarik badan garis untuk memindahkan. Klik garis kapan saja untuk mengedit.'); } }
function removeSel() { if (sel < 0) return; snap(); shapes.splice(sel, 1); select(-1); save(); toast('Gambar dihapus. Tekan Ctrl+Z untuk mengembalikan.'); }

/* ---------- mode kursor: pilih, tarik pegangan, pindahkan ----------
   Dipasang pada fase capture di panel grafik, jadi saat gambar diklik/ditarik grafik tidak ikut bergeser. */
const own = e => e.target.closest && e.target.closest('.dtools, .dedit, .dtext');
pane.addEventListener('pointerdown', e => {
  if (tool !== 'cursor' || e.button > 0 || own(e)) return;
  const { x, y } = pt(e);
  const h = hitTest(x, y, e.pointerType === 'touch' ? 14 : 8);
  if (!h) { if (sel >= 0) select(-1); return; }
  e.preventDefault(); e.stopPropagation();
  if (h.i !== sel) select(h.i);
  snap();
  edit = { i: h.i, part: h.part, x0: x, y0: y, l0: ts.coordinateToLogical(x), p0: series.coordinateToPrice(y), orig: JSON.parse(JSON.stringify(shapes[h.i])), moved: false };
  ed.classList.add('ghost');
  pane.classList.add('grabbing');
  try { pane.setPointerCapture(e.pointerId); } catch {}
  dirty = true;
}, true);
// selama menarik gambar, tahan event mouse/sentuh bawaan supaya grafik tidak ikut digeser
['mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend'].forEach(t => pane.addEventListener(t, e => {
  if (edit && !own(e)) { e.stopPropagation(); if (e.cancelable && t !== 'touchend' && t !== 'mouseup') e.preventDefault(); }
}, { capture: true, passive: false }));
pane.addEventListener('pointermove', e => {
  if (edit) {
    e.stopPropagation();
    const { x, y } = pt(e), s = shapes[edit.i], o = edit.orig;
    if (!s) return;
    if (!edit.moved && Math.hypot(x - edit.x0, y - edit.y0) < 3) return;
    edit.moved = true;
    if (edit.part === 'body') {
      const l = ts.coordinateToLogical(x), p = series.coordinateToPrice(y); if (l == null || p == null || edit.l0 == null) return;
      const dl = s.type === 'hline' ? 0 : l - edit.l0, dp = s.type === 'vline' ? 0 : p - edit.p0;
      s.a = shiftPt(o.a, dl, dp); if (o.b) s.b = shiftPt(o.b, dl, dp);
    } else {
      const q = fromXY(x, y); if (!q) return;
      if (edit.part === 'a') s.a = s.type === 'hline' ? { t: o.a.t, p: q.p } : s.type === 'vline' ? { t: q.t, p: o.a.p } : q;
      else if (edit.part === 'b') s.b = q;
      else if (edit.part === 'ab') { s.a = { t: q.t, p: o.a.p }; s.b = { t: o.b.t, p: q.p }; }
      else if (edit.part === 'ba') { s.b = { t: q.t, p: o.b.p }; s.a = { t: o.a.t, p: q.p }; }
    }
    dirty = true; return;
  }
  if (tool !== 'cursor' || e.pointerType === 'touch' || own(e)) return;
  const { x, y } = pt(e), h = hitTest(x, y);
  const was = hover && `${hover.i}:${hover.part}`, now = h && `${h.i}:${h.part}`;
  hover = h;
  pane.classList.toggle('hover-shape', !!h && h.part === 'body');
  pane.classList.toggle('hover-handle', !!h && h.part !== 'body');
  if (was !== now) dirty = true;
}, true);
function endEdit(e) {
  if (!edit) return;
  e.stopPropagation();
  if (edit.moved) save(); else hist.pop(); // klik saja (tanpa geser) tidak masuk riwayat
  try { pane.releasePointerCapture(e.pointerId); } catch {}
  edit = null; pane.classList.remove('grabbing'); ed.classList.remove('ghost'); dirty = true; renderEditor();
}
pane.addEventListener('pointerup', endEdit, true);
pane.addEventListener('pointercancel', endEdit, true);
pane.addEventListener('pointerleave', () => { if (hover && !edit) { hover = null; pane.classList.remove('hover-shape', 'hover-handle'); dirty = true; } });
pane.addEventListener('dblclick', e => {
  if (tool !== 'cursor' || own(e)) return;
  const { x, y } = pt(e), h = hitTest(x, y);
  if (h && shapes[h.i].type === 'text') { e.stopPropagation(); e.preventDefault(); startTextEdit(h.i); }
}, true);

/* ---------- membuat gambar baru (mode alat gambar) ---------- */
const TWO = ['trend', 'ray', 'rect', 'fib'];
cv.addEventListener('pointerdown', e => {
  if (tool === 'cursor') return;
  e.preventDefault(); e.stopPropagation();
  const { x, y } = pt(e), p = fromXY(x, y); if (!p) return;
  if (tool === 'eraser') { const h = hitTest(x, y, e.pointerType === 'touch' ? 14 : 8); if (h) { snap(); shapes.splice(h.i, 1); save(); } return; }
  if (tool === 'hline' || tool === 'vline') { snap(); shapes.push({ type: tool, a: p, c: color, w: 2 }); save(); setTool('cursor'); select(shapes.length - 1); hintOnce(); return; }
  if (tool === 'text') { showText(x, y, p); return; }
  if (tool === 'measure') { measure = { a: p, b: p }; drag = { x, y }; cv.setPointerCapture(e.pointerId); dirty = true; return; }
  if (pending) { pending.b = p; commit(); return; }
  pending = { type: tool, a: p, b: p, w: 2 }; drag = { x, y }; cv.setPointerCapture(e.pointerId); dirty = true;
});
cv.addEventListener('pointermove', e => {
  if (tool === 'cursor') return;
  const { x, y } = pt(e), p = fromXY(x, y); if (!p) return;
  if (measure && drag) { measure.b = p; dirty = true; }
  if (pending) { pending.b = p; dirty = true; }
  if (tool === 'eraser') cv.style.cursor = hitTest(x, y) ? 'pointer' : 'not-allowed';
});
cv.addEventListener('pointerup', e => {
  if (!drag) return;
  const { x, y } = pt(e), moved = Math.hypot(x - drag.x, y - drag.y) > 6;
  drag = null;
  if (tool === 'measure') return; // hasil ukur tetap terlihat sampai klik berikutnya
  if (pending && moved) commit(); // tarik-lepas; kalau hanya klik, tunggu klik kedua
});
function commit() {
  if (!pending || !pending.b || !TWO.includes(pending.type)) return;
  snap();
  shapes.push({ type: pending.type, a: pending.a, b: pending.b, c: color, w: 2 });
  pending = null; save(); setTool('cursor'); select(shapes.length - 1); hintOnce();
}

/* ---------- teks ---------- */
function showText(x, y, p, value = '') {
  txt.hidden = false; txt.value = value;
  txt.style.left = (x + cv.offsetLeft) + 'px'; txt.style.top = (y - 16) + 'px';
  txt.dataset.t = p.t; txt.dataset.p = p.p;
  setTimeout(() => { txt.focus(); txt.select(); }, 0);
}
function startTextEdit(i) {
  const s = shapes[i]; if (!s) return;
  editingText = i; showText(tx(s.a.t), py(s.a.p), s.a, s.text);
}
function hideText() { txt.hidden = true; editingText = -1; }
txt.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    const v = txt.value.trim(), i = editingText;
    if (i >= 0 && shapes[i]) {
      if (v !== shapes[i].text) { snap(); if (v) shapes[i].text = v; else { shapes.splice(i, 1); select(-1); } save(); }
    } else if (v) { snap(); shapes.push({ type: 'text', a: { t: +txt.dataset.t, p: +txt.dataset.p }, text: v, c: color }); save(); setTool('cursor'); select(shapes.length - 1); }
    hideText(); if (tool !== 'cursor') setTool('cursor'); if (sel >= 0) renderEditor();
  }
  if (e.key === 'Escape') { hideText(); if (tool !== 'cursor') setTool('cursor'); }
});
txt.addEventListener('blur', () => setTimeout(hideText, 120));

/* ---------- keyboard ---------- */
document.addEventListener('keydown', e => {
  if (G.view !== 'saham' || /input|select|textarea/i.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'Escape') { select(-1); setTool('cursor'); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) { e.preventDefault(); removeSel(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if (sel >= 0 && e.key.startsWith('Arrow') && !e.altKey) { // geser halus gambar terpilih dengan tombol panah
    e.preventDefault();
    const s = shapes[sel], px = e.shiftKey ? 10 : 1, dp = (series.coordinateToPrice(0) - series.coordinateToPrice(px)) || 0;
    const dl = s.type === 'hline' ? 0 : ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0) * (e.shiftKey ? 5 : 1);
    const dv = s.type === 'vline' ? 0 : ({ ArrowUp: dp, ArrowDown: -dp }[e.key] || 0);
    if (!dl && !dv) return;
    snap(); s.a = shiftPt(s.a, dl, dv); if (s.b) s.b = shiftPt(s.b, dl, dv); save();
  }
  if (e.altKey && !e.ctrlKey) { // pintasan: Alt+T tren, Alt+H horizontal, Alt+V vertikal, Alt+F fibonacci, Alt+R kotak, Alt+M ukur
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
