/* GetStock – riwayat transaksi portofolio (menu Portofolio & alert, kartu "Riwayat transaksi").
   Rumus ada di transaksi.js (window.Ledger). Transaksi disimpan di kunci 'tx' (tersinkron ke akun lewat akun.js).
   Kepemilikan 'pf' untuk kode yang punya transaksi dihitung ulang dari riwayat, jadi tabel Kepemilikan, analisis risiko,
   dan halaman Akun tetap memakai 'pf' seperti sebelumnya. Kode tanpa transaksi (data lama) tidak diubah. */
{
const G = window.GS, L = window.Ledger;
const { store, esc, fmtNum, cls } = G;
const $ = id => document.getElementById(id);
const short = s => String(s).replace(/\.JK$/, '');
const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // tanggal WIB
const rp = v => v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + 'Rp' + Math.round(Math.abs(v)).toLocaleString('id-ID');
const fmtD = d => new Date(d + 'T00:00:00+07:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const KIND = { beli: 'Beli', jual: 'Jual', dividen: 'Dividen' };
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 7000); }
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };

const getTx = () => { const t = store.get('tx', []); return Array.isArray(t) ? t : []; };
const getPf = () => { const p = store.get('pf', []); return Array.isArray(p) ? p : []; };
const fire = key => window.dispatchEvent(new StorageEvent('storage', { key })); // beri tahu menu lain (Kepemilikan, risiko, Akun)

// simpan riwayat + kepemilikan turunan sekaligus
function save(tx, pf) {
  store.set('tx', tx); store.set('pf', L.toPf(pf, tx));
  fire('tx'); fire('pf');
}
const why = r => r.div ? `Belum ada pembelian ${short(r.t.s)} sebelum ${fmtD(r.t.d)}, jadi dividen tidak bisa dicatat.`
  : `Jual ${fmtNum(r.t.lot, '', 0)} lot ${short(r.t.s)} pada ${fmtD(r.t.d)} melebihi kepemilikan saat itu (${fmtNum(r.held, '', 0)} lot).`;

G.ledger = {
  list: getTx,
  has: s => getTx().some(t => t.s === s),
  // tambah satu transaksi. Kepemilikan lama tanpa riwayat diubah dulu jadi transaksi beli pembuka.
  add(t) {
    const pf = getPf(), tx = getTx().slice();
    const old = pf.find(h => h.s === t.s);
    if (old && !tx.some(x => x.s === t.s) && old.lot > 0)
      tx.push({ id: Date.now() - 1, s: old.s, k: 'beli', d: old.d && old.d <= today() ? old.d : today(), lot: old.lot, px: old.avg || 0, fee: 0, open: true });
    tx.push({ ...t, id: Date.now() });
    const c = L.check([], tx);
    if (!c.ok) return { ok: false, msg: why(c) };
    save(tx, pf);
    return { ok: true };
  },
  // simpan banyak transaksi sekaligus (impor CSV, impor-ui.js). tx = riwayat lengkap baru. Ditolak bila ada jual melebihi kepemilikan.
  replace(tx) {
    const c = L.check([], tx);
    if (!c.ok) return { ok: false, msg: why(c) };
    save(tx, getPf());
    return { ok: true };
  },
  // hapus semua transaksi satu kode (tombol × di tabel Kepemilikan). false = dibatalkan pengguna.
  removeSym(s) {
    const tx = getTx(), n = tx.filter(t => t.s === s).length;
    if (!n) return true;
    if (!confirm(`Hapus ${short(s)} beserta ${n} transaksinya dari riwayat? Untung terealisasi dan dividen ${short(s)} ikut terhapus.`)) return false;
    store.set('tx', tx.filter(t => t.s !== s)); fire('tx');
    return true;
  },
};

/* ---------- formulir ---------- */
const form = $('txForm');
function kindUi() {
  const div = $('txK').value === 'dividen';
  form.querySelectorAll('.tx-trade').forEach(l => { l.hidden = div; l.querySelector('input').required = !div && !l.classList.contains('tx-fee'); });
  form.querySelector('.tx-amt').hidden = !div; $('txAmt').required = div;
}
$('txK').addEventListener('change', kindUi);
$('txDate').max = today();
kindUi();
form.addEventListener('submit', e => {
  e.preventDefault();
  const s = G.pfSym($('txSym').value), k = $('txK').value;
  const d = $('txDate').value && $('txDate').value <= today() ? $('txDate').value : today();
  if (!s) return;
  let t;
  if (k === 'dividen') {
    const amt = num($('txAmt').value);
    if (!amt || amt <= 0) return toast('Isi jumlah dividen yang diterima.');
    t = { s, k, d, amt };
  } else {
    const lot = num($('txLot').value), px = num($('txPx').value), fee = num($('txFee').value) || 0;
    if (!lot || lot <= 0 || px == null || px < 0 || fee < 0) return toast('Isi lot dan harga dengan benar.');
    t = { s, k, d, lot, px, fee };
  }
  const r = G.ledger.add(t);
  if (!r.ok) return toast(r.msg);
  toast(`${KIND[k]} ${short(s)} dicatat.`);
  const keep = k; form.reset(); $('txK').value = keep; kindUi();
});

