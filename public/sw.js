/* Service worker de Last Order: juego disponible sin conexión tras la primera visita.
 * - Recursos estáticos con huella (/_next/static, /assets, /icons): primero caché.
 * - Navegación: primero red; si no hay conexión, la última página guardada. */
const VERSION = 'lo-v0.7.0';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const PRECACHE = [
  '/',
  '/manifest.webmanifest',
  '/assets/bg-mission.jpg',
  '/assets/bg-patio.jpg',
  '/assets/lunge-prep.jpg',
  '/assets/lunge-hit.jpg',
  '/assets/lunge-recover.jpg',
  '/assets/intro/approach.jpg',
  '/assets/intro/descent.jpg',
  '/assets/intro/radio.jpg',
  '/assets/intro/first.jpg',
  '/assets/fog.png',
  '/assets/infected-walker.png',
  '/assets/infected-runner.png',
  '/assets/infected-brute.png',
  '/assets/cover-barrier.png',
  '/assets/bg-salon.jpg',
  '/assets/bg-bedroom.jpg',
  '/assets/cover-sofa.png',
  '/assets/cover-nightstand.png',
  '/assets/cover-wall.png',
  '/assets/infected-spitter.png',
  '/assets/boss-linebacker.png',
  '/assets/fp-pistol.png',
  '/assets/fp-shotgun.png',
  '/assets/fp-rifle.png',
  '/assets/fp-knife.png',
  '/assets/fp-axe.png',
  '/assets/pickup-rifle.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(PAGES).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
    );
    return;
  }

  if (/^\/(_next\/static|assets|icons)\//.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
