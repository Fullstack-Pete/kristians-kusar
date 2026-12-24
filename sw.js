// Lägger programmets filer i telefonen, så att det startar utan internet.
// Höj VERSION vid varje ändring som publiceras. Då hämtas alla filer på nytt.
// Sparade lopp ligger i IndexedDB och berörs aldrig av den här filen.
const PREFIX = 'kristians-kusar-';
const VERSION = `${PREFIX}4`;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'colors.js', 'storage.js', 'backup.js', 'chart.js', 'files.js', 'xlsx.js',
  'manifest.webmanifest', 'icons/icon-48.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/logo.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Bara egna gamla filer tas bort. Andra webbsidor på samma adress kan ha egna.
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit ?? fetch(e.request)));
});