/* ---------- daftar & ringkasan ---------- */
let showAll = false;
function render() {
  if (!$('txTable')) return;
  const evs = L.events(getPf(), getTx(), today());
  const own = evs.filter(t => !t.legacy);
  const { tot, real } = L.replay(evs);
  const net = tot.realized + tot.div - tot.fee;
  $('txSum').innerHTML = own.length ? [
    ['Untung/rugi terealisasi', rp(tot.realized), cls(tot.realized)], ['Dividen diterima', rp(tot.div), tot.div ? 'up' : ''],
    ['Fee & pajak', rp(-tot.fee), tot.fee ? 'dn' : ''], ['Hasil bersih terealisasi', rp(net), cls(net)],
  ].map(([k, v, c]) => `<div class="card kpi"><span class="muted small">${k}</span><b class="${c}">${v}</b></div>`).join('') : '';
  const rows = own.slice().reverse(), lim = showAll ? rows : rows.slice(0, 20);
  $('txTable').innerHTML = own.length ? `<thead><tr><th>Tanggal</th><th>Jenis</th><th>Kode</th><th class="n">Lot</th><th class="n">Harga</th><th class="n">Nilai</th><th class="n">Fee</th><th class="n">Terealisasi</th><th></th></tr></thead><tbody>${
    lim.map(t => {
      const val = t.k === 'dividen' ? t.amt : t.lot * 100 * t.px, r = real[t.id];
      return `<tr><td>${fmtD(t.d)}</td><td><span class="tx-k tx-${t.k}">${KIND[t.k]}</span>${t.open ? '<span class="nm">saldo awal</span>' : ''}</td><td><b>${esc(short(t.s))}</b></td>
        <td class="n">${t.k === 'dividen' ? '—' : fmtNum(t.lot, '', 0)}</td><td class="n">${t.k === 'dividen' ? '—' : fmtNum(t.px, 'IDR')}</td>
        <td class="n">${rp(val)}</td><td class="n">${t.fee ? rp(t.fee) : '—'}</td>
        <td class="n ${t.k === 'jual' ? cls(r) : t.k === 'dividen' ? 'up' : ''}">${t.k === 'jual' ? rp(r) : t.k === 'dividen' ? rp(t.amt) : '—'}</td>
        <td><button type="button" class="xbtn" data-tx="${esc(String(t.id))}" aria-label="Hapus transaksi ${esc(KIND[t.k])} ${esc(short(t.s))} ${esc(t.d)}">×</button></td></tr>`;
    }).join('')}</tbody>`
    : `<tbody><tr><td class="muted">Belum ada transaksi. Catat beli, jual, atau dividen lewat formulir di atas. Kepemilikan yang sudah ada otomatis jadi saldo awal saat kamu mencatat transaksi pertama untuk kode itu.</td></tr></tbody>`;
  $('txMore').hidden = rows.length <= 20;
  $('txMore').textContent = showAll ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${rows.length})`;
}
$('txMore').addEventListener('click', () => { showAll = !showAll; render(); });
$('txTable').addEventListener('click', e => {
  const b = e.target.closest('[data-tx]'); if (!b) return;
  const tx = getTx(), t = tx.find(x => String(x.id) === b.dataset.tx); if (!t) return;
  const rest = tx.filter(x => x !== t), c = L.check([], rest);
  if (!c.ok) return toast(`Tidak bisa dihapus: ${why(c)} Hapus transaksi jual/dividen sesudahnya dulu.`);
  const pf = rest.some(x => x.s === t.s) ? getPf() : getPf().filter(h => h.s !== t.s); // transaksi terakhir kode ini: hapus kepemilikannya juga
  save(rest, pf);
  toast(`Transaksi ${KIND[t.k].toLowerCase()} ${short(t.s)} dihapus.`);
});
window.addEventListener('storage', e => { if ((e.key === 'tx' || e.key === 'pf') && G.view === 'portofolio') render(); });
G.loaders = G.loaders || {};
const prev = G.loaders.portofolio;
G.loaders.portofolio = (...a) => { render(); return prev && prev(...a); };
render();
}
