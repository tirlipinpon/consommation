const CACHE = 'consommation-v51-dashboard';
const ASSETS = [
  './',
  './index.html',
  './log.html',
  './privacy.html',
  './css/styles.css?v=36',
  './js/db.js',
  './js/app.js?v=51',
  './js/bilan.js?v=1',
  './js/timeline.js?v=25',
  './js/theme.js',
  './js/log.js',
  './js/version.js',
  './js/auth.js',
  './js/sync.js',
  './js/privacy-copy.js',
  './js/push-payload.js',
  './js/push-subscription.js',
  './js/push-api.js',
  './js/coach-onboarding.js',
  './js/coach-onboarding-ui.js',
  './js/coach-settings.js',
  './js/coach-dashboard.js',
  './js/coach-dashboard-ui.js',
  './js/coach-collection.js',
  './js/coach-profile.js',
  './js/coach-profile-remote.js',
  './js/coach-days.js',
  './js/coach-days-remote.js',
  './js/coach-flow.js',
  './js/coach-flow-remote.js',
  './js/coach-followup.js',
  './js/supabase-config.js',
  './js/supabase-client.js',
  './vendor/chart.umd.min.js',
  './vendor/qrcode.min.js',
  './vendor/supabase.min.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/plus-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

/** A redirected response cannot be the document of a navigation (ERR_FAILED). */
function withoutRedirect(response) {
  if (!response || response.type === 'opaqueredirect' || response.status === 0) return null;
  if (!response.redirected) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

self.addEventListener('push', (event) => {
  let title = 'Rappel Consommation';
  let body = 'Ouvre l’app pour voir ton rappel.';
  try {
    const data = event.data ? event.data.json() : null;
    if (data && typeof data === 'object') {
      if (typeof data.title === 'string' && data.title.trim()) title = data.title;
      if (typeof data.body === 'string' && data.body.trim()) body = data.body;
    }
  } catch {
    /* keep defaults */
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      data: { url: './' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate?.(target);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // serve redirects /log.html → /log. A navigation request uses
  // redirect: 'manual', so handing that 301 back fails the page.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request.url)
        .then((response) => {
          const finalResponse = withoutRedirect(response);
          if (!finalResponse) throw new Error('redirect');
          if (finalResponse.ok && new URL(request.url).origin === self.location.origin) {
            const copy = finalResponse.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy).catch(() => {}));
          }
          return finalResponse;
        })
        .catch(() =>
          caches.match(request).then((cached) => withoutRedirect(cached) || caches.match('./')),
        ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request)
        .then((response) => {
          if (response.ok && new URL(request.url).origin === self.location.origin) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy).catch(() => {}));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetched;
    }),
  );
});
