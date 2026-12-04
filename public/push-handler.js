// Loaded into the service worker (see vite.config.ts): shows push notifications sent by the
// Supabase "notify" function, and opens the right place when one is tapped.
self.addEventListener('push', (event) => {
  let r = {};
  try { r = event.data ? event.data.json() : {}; } catch { r = { title: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(r.title || 'Planner', {
    body: r.body || '',
    tag: r.key,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: r.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = all.find((c) => new URL(c.url).origin === self.location.origin);
    if (client) {
      await client.focus();
      client.postMessage({ type: 'open', url });
    } else {
      await self.clients.openWindow(url);
    }
  })());
});
