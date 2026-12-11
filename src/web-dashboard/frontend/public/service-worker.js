self.addEventListener('push', (event) => {
  if (!event.data) return;

  const payload = event.data.json();
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: payload.icon || '/icons/najda-192.png',
    badge: payload.badge || '/icons/najda-192.png',
    data: payload.data || {}
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url || '/citizen/route-watch';
  let targetUrl = new URL('/citizen/route-watch', self.location.origin);
  try {
    const candidateUrl = new URL(requestedUrl, self.location.origin);
    if (candidateUrl.origin === self.location.origin) targetUrl = candidateUrl;
  } catch {
    targetUrl = new URL('/citizen/route-watch', self.location.origin);
  }

  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const openClient = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (openClient) {
      return openClient.focus().then(() => openClient.navigate(targetUrl.href));
    }
    return self.clients.openWindow(targetUrl.href);
  }));
});
