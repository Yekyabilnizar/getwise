/* GetStock – impor riwayat transaksi dari CSV (kartu "Riwayat transaksi" di Portofolio & alert).
   Rumus ada di impor.js (window.Impor); penyimpanan lewat G.ledger.replace (transaksi-ui.js), jadi ikut tersinkron ke akun.
   Alur: pilih file / tempel isi -> kolom ditebak (bisa diubah) -> pratinjau dengan tanda duplikat & baris bermasalah -> simpan. */
{
const G = window.GS, I = window.Impor, L = window.Ledger;
const { store, esc, fmtNum } = G;
const $ = id => document.getElementById(id);
const short = s => String(s).replace(/\.JK$/, '');
const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
const rp = v => 'Rp' + Math.round(v).toLocaleString('id-ID');
const fmtD = d => new Date(d + 'T00:00:00+07:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const KIND = { beli: 'Beli', jual: 'Jual', dividen: 'Dividen' };
const MAX_ROWS = 3000, MAX_BYTES = 250000; // batas sinkron akun untuk riwayat transaksi (worker/akun.js MAX_TX)
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 7000); }
const symFn = s => G.state.market === 'id' && /^[A-Z]{4}$/.test(s) ? s + '.JK' : s;
const getTx = () => { const t = store.get('tx', []); return Array.isArray(t) ? t : []; };
const getPf = () => { const p = store.get('pf', []); return Array.isArray(p) ? p : []; };

const FIELD_LABEL = { date: 'Tanggal', sym: 'Kode saham', kind: 'Jenis (beli/jual/dividen)', lot: 'Jumlah lot', shares: 'Jumlah lembar / qty', px: 'Harga per lembar', fee: 'Fee + pajak', gross: 'Nilai transaksi', net: 'Nilai bersih', amt: 'Dividen diterima' };
const panel = $('imPanel'), btn = $('imOpen');
let st = null; // { name, rows, h, map, unit, order, defKind, items, pick:Set }

function download() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + I.template()], { type: 'text/csv;charset=utf-8' }));
  a.download = 'template-transaksi-getstock.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function shell() {
  panel.innerHTML = `
    <p class="small">Unggah riwayat transaksi dalam bentuk <b>CSV</b>: template GetStock, atau ekspor riwayat transaksi dari aplikasi sekuritas (Stockbit, Ajaib, IPOT, dan lainnya). Kalau ekspornya berupa Excel, buka dulu di Excel atau Google Sheets lalu simpan sebagai CSV. Laporan PDF belum bisa dibaca.</p>
    <div class="row-form im-src">
      <label>File CSV<input type="file" id="imFile" accept=".csv,.tsv,.txt,text/csv,text/plain"></label>
      <button type="button" class="btn-s ghost2" id="imCancel">Tutup</button>
    </div>
    <details class="im-paste"><summary class="small">atau tempel isi tabel</summary>
      <textarea id="imText" rows="5" placeholder="tanggal,jenis,kode,lot,harga,fee,dividen&#10;2026-01-05,beli,BBCA,10,9050,13575,"></textarea>
      <button type="button" class="btn-s ghost2" id="imRead">Baca</button>
    </details>
    <div id="imBody"></div>`;
  $('imCancel').addEventListener('click', () => toggle(false));
  $('imFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 5e6) return toast('File terlalu besar (maks. 5 MB).');
    if (/\.(xlsx?|pdf)$/i.test(f.name)) return toast('Simpan file ini sebagai CSV dulu, lalu unggah lagi.');
    load(await readText(f), f.name);
  });
  $('imRead').addEventListener('click', () => load($('imText').value, 'teks tempelan'));
}
// coba UTF-8; bila ada karakter rusak, baca ulang sebagai Windows-1252 (CSV dari Excel lama)
async function readText(f) {
  const buf = await f.arrayBuffer();
  const u = new TextDecoder('utf-8').decode(buf);
  return u.includes('�') ? new TextDecoder('windows-1252').decode(buf) : u;
}

function load(text, name) {
  const rows = I.parse(text);
  if (!rows.length) { $('imBody').innerHTML = '<p class="dn small">File kosong.</p>'; return; }
  let h = I.findHeader(rows);
  if (h < 0) h = 0;
  const map = I.guess(rows[h]), body = rows.slice(h + 1, h + 1 + MAX_ROWS);
  st = { name, rows, h, map, body, more: rows.length - h - 1 > MAX_ROWS,
    unit: map.shares != null && map.lot == null ? I.unitGuess(rows[h][map.shares], body.map(r => r[map.shares])) : 'lot',
    order: map.date != null ? I.dateOrder(body.map(r => r[map.date])) : 'dmy',
    defKind: map.kind != null ? null : 'beli', pick: null };
  compute(); draw();
}

