// Rocket Girl Metro Academy — Minimal Zero-Cache Service Worker (v55)
// 仅用于满足 Android Chrome / Edge / 平板浏览器的 PWA「添加到桌面 / 安装应用」条件，
// 严禁缓存业务 HTML / JS / CSS / JSON，确保每次发新版本即刻生效、绝无旧缓存残留！

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
