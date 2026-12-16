// Этот service worker больше не нужен: он кешировал страницу навсегда и мешал обновлениям.
// Если у кого-то остался старый, этот файл удалит кеш и сам себя отключит.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try { const keys = await caches.keys(); await Promise.all(keys.map(k => caches.delete(k))); } catch (e) {}
    try { await self.registration.unregister(); } catch (e) {}
    try { const cs = await self.clients.matchAll({ type: 'window' }); cs.forEach(c => c.navigate(c.url)); } catch (e) {}
  })());
});
