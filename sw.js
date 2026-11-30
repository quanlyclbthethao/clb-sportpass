/**
 * CLB Thể Thao PWA Service Worker (v9.0.0-varsity)
 * Trường Đại học Hải Dương (UHD) - SportPass PWA
 * Hỗ trợ: Push Notifications, Offline Caching, Background Sync, Auto Cache Cleanup
 */

const CACHE_VERSION = 'clb-sportpass-v9.0.0-varsity';
const META_CACHE = 'clb-sportpass-meta';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
  'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      return Promise.allSettled(STATIC_ASSETS.map((url) => cache.add(url)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_VERSION && key !== META_CACHE) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.action === 'skipWaiting') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== 'GET' || url.hostname.includes('script.google.com')) {
    return;
  }

  if (req.mode === 'navigate' || url.pathname.endsWith('index.html') || url.pathname.endsWith('manifest.json')) {
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, networkRes.clone())).catch(() => {});
        }
        return networkRes;
      }).catch(() => {
        return caches.match(req).then((cached) => cached || caches.match('./index.html'));
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cachedRes) => {
      return cachedRes || fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok && url.protocol.startsWith('http')) {
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, networkRes.clone())).catch(() => {});
        }
        return networkRes;
      }).catch(() => {
        return req.mode === 'navigate' ? caches.match('./index.html') : Response.error();
      });
    })
  );
});

self.addEventListener('push', (event) => {
  let title = 'CLB Thể Thao • Trường Đại học Hải Dương';
  let options = {
    body: 'Bạn có nhiệm vụ / ca trực mới cần điều động hoặc phê duyệt!',
    icon: './icon.svg',
    badge: './icon.svg',
    vibrate: [120, 60, 120, 60, 240],
    data: {
      dateOfArrival: Date.now(),
      url: './'
    },
    actions: [
      { action: 'open_app', title: 'Xem Chi Tiết' },
      { action: 'dismiss', title: 'Để Sau' }
    ]
  };

  if (event.data) {
    try {
      const data = event.data.json();
      if (data.title) title = data.title;
      if (data.body) options.body = data.body;
      if (data.url) options.data.url = data.url;
    } catch (e) {
      options.body = event.data.text();
    }
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl = (event.notification.data && event.notification.data.url) ? event.notification.data.url : './';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

async function checkNewTasksBackground() {
  try {
    if (typeof self.Notification === 'undefined' || self.Notification.permission !== 'granted') return;
    const res = await fetch('https://script.google.com/macros/s/AKfycbwyVjhtQAk_6zr0crOKjJOje40z8Pcnl1dTdmDbW0E9DH5DD12jW3dtoq8zLSSth9Qw/exec?action=syncAll');
    const data = await res.json();
    if (data && data.success && Array.isArray(data.tasks) && data.tasks.length > 0) {
      const latest = data.tasks.slice().reverse().find((t) => {
        const tid = String((t && t.id) || '');
        return tid && !/^TASK_(TEST|ROTATION)_/i.test(tid);
      }) || data.tasks[data.tasks.length - 1];
      const latestId = String(latest && latest.id ? latest.id : '');
      if (!latestId) return;
      const metaCache = await caches.open(META_CACHE);
      const prevRes = await metaCache.match('/last-notified-task-id');
      const prevId = prevRes ? await prevRes.text() : '';
      if (prevId === latestId) return;
      await metaCache.put('/last-notified-task-id', new Response(latestId));
      await self.registration.showNotification('Nhiệm vụ mới: ' + (latest.title || 'CLB Thể Thao UHD'), {
        body: `Thời gian: ${latest.time || 'Xem chi tiết'} • Địa điểm: ${latest.location || 'Tại trường'}${latest.notes ? ' • Ghi chú: ' + latest.notes : ''}`,
        icon: './icon.svg',
        badge: './icon.svg',
        tag: `task-${latestId}`,
        vibrate: [150, 80, 150],
        data: { url: './' }
      });
    }
  } catch (e) {}
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'check-tasks') {
    event.waitUntil(checkNewTasksBackground());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'check-tasks-periodic') {
    event.waitUntil(checkNewTasksBackground());
  }
});
