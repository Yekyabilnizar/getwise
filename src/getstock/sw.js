/* GetStock – service worker (disajikan di /sw.js oleh worker/index.js supaya cakupannya seluruh stock.getcomput.com).
   1. Notifikasi push alert harga (worker/push.js) walau aplikasi/halaman ditutup.
   2. Halaman utama cadangan saat offline: tiap kali halaman berhasil dimuat, salinannya disimpan; bila jaringan putus,
      salinan terakhir ditampilkan (data harga tentu tidak bisa diperbarui sampai online lagi).
   Permintaan lain (API, JS/CSS, gambar) tidak disentuh, jadi tidak menambah beban server maupun kuota. */
const CACHE = 'gs-shell-1';
const SHELL = '/';

self.addEventListener('install', e => {
  self.skipWaiting();
  // salinan awal halaman utama untuk saat offline (sekali per versi service worker)
  e.waitUntil(caches.open(CACHE).then(c => c.add(SHELL)).catch(() => {}));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.mode !== 'navigate' || r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || u.pathname !== '/') return; // hanya halaman aplikasi (/?...#...)
  e.respondWith((async () => {
    try {
      const res = (await e.preloadResponse) || await fetch(r);
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(SHELL, copy))); }
      return res;
    } catch (err) {
      const hit = await caches.match(SHELL);
      if (hit) return hit;
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GetStock</title><body style="font-family:sans-serif;background:#1B1748;color:#fff;text-align:center;padding:40px 20px"><h1>Sedang offline</h1><p>GetStock butuh internet untuk memuat harga saham. Coba lagi saat sudah tersambung.</p><button onclick="location.reload()">Coba lagi</button>',
        { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
  })());
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'GetStock', {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: '/static/img/brand/getstock-192.png',
    badge: '/static/img/brand/getstock-badge-96.png',
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', location.origin).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = list.find(c => new URL(c.url).origin === location.origin);
    if (win) {
      await win.focus();
      // pindah ke saham/menu yang dimaksud tanpa memuat ulang halaman
      if (win.url !== url) { try { await win.navigate(url); } catch { win.postMessage({ gs: 'open', url }); } }
      return;
    }
    await self.clients.openWindow(url);
  })());
});

// langganan diganti browser (jarang): daftarkan ulang lewat halaman berikutnya yang dibuka
self.addEventListener('pushsubscriptionchange', () => {});