function compute() {
  const items = I.chrono(I.rowsToTx(st.body, { map: st.map, unit: st.unit, order: st.order, defKind: st.defKind, symFn, today: today() }));
  st.items = I.markDup(items, getTx());
  st.pick = new Set(st.items.map((it, i) => it.t && it.dup !== 'ada' ? i : -1).filter(i => i >= 0));
}

function colOpts(f) {
  const hd = st.rows[st.h], cur = st.map[f];
  const curArr = Array.isArray(cur) ? cur : cur == null ? [] : [cur];
  let o = `<option value="">(tidak ada)</option>`;
  if (curArr.length > 1) o += `<option value="${curArr.join('+')}" selected>${esc(curArr.map(i => hd[i] || `Kolom ${i + 1}`).join(' + '))}</option>`;
  o += hd.map((c, i) => `<option value="${i}"${curArr.length === 1 && curArr[0] === i ? ' selected' : ''}>${esc(c || `Kolom ${i + 1}`)}</option>`).join('');
  return o;
}

function draw() {
  const { items, pick } = st;
  const ok = items.filter(i => i.t), err = items.filter(i => i.err), have = items.filter(i => i.dup === 'ada'), twin = items.filter(i => i.dup === 'file');
  const sel = items.filter((_, i) => pick.has(i));
  const m = st.map, need = m.date == null || m.sym == null || (m.lot == null && m.shares == null && m.amt == null) || (m.px == null && m.gross == null && m.amt == null) || err.length > ok.length;
  const maps = ['date', 'sym', 'kind', 'lot', 'shares', 'px', 'fee', 'gross', 'net', 'amt'].map(f =>
    `<label>${FIELD_LABEL[f]}<select data-f="${f}">${colOpts(f)}</select></label>`).join('');
  const rowsHtml = items.map((it, i) => {
    const t = it.t;
    const tag = it.err ? `<span class="im-tag im-err">${esc(it.err)}</span>` : it.dup === 'ada' ? '<span class="im-tag im-have">Sudah ada</span>'
      : it.dup === 'file' ? '<span class="im-tag im-twin" title="Sama persis dengan baris lain di file ini. Biarkan dicentang bila memang dua order terpisah.">Kembar di file</span>' : '<span class="im-tag im-new">Baru</span>';
    if (!t) return `<tr class="im-bad"><td></td><td>${tag}</td><td colspan="7" class="muted small">${esc(it.raw.filter(Boolean).join(' · ').slice(0, 120))}</td></tr>`;
    const val = t.k === 'dividen' ? t.amt : t.lot * 100 * t.px;
    return `<tr><td><input type="checkbox" data-i="${i}" ${pick.has(i) ? 'checked' : ''} aria-label="Impor baris ${i + 1}"></td><td>${tag}</td><td>${fmtD(t.d)}</td><td><span class="tx-k tx-${t.k}">${KIND[t.k]}</span></td><td><b>${esc(short(t.s))}</b></td>
      <td class="n">${t.k === 'dividen' ? '—' : fmtNum(t.lot, '', t.lot % 1 ? 2 : 0)}</td><td class="n">${t.k === 'dividen' ? '—' : fmtNum(t.px, 'IDR')}</td><td class="n">${t.fee ? rp(t.fee) : '—'}</td><td class="n">${rp(val)}</td></tr>`;
  }).join('');
  $('imBody').innerHTML = `
    <p class="small"><b>${esc(st.name)}</b>: ${items.length} baris${st.more ? ` (hanya ${MAX_ROWS} baris pertama)` : ''}. Kolom ditebak otomatis; buka <i>Pengaturan kolom</i> bila ada yang salah.</p>
    <details class="im-cols"${need || st.open ? ' open' : ''}><summary class="small">Pengaturan kolom${need ? ' (ada kolom yang belum ketemu)' : ''}</summary>
    <div class="row-form im-map">${maps}
      <label>Satuan jumlah<select id="imUnit"><option value="lot"${st.unit === 'lot' ? ' selected' : ''}>lot</option><option value="lembar"${st.unit === 'lembar' ? ' selected' : ''}>lembar (dibagi 100)</option></select></label>
      <label>Format tanggal<select id="imOrder"><option value="dmy"${st.order === 'dmy' ? ' selected' : ''}>hari/bulan/tahun</option><option value="mdy"${st.order === 'mdy' ? ' selected' : ''}>bulan/hari/tahun</option></select></label>
      <label>Jenis bila kosong<select id="imDef"><option value=""${!st.defKind ? ' selected' : ''}>(tandai bermasalah)</option><option value="beli"${st.defKind === 'beli' ? ' selected' : ''}>Beli</option><option value="jual"${st.defKind === 'jual' ? ' selected' : ''}>Jual</option><option value="dividen"${st.defKind === 'dividen' ? ' selected' : ''}>Dividen</option></select></label>
    </div></details>
    <div class="im-stat small"><span class="im-tag im-new">${ok.length - have.length} baru</span>${have.length ? `<span class="im-tag im-have">${have.length} sudah ada (tidak dicentang)</span>` : ''}${twin.length ? `<span class="im-tag im-twin">${twin.length} kembar di file</span>` : ''}${err.length ? `<span class="im-tag im-err">${err.length} tidak terbaca</span>` : ''}</div>
    <div class="scroll im-scroll"><table class="tbl im-tbl"><thead><tr><th><input type="checkbox" id="imAll" aria-label="Centang semua" ${sel.length && sel.length === ok.length ? 'checked' : ''}></th><th>Status</th><th>Tanggal</th><th>Jenis</th><th>Kode</th><th class="n">Lot</th><th class="n">Harga</th><th class="n">Fee</th><th class="n">Nilai</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
    <p class="small" id="imNote"></p>
    <div class="im-bar"><button type="button" class="btn-s" id="imSave" ${sel.length ? '' : 'disabled'}>Simpan ${sel.length} transaksi</button></div>`;
  note();
}

