/* advl closet service worker: shows the morning reminder and opens the app when it is tapped. No offline caching of private data. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'advl closet', { body: d.body || '', icon: 'icon-180.png?v=2', badge: 'icon-180.png?v=2', data: { url: d.url || '/closet/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/closet/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (c.url.startsWith(self.location.origin + '/closet')) { c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
