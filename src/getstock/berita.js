/* GetStock – kartu Berita & sentimen di halaman analisis saham.
   Judul berita terbaru (Google News + Yahoo Finance) dengan nada positif/negatif dari kamus kata sederhana. */
{
const G = window.GS;
const { esc, api } = G;
const $ = id => document.getElementById(id);
let cur = null, req = 0;
const ago = t => {
  const s = Date.now() / 1000 - t;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' menit lalu';
  if (s < 86400) return Math.round(s / 3600) + ' jam lalu';
  if (s < 30 * 86400) return Math.round(s / 86400) + ' hari lalu';
  return new Date(t * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};
const TONE = { positif: ['up', 'Positif'], negatif: ['dn', 'Negatif'], netral: ['', 'Netral'] };

async function load(sym, name) {
  if (sym === cur) return; cur = sym; const id = ++req;
  $('nwList').innerHTML = '<li class="muted">Memuat berita…</li>'; $('nwSum').innerHTML = '';
  try {
    const d = await api(`/api/getstock/news?symbol=${encodeURIComponent(sym)}&name=${encodeURIComponent(name || '')}`);
    if (id !== req) return;
    const it = d.items || [];
    if (!it.length) { $('nwList').innerHTML = '<li class="muted">Belum ada berita terbaru untuk saham ini.</li>'; return; }
    const s = d.summary, tot = s.pos + s.neg + s.neu, score = tot ? Math.round(((s.pos - s.neg) / tot) * 100) : 0;
    const mood = score >= 20 ? ['up', 'cenderung positif'] : score <= -20 ? ['dn', 'cenderung negatif'] : ['', 'campuran / netral'];
    $('nwSum').innerHTML = `<div class="nw-bar" role="img" aria-label="${s.pos} positif, ${s.neu} netral, ${s.neg} negatif"><i class="p" style="flex:${s.pos}"></i><i class="z" style="flex:${s.neu}"></i><i class="n" style="flex:${s.neg}"></i></div>
      <p class="small">Sentimen ${tot} berita terakhir: <b class="${mood[0]}">${mood[1]}</b> · <span class="up">${s.pos} positif</span> · ${s.neu} netral · <span class="dn">${s.neg} negatif</span></p>`;
    $('nwList').innerHTML = it.map(n => `<li><span class="pill sm ${TONE[n.tone][0]}">${TONE[n.tone][1]}</span>
      <a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer nofollow">${esc(n.title)}</a>
      <span class="muted small">${esc(n.publisher || '')}${n.publisher && n.time ? ' · ' : ''}${n.time ? ago(n.time) : ''}</span></li>`).join('');
  } catch (e) { if (id === req) { cur = null; $('nwList').innerHTML = `<li class="muted">Berita belum bisa dimuat (${esc(e.message)}).</li>`; } }
}
const prev = G.onStock;
G.onStock = (daily, ...rest) => { const r = prev && prev(daily, ...rest); if (daily && daily.symbol && !daily.symbol.startsWith('^')) load(daily.symbol, G.INFO[daily.symbol]?.name || daily.name); else if (daily && daily.symbol) { cur = daily.symbol; $('nwList').innerHTML = '<li class="muted">Berita per saham tidak tersedia untuk indeks.</li>'; $('nwSum').innerHTML = ''; } return r; };
}
