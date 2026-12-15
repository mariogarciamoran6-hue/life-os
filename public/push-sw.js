/* Gestión de notificaciones push de LIFE OS (se importa desde el service worker generado). */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'LIFE OS', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'LIFE OS';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag,
      icon: './pwa-192.png',
      badge: './pwa-192.png',
      data: { url: data.url || './#/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './#/', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if (w.url.startsWith(self.registration.scope)) {
          await w.focus();
          if ('navigate' in w) return w.navigate(target);
          w.postMessage({ type: 'lifeos-open', url: target });
          return;
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