// catatan sebelum simpan: kepemilikan lama, validasi jual, ukuran sinkron
function plan() {
  const add = st.items.filter((_, i) => st.pick.has(i)).map(i => i.t);
  const m = I.merge(getPf(), getTx(), add, L);
  return { add, ...m, chk: L.check([], m.tx), bytes: JSON.stringify(m.tx).length };
}
function note() {
  const el = $('imNote'); if (!el) return;
  if (!st.pick.size) { el.innerHTML = ''; return; }
  const p = plan(), pf = getPf(), lot = s => (pf.find(h => h.s === s) || {}).lot;
  const out = [];
  if (p.replaced.length) out.push(`Kepemilikan lama ${p.replaced.map(s => `${esc(short(s))} (${fmtNum(lot(s), '', 0)} lot)`).join(', ')} diganti oleh riwayat yang diimpor.`);
  if (p.opened.length) out.push(`Kepemilikan lama ${p.opened.map(s => `${esc(short(s))} (${fmtNum(lot(s), '', 0)} lot)`).join(', ')} dipakai sebagai saldo awal karena file hanya berisi penjualan/dividen untuk kode itu.`);
  if (!p.chk.ok) out.push(`<span class="dn">${p.chk.div ? `Dividen ${esc(short(p.chk.t.s))} pada ${fmtD(p.chk.t.d)} tidak punya pembelian sebelumnya.` : `Jual ${fmtNum(p.chk.t.lot, '', 0)} lot ${esc(short(p.chk.t.s))} pada ${fmtD(p.chk.t.d)} melebihi kepemilikan saat itu (${fmtNum(p.chk.held, '', 0)} lot).`} Tambahkan pembelian sebelumnya ke file, atau hapus centang baris itu.</span>`);
  if (p.bytes > MAX_BYTES) out.push(`<span class="dn">Riwayat jadi terlalu besar untuk disinkron ke akun (±1.500 transaksi). Data tetap tersimpan di browser ini.</span>`);
  el.innerHTML = out.join(' ');
  $('imSave').disabled = !p.chk.ok;
}

function toggle(on) {
  panel.hidden = !on; btn.setAttribute('aria-expanded', String(on));
  if (on) { shell(); st = null; $('imFile').focus(); } else panel.innerHTML = '';
}
btn.addEventListener('click', () => toggle(panel.hidden));
panel.addEventListener('toggle', e => { if (st && e.target.classList.contains('im-cols')) st.open = e.target.open; }, true); // tetap terbuka saat tabel digambar ulang
$('imTpl').addEventListener('click', download);

panel.addEventListener('change', e => {
  if (!st) return;
  const f = e.target.dataset.f;
  if (f) {
    const v = e.target.value;
    st.map[f] = v === '' ? undefined : v.includes('+') ? v.split('+').map(Number) : f === 'fee' ? [+v] : +v;
    if (f === 'shares' && v !== '') st.unit = I.unitGuess(st.rows[st.h][+v], st.body.map(r => r[+v]));
  } else if (e.target.id === 'imUnit') st.unit = e.target.value;
  else if (e.target.id === 'imOrder') st.order = e.target.value;
  else if (e.target.id === 'imDef') st.defKind = e.target.value || null;
  else if (e.target.id === 'imAll') { st.items.forEach((it, i) => { if (it.t) e.target.checked ? st.pick.add(i) : st.pick.delete(i); }); draw(); return; }
  else if (e.target.dataset.i != null) {
    const i = +e.target.dataset.i; e.target.checked ? st.pick.add(i) : st.pick.delete(i);
    const n = st.pick.size; $('imSave').textContent = `Simpan ${n} transaksi`; $('imSave').disabled = !n; note(); return;
  } else return;
  compute(); draw();
});
panel.addEventListener('click', e => {
  if (e.target.id !== 'imSave' || !st) return;
  const p = plan();
  if (!p.chk.ok) return note();
  const r = G.ledger.replace(p.tx);
  if (!r.ok) return toast(r.msg);
  toast(`${p.add.length} transaksi diimpor.`);
  toggle(false);
});
}
