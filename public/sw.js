/* Service worker de Last Order: juego disponible sin conexión tras la primera visita.
 * - Recursos estáticos con huella (/_next/static, /assets, /icons): primero caché.
 * - Navegación: primero red; si no hay conexión, la última página guardada. */
const VERSION = 'lo-v0.15.0';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
// Lo que carga el juego, por fase (public/assets/{comun,fase1,fase2}). Al cambiar VERSION se borran las cachés anteriores.
const POSES = {
  walker: ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall'],
  runner: ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall'],
  brute: ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall'],
  thrower: ['idle', 'pickup', 'approach', 'windup', 'throw', 'fall'],
};
const COMUN = [
  ...Object.entries(POSES).flatMap(([k, ps]) => ps.map((p) => `/assets/comun/enemigos/${k}-${p}.png`)),
  '/assets/comun/enemigos/brick.png',
  '/assets/comun/coberturas/hood-cover.png',
  '/assets/comun/coberturas/barrier-cover.png',
  // 0.13 · estados de la barrera que rompe el Coloso.
  '/assets/comun/coberturas/barrier-cover-cracked.png',
  '/assets/comun/coberturas/barrier-cover-broken.png',
  '/assets/comun/infected-crow.png',
  ...['approach', 'descent', 'radio', 'first'].map((k) => `/assets/comun/intro/${k}.jpg`),
  ...['prep', 'hit', 'recover'].map((k) => `/assets/comun/lunge-${k}.jpg`),
  ...['fog.png', 'infected-walker.png', 'infected-runner.png', 'infected-brute.png', 'cover-barrier.png', 'pickup-rifle.png', 'bg-mission.jpg'].map((f) => `/assets/comun/${f}`),
  ...['smg', 'damage', 'ammo'].map((r) => `/assets/comun/balloon-${r}.png`),
];
// Fase 1 · carretera (fondos nuevos y coche) y almacén (El Encargado, empleados y herramientas).
const FASE1 = [
  ...['road-01', 'road-02', 'road-03', 'road-03-near'].map((k) => `/assets/fase1/carretera/${k}.jpg`),
  '/assets/fase1/carretera/road-01-car-occ.png',
  '/assets/fase1/almacen/warehouse.jpg',
  '/assets/fase1/almacen/barrier-indoor-cover.png',
  '/assets/fase1/almacen/barrier-indoor-cover-cracked.png',
  '/assets/fase1/almacen/barrier-indoor-cover-broken.png',
  ...['alert', 'prep', 'release', 'follow', 'crouch', 'peek', 'rise', 'hit', 'kneel'].map((p) => `/assets/fase1/almacen/foreman-${p}.png`),
  ...['worker', 'clerk'].flatMap((k) => ['idle', 'stepL', 'stepR', 'attack', 'fall'].map((p) => `/assets/fase1/almacen/${k}-${p}.png`)),
  ...['foreman-crate', 'tool-wrench', 'tool-hammer', 'tool-socket'].map((k) => `/assets/fase1/almacen/${k}.png`),
];
// Fase 2 · camino forestal.
const FASE2 = [
  ...[1, 2, 3, 4, 5, 6].map((i) => `/assets/fase2/bosque/forest-0${i}.jpg`),
  ...[2, 3, 4, 5, 6].map((i) => `/assets/fase2/bosque/forest-0${i}-cover.png`),
  ...['idle', 'run1', 'run2', 'prep', 'jump', 'land', 'fall'].map((p) => `/assets/fase2/bosque/wolf-${p}.png`),
  ...['idle', 'approach', 'raise', 'swipe', 'support', 'retreat', 'fall'].map((p) => `/assets/fase2/bosque/bear-${p}.png`),
  ...['idle', 'wait', 'raise', 'fire', 'recover', 'step', 'fall'].map((p) => `/assets/fase2/bosque/hunter-${p}.png`),
];
// Bonus Track (0.13) · Dead Man's Carnival: puesto de feria común a todas las transiciones.
const BONUS = [
  ...['fondo.jpg', 'disco.png', 'chispa.png'].map((f) => `/assets/bonus/${f}`),
  ...[1, 2, 3, 4].map((i) => `/assets/bonus/agujero-${i}.png`),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `/assets/bonus/feriante-${i}.png`),
  ...['policia', 'oficinista', 'banquero', 'sanitario', 'payaso'].map((k) => `/assets/bonus/cabeza-${k}.png`),
];
// 0.14 · Rex, retratos de Vega y misiones narrativas (iconos de objetivo y miniaturas).
const V14 = [
  '/assets/comun/rex/rex-sheet.webp',
  ...['neutral', 'info', 'alert', 'worried', 'decided'].map((m) => `/assets/comun/vega/vega-${m}.webp`),
  ...['rescue', 'medicine', 'intel', 'signal'].map((k) => `/assets/misiones/obj-${k}.svg`),
  ...['casa', 'ambulancia', 'farmacia', 'patrulla'].map((k) => `/assets/misiones/mission-thumb-${k}.webp`),
];
// 0.15 · misión «Señal de emergencia»: fondos propios y sanitarios.
const V15 = [
  ...['llegada', 'puertas', 'interior'].map((k) => `/assets/misiones/ambulancia/bg-${k}.jpg`),
  ...['paramedico-quieto', 'paramedico-camina', 'paramedica-quieta'].map((k) => `/assets/misiones/ambulancia/${k}.png`),
];
const PRECACHE = ['/', '/manifest.webmanifest', ...COMUN, ...FASE1, ...FASE2, ...BONUS, ...V14, ...V15, '/icons/icon-192.png', '/icons/icon-512.png'];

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
