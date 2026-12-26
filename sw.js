// Сначала сеть (чтобы приходили обновления), без сети берём сохранённую копию
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open('infinityai').then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
