/* Service worker de Last Order: juego disponible sin conexión tras la primera visita.
 * - Recursos estáticos con huella (/_next/static, /assets, /icons): primero caché.
 * - Navegación: primero red; si no hay conexión, la última página guardada. */
const VERSION = 'lo-v0.11.1';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
// Lo que carga el juego en la 0.8 (Fase 1). Al cambiar VERSION se borran las cachés anteriores.
const POINTS = ['car', 'container', 'van', 'wall'];
const POSES = {
  walker: ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall'],
  runner: ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall'],
  brute: ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall'],
  thrower: ['idle', 'pickup', 'approach', 'windup', 'throw', 'fall'],
};
const PRECACHE = [
  '/',
  '/manifest.webmanifest',
  ...POINTS.flatMap((p) => [`/assets/v08/scenes/${p}-bg.jpg`, `/assets/v08/scenes/${p}-occ.png`, `/assets/v08/scenes/${p}-cover.png`]),
  '/assets/v08/scenes/container-clean.jpg',
  '/assets/v08/scenes/shop.jpg',
  '/assets/v08/scenes/warehouse.jpg',
  // 0.9.1: coberturas en primer plano, fondos despejados y cuervo del almacén.
  // 0.11.1 · fondos nuevos de la carretera.
  ...['road-01', 'road-02', 'road-03', 'road-03-near'].map((k) => `/assets/v111/${k}.jpg`),
  '/assets/v111/road-01-car-occ.png',
  '/assets/v09/car-bg.jpg',
  '/assets/v09/barrier-bg.jpg',
  '/assets/v09/hood-cover.png',
  '/assets/v09/car-red-occ.png',
  '/assets/v09/barrier-cover.png',
  '/assets/v09/barrier-indoor-cover.png',
  '/assets/infected-crow.png',
  // 0.10: El Encargado (poses, cajón y herramientas) y los empleados del almacén.
  ...['alert', 'prep', 'release', 'follow', 'crouch', 'peek', 'rise', 'hit', 'kneel'].map((p) => `/assets/v10/foreman-${p}.png`),
  ...['worker', 'clerk'].flatMap((k) => ['idle', 'stepL', 'stepR', 'attack', 'fall'].map((p) => `/assets/v10/${k}-${p}.png`)),
  ...['foreman-crate', 'tool-wrench', 'tool-hammer', 'tool-socket'].map((k) => `/assets/v10/${k}.png`),
  // 0.11 · camino forestal.
  ...[1, 2, 3, 4, 5, 6].map((i) => `/assets/v11/forest-0${i}.jpg`),
  ...[2, 3, 4, 5, 6].map((i) => `/assets/v11/forest-0${i}-cover.png`),
  ...['idle', 'run1', 'run2', 'prep', 'jump', 'land', 'fall'].map((p) => `/assets/v11/wolf-${p}.png`),
  ...['idle', 'approach', 'raise', 'swipe', 'support', 'retreat', 'fall'].map((p) => `/assets/v11/bear-${p}.png`),
  ...['idle', 'wait', 'raise', 'fire', 'recover', 'step', 'fall'].map((p) => `/assets/v11/hunter-${p}.png`),
  ...Object.entries(POSES).flatMap(([k, ps]) => ps.map((p) => `/assets/v08/enemies/${k}-${p}.png`)),
  '/assets/v08/enemies/brick.png',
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
  '/assets/pickup-rifle.png',
  '/assets/balloon-smg.png',
  '/assets/balloon-damage.png',
  '/assets/balloon-ammo.png',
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
