// Alert notifications (admin dashboard phase 2). Loaded into the dashboard's service worker (vite.config.ts,
// workbox.importScripts). The backend sends { title, body, url, tag }, encrypted for this device only.
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = { title: 'Sayd', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(d.title || 'Sayd', {
      body: d.body || '',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: d.url || '/alerts' },
    }),
  )
})

// Tapping a notification opens the screen it's about, in the dashboard if it's already open.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/alerts', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === url.origin)
      if (open) return open.navigate(url.href).then((c) => (c || open).focus())
      return self.clients.openWindow(url.href)
    }),
  )
})
