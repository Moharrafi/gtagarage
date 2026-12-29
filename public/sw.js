const CACHE_NAME = 'gtagarage-pwa-v20'
const PRECACHE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/logo-sm.webp',
  '/logo.webp',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/apple-icon.png',
  '/media/cash-in.mp3',
]

// Install: Cache core assets and activate immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch((err) => {
        console.warn('[SW] Pre-caching failed (can be safely ignored during build):', err)
      })
  )
})

// Activate: Clean up old cache versions and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key)
            }
          })
        )
      )
      .then(() => self.clients.claim())
  )
})

// Fetch strategy
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // Skip cross-origin or non-GET requests
  if (request.method !== 'GET' || !url.protocol.startsWith('http')) {
    return
  }

  // Never cache API routes, Next.js dev/static chunks, or local development traffic
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_next/') ||
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1'
  ) {
    return
  }

  // HTML Navigation: Network-first, fallback to cache
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return response
        })
        .catch(async () => {
          const cachedResponse = await caches.match(request)
          if (cachedResponse) return cachedResponse
          const rootCached = await caches.match('/')
          return rootCached || Response.error()
        })
    )
    return
  }

  // Static Assets (Images, Icons, Scripts, CSS): Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return networkResponse
        })
        .catch(() => cachedResponse)

      return cachedResponse || fetchPromise
    })
  )
})

// Listen to SKIP_WAITING message
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

// Listen to Push Notifications
self.addEventListener('push', (event) => {
  let data = {
    title: 'Pembayaran Diterima! ✅',
    body: 'Ada pembayaran baru yang telah diverifikasi.',
    url: '/?tab=invoices',
    sound: '/media/cash-in.mp3',
  }

  if (event.data) {
    try {
      data = { ...data, ...event.data.json() }
    } catch (e) {
      data.body = event.data.text()
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/logo.png',
    badge: '/logo.png',
    vibrate: [200, 100, 200],
    requireInteraction: true,
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: {
      url: data.url || '/',
    },
  }

  const tasks = [self.registration.showNotification(data.title, options)]
  if (data.sound) {
    tasks.push(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        clientList.forEach((client) => {
          client.postMessage({
            type: 'PLAY_SOUND',
            sound: data.sound,
            vibrate: true,
          })
        })
      })
    )
  }

  event.waitUntil(Promise.all(tasks))
})

// Handle Notification Clicks
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetUrl = event.notification.data?.url || '/'

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a window client of this app is already open, focus it and switch tab
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i]
        if ('focus' in client) {
          client.postMessage({ type: 'NAVIGATE_TAB', url: targetUrl })
          return client.focus()
        }
      }
      // If no window is open, open a new one
      if (clients.openWindow) {
        return clients.openWindow(targetUrl)
      }
    })
  )
})

