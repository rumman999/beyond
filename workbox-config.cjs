// Offline cache for the installed app. Generated into dist/sw.js after `expo export`.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{js,css,ico,png,json,ttf,woff2}'],
  swDest: 'dist/sw.js',
  // The app lives under /beyond on GitHub Pages; sw.js sits at /beyond/sw.js so URLs stay relative.
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
  runtimeCaching: [
    {
      // Pages: always try the network first so updates show up; fall back to cache offline.
      urlPattern: ({ request }) => request.mode === 'navigate',
      handler: 'NetworkFirst',
      // GitHub Pages sends max-age=600; 'no-cache' makes the browser re-check with the server
      // (cheap 304 via ETag) so a new release shows on the next open, not 10 minutes later.
      options: { cacheName: 'pages', networkTimeoutSeconds: 3, fetchOptions: { cache: 'no-cache' } },
    },
    {
      urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
      handler: 'StaleWhileRevalidate',
      options: { cacheName: 'fonts' },
    },
  ],
};
