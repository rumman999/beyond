// Offline cache for the installed app. Generated into dist/sw.js after `expo export`.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{js,css,ico,png,json,ttf,woff2}'],
  swDest: 'dist/sw.js',
  // The app lives under /beyond on GitHub Pages; sw.js sits at /beyond/sw.js so URLs stay relative.
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  // Push notifications (public/push-sw.js).
  importScripts: ['push-sw.js'],
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
  runtimeCaching: [
    {
      // Pages: always try the network first so updates show up; fall back to cache offline.
      urlPattern: ({ request }) => request.mode === 'navigate',
      // GitHub Pages sends max-age=600, and Workbox ignores fetchOptions for navigations, so a
      // stale page (pointing at deleted script files = blank screen) could load for 10 minutes
      // after a release. This handler always re-checks with the server (cheap 304 via ETag)
      // and only uses the saved copy when offline.
      handler: async ({ request }) => {
        try {
          const res = await fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' });
          if (res.redirected) return Response.redirect(res.url, 302);
          if (res.ok) {
            const cache = await caches.open('pages');
            await cache.put(request.url, res.clone());
          }
          return res;
        } catch {
          const saved = await caches.match(request.url, { cacheName: 'pages' });
          return saved || Response.error();
        }
      },
    },
    {
      urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
      handler: 'StaleWhileRevalidate',
      options: { cacheName: 'fonts' },
    },
  ],
};
