/* Beyond notifications, loaded by sw.js (Workbox importScripts). */
self.addEventListener('push', (event) => {
  let note = { title: 'Beyond', body: '', url: '/' };
  try {
    note = Object.assign(note, event.data ? event.data.json() : {});
  } catch (e) {
    note.body = event.data ? event.data.text() : '';
  }
  event.waitUntil(
    self.registration.showNotification(note.title, {
      body: note.body,
      tag: note.tag,
      icon: self.registration.scope + 'icons/icon-192.png',
      badge: self.registration.scope + 'icons/badge-96.png', // white-on-transparent: Android draws only its shape
      data: { url: note.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only paths inside the app are opened.
  const path = String((event.notification.data && event.notification.data.url) || '/').replace(/^\/+/, '');
  const target = new URL(path, self.registration.scope);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.startsWith(self.registration.scope) && 'focus' in w) {
          return w.focus().then((c) => (c && 'navigate' in c ? c.navigate(target.href) : c));
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
