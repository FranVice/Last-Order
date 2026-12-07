/**
 * 0.13 · Bonus Track «Dead Man's Carnival». Puesto de feria abandonada con un feriante zombi
 * pacífico que aparece en las transiciones entre zonas (nunca en mitad de una oleada):
 *
 *   carretera → almacén → [feria I: ruleta] → bosque → [feria II: cabezas] → pueblo →
 *   [feria III: ruleta rápida] → autopista → [feria IV: cabezas rápidas] → ciudad
 *
 * Reglas comunes: cinco disparos gratuitos de munición exclusiva (no sale del arsenal ni se
 * puede vender), una participación por transición y partida, opción de omitir, sin dinero
 * real ni apuestas: solo se ganan monedas del juego. El intento se guarda tiro a tiro y el
 * premio se cobra una sola vez (idempotente: recargar no permite repetirlo).
 *
 * Sin dependencias de motor: la escena dibuja y esto decide (lo prueban los tests).
 */
import { HEAD_FRAMES, HEAD_IDS, type HeadFrame, type HeadId } from '../data/bonus/bonusFrames.ts';

export type BonusSlot = 'feria1' | 'feria2' | 'feria3' | 'feria4';
export type BonusMode = 'wheel' | 'heads';
export const BONUS_SLOTS: readonly BonusSlot[] = ['feria1', 'feria2', 'feria3', 'feria4'];
export const BONUS_SHOTS = 5;

export interface BonusDef {
  slot: BonusSlot;
  mode: BonusMode;
  /** 1 = normal, 2 = rápida (fases avanzadas). */
  level: 1 | 2;
  from: string;
  to: string;
  title: string;
  /** Punto de la ruta antes del que se monta el puesto (o al terminar la misión). */
  before: string | 'missionEnd';
}

/** Alternancia de modalidades a lo largo de la ruta (mismo feriante y mismos premios). */
export const BONUS_ROUTE: readonly BonusDef[] = [
  { slot: 'feria1', mode: 'wheel', level: 1, from: 'Almacén', to: 'Bosque', title: 'Bonus Track I · La ruleta', before: 'trail' },
  { slot: 'feria2', mode: 'heads', level: 1, from: 'Bosque', to: 'Pueblo', title: 'Bonus Track II · Galería de cabezas', before: 'missionEnd' },
  { slot: 'feria3', mode: 'wheel', level: 2, from: 'Pueblo', to: 'Autopista', title: 'Bonus Track III · Ruleta rápida', before: 'highway' },
  { slot: 'feria4', mode: 'heads', level: 2, from: 'Autopista', to: 'Ciudad', title: 'Bonus Track IV · Cabezas rápidas', before: 'city' },
];

export function bonusBefore(stageId: string): BonusDef | null {
  return BONUS_ROUTE.find((b) => b.before === stageId) ?? null;
}

export function bonusDef(slot: BonusSlot): BonusDef {
  return BONUS_ROUTE.find((b) => b.slot === slot)!;
}

/** Frases del feriante (subtítulos). */
export const FERIANTE_LINES = {
  welcome: 'Cinco disparos, forastero.',
  miss: '¡Hasta un muerto tiene mejor puntería!',
  farewell: 'Nos volveremos a ver… si sigues vivo.',
} as const;

// ---------- Intento ----------

export interface BonusAttempt {
  slot: BonusSlot;
  mode: BonusMode;
  /** Disparos hechos (0..5). */
  shots: number;
  /** Monedas ganadas en el intento. */
  coins: number;
  /** Blancos acertados (cada uno puntúa una sola vez por intento). */
  hits: string[];
  /** Intento terminado (cinco disparos u omitido). */
  done: boolean;
  skipped: boolean;
  /** Premio ya sumado al saldo (no se vuelve a sumar nunca). */
  settled: boolean;
}

export function newAttempt(def: Pick<BonusDef, 'slot' | 'mode'>): BonusAttempt {
  return { slot: def.slot, mode: def.mode, shots: 0, coins: 0, hits: [], done: false, skipped: false, settled: false };
}

export interface ShotHit {
  id: string;
  value: number;
}

/**
 * Registra un disparo. Un blanco ya acertado no vuelve a puntuar (cuenta como fallo, 0). No
 * hace nada si el intento ya terminó. Devuelve lo ganado con ese disparo.
 */
export function recordShot(at: BonusAttempt, hit: ShotHit | null): { ok: boolean; value: number } {
  if (at.done || at.shots >= BONUS_SHOTS) return { ok: false, value: 0 };
  const fresh = !!hit && hit.value > 0 && !at.hits.includes(hit.id);
  const value = fresh ? hit!.value : 0;
  if (fresh) at.hits.push(hit!.id);
  at.shots += 1;
  at.coins += value;
  if (at.shots >= BONUS_SHOTS) at.done = true;
  return { ok: true, value };
}

/** Omitir: cierra el intento conservando lo ganado hasta ese momento (0 si no se disparó). */
export function skipAttempt(at: BonusAttempt): void {
  if (at.done) return;
  at.done = true;
  at.skipped = true;
}

/** Máximo de monedas de una modalidad y nivel (cinco disparos a los mejores blancos). */
export function maxPrize(mode: BonusMode, level: 1 | 2): number {
  if (mode === 'heads') return BONUS_SHOTS * HEAD_VALUES.forehead;
  const values = WHEEL_LAYOUTS[level].map((t) => t.value).sort((a, b) => b - a);
  return values.slice(0, BONUS_SHOTS).reduce((n, v) => n + v, 0);
}

/** Intento guardado → intento válido (o null si no cuadra). */
export function restoreAttempt(raw: unknown, slot: BonusSlot): BonusAttempt | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<BonusAttempt>;
  const def = bonusDef(slot);
  if (r.slot !== slot || r.mode !== def.mode) return null;
  const shots = Math.max(0, Math.min(BONUS_SHOTS, Math.floor(Number(r.shots) || 0)));
  const hits = Array.isArray(r.hits) ? [...new Set(r.hits.filter((h) => typeof h === 'string'))].slice(0, shots) : [];
  const coins = Math.max(0, Math.min(maxPrize(def.mode, def.level), Math.floor(Number(r.coins) || 0)));
  const done = !!r.done || shots >= BONUS_SHOTS;
  return { slot, mode: def.mode, shots, coins, hits, done, skipped: !!r.skipped, settled: done && !!r.settled };
}

// ---------- Modalidad A: ruleta ----------

export type WheelValue = 5 | 10 | 20 | 40 | 60;

export interface WheelTarget {
  id: string;
  value: WheelValue;
  /** Ángulo (rad) y distancia al eje (fracción del radio del disco). */
  angle: number;
  r: number;
  /** Radio del blanco (fracción del radio del disco). */
  size: number;
}

const deg = (d: number) => (d * Math.PI) / 180;
const T = (id: string, value: WheelValue, a: number, r: number, size: number): WheelTarget => ({ id, value, angle: deg(a), r, size });

/**
 * Blancos discretos y excéntricos (nunca anillos completos). El centro fijo vale 5 (gira
 * con el disco pero está en el eje: siempre en el mismo sitio); cuanto más lejos del eje, más
 * vale y más pequeño es. Nunca premia el centro más que la periferia.
 *
 * Economía: el puesto I llega al entrar en la Fase 2. Con un solo 60 y un solo 40 su máximo
 * (150) más todo lo que se puede ganar en la Fase 1 sigue por debajo de la compra de nivel 2
 * más cara de las armas (ametralladora, 380) en cualquier dificultad: no adelanta compras.
 */
export const WHEEL_LAYOUTS: Record<1 | 2, WheelTarget[]> = {
  1: [
    T('c5', 5, 0, 0, 0.13),
    T('a10', 10, 30, 0.33, 0.115),
    T('b10', 10, 210, 0.33, 0.115),
    T('a20', 20, 105, 0.52, 0.095),
    T('b20', 20, 285, 0.52, 0.095),
    T('a40', 40, 165, 0.7, 0.08),
    T('a60', 60, 330, 0.87, 0.062),
  ],
  // Ruleta rápida: tres blancos de 60 aún más pequeños, menos blancos baratos.
  2: [
    T('c5', 5, 0, 0, 0.12),
    T('a10', 10, 330, 0.32, 0.105),
    T('a20', 20, 100, 0.5, 0.09),
    T('b20', 20, 220, 0.5, 0.09),
    T('a40', 40, 160, 0.69, 0.075),
    T('b40', 40, 280, 0.69, 0.075),
    T('a60', 60, 30, 0.88, 0.056),
    T('b60', 60, 150, 0.88, 0.056),
    T('c60', 60, 270, 0.88, 0.056),
  ],
};

/** Posición local (fracción del radio, sin girar) de un blanco. */
export function targetLocal(t: WheelTarget): { x: number; y: number } {
  return { x: Math.cos(t.angle) * t.r, y: Math.sin(t.angle) * t.r };
}

/**
 * Toque (px del lienzo) → espacio local del disco en el instante del impacto: se resta el
 * centro y se deshace el giro. Devuelve fracciones del radio.
 */
export function wheelLocal(cx: number, cy: number, radius: number, angle: number, x: number, y: number): { x: number; y: number } {
  const dx = (x - cx) / radius;
  const dy = (y - cy) / radius;
  const c = Math.cos(-angle);
  const s = Math.sin(-angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/**
 * Blanco alcanzado por un toque: solo blancos activos (no acertados en este intento) y
 * dentro del disco. `slopPx` = holgura táctil. Si dos blancos entran en la holgura, el más
 * cercano a su centro.
 */
export function wheelHit(
  layout: readonly WheelTarget[],
  hitIds: readonly string[],
  disc: { x: number; y: number; r: number; angle: number },
  x: number,
  y: number,
  slopPx = 0,
): WheelTarget | null {
  const p = wheelLocal(disc.x, disc.y, disc.r, disc.angle, x, y);
  if (Math.hypot(p.x, p.y) > 1 + slopPx / disc.r) return null;
  let best: WheelTarget | null = null;
  let bestD = Infinity;
  for (const t of layout) {
    if (hitIds.includes(t.id)) continue;
    const c = targetLocal(t);
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= t.size + slopPx / disc.r && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** Giro del disco: velocidad que acelera hacia un objetivo y cambia de sentido. */
export interface Spin {
  angle: number;
  /** Velocidad angular (rad/s, con signo). */
  omega: number;
  /** Velocidad objetivo del tramo actual. */
  target: number;
  /** Lo que queda del tramo (ms). */
  segLeft: number;
}

export const SPIN_TUNING: Record<1 | 2, { min: number; max: number; accel: number; flip: number; segMin: number; segMax: number; perShot: number }> = {
  1: { min: 0.8, max: 1.7, accel: 2.4, flip: 0.3, segMin: 1300, segMax: 2600, perShot: 0.1 },
  2: { min: 1.5, max: 2.7, accel: 4.2, flip: 0.5, segMin: 900, segMax: 1900, perShot: 0.12 },
};

export function createSpin(level: 1 | 2, rng: () => number = Math.random): Spin {
  const k = SPIN_TUNING[level];
  const target = k.min + (k.max - k.min) * rng();
  return { angle: rng() * Math.PI * 2, omega: 0, target, segLeft: k.segMin };
}

/** Avanza el giro. La dificultad crece con cada disparo hecho (`shots`). */
export function stepSpin(s: Spin, dtMs: number, level: 1 | 2, shots: number, rng: () => number = Math.random): void {
  const k = SPIN_TUNING[level];
  s.segLeft -= dtMs;
  if (s.segLeft <= 0) {
    const dir = (rng() < k.flip ? -1 : 1) * Math.sign(s.target || 1);
    const speed = (k.min + (k.max - k.min) * rng()) * (1 + k.perShot * shots);
    s.target = dir * speed;
    s.segLeft = k.segMin + (k.segMax - k.segMin) * rng();
  }
  const dt = dtMs / 1000;
  const dv = s.target - s.omega;
  const maxDv = k.accel * (1 + k.perShot * shots) * dt;
  s.omega += Math.max(-maxDv, Math.min(maxDv, dv));
  s.angle = (s.angle + s.omega * dt) % (Math.PI * 2);
}

// ---------- Modalidad B: galería de cabezas ----------

export type HeadZone = 'forehead' | 'accessory' | 'head';
export const HEAD_VALUES: Record<HeadZone, number> = { forehead: 60, accessory: 5, head: 15 };

/**
 * Zona alcanzada en una cabeza, en coordenadas normalizadas del sprite (0..1). Prioridad:
 * frente (diana), accesorio, resto de la cabeza. Fuera de todo: null (fallo).
 * `slop` = holgura en fracción del ancho.
 */
export function headZone(f: HeadFrame, lx: number, ly: number, slop = 0): HeadZone | null {
  const fx = (lx - f.forehead.x) * f.w;
  const fy = (ly - f.forehead.y) * f.h;
  if (Math.hypot(fx, fy) <= (f.forehead.r + slop) * f.w) return 'forehead';
  const a = f.accessory;
  if (a && lx >= a.x - slop && lx <= a.x + a.w + slop && ly >= a.y - slop && ly <= a.y + a.h + slop) return 'accessory';
  const ex = (lx - f.head.x) / (f.head.rx + slop);
  const ey = (ly - f.head.y) / (f.head.ry + slop * (f.w / f.h));
  if (ex * ex + ey * ey <= 1) return 'head';
  return null;
}

/** Disposición de la galería en el lienzo (px). Las cabezas suben desde detrás del mostrador. */
export const GALLERY = {
  /** Carriles horizontales del mecanismo (centro de cada cabeza). */
  /** A la derecha del feriante (que se queda a la izquierda, nunca delante de un blanco). */
  lanes: [345, 482, 615] as const,
  /** Alto de una cabeza en pantalla (px). */
  displayH: 232,
  /** Fracción visible mínima para que cuente un impacto. */
  minExposure: 0.7,
  slop: 0.03,
};

export const GALLERY_TUNING: Record<1 | 2, {
  maxUp: number;
  warnMs: number;
  riseMs: number;
  dropMs: number;
  upMin: number;
  upMax: number;
  /** Probabilidad de una aparición corta (menos de un segundo) y su duración. */
  shortChance: number;
  shortMin: number;
  shortMax: number;
  waitMin: number;
  waitMax: number;
  /** Probabilidad de desplazarse a otro carril mientras está arriba. */
  slideChance: number;
}> = {
  1: { maxUp: 2, warnMs: 420, riseMs: 280, dropMs: 240, upMin: 1500, upMax: 2300, shortChance: 0, shortMin: 0, shortMax: 0, waitMin: 500, waitMax: 1400, slideChance: 0.35 },
  2: { maxUp: 3, warnMs: 360, riseMs: 220, dropMs: 200, upMin: 1100, upMax: 1600, shortChance: 0.45, shortMin: 700, shortMax: 950, waitMin: 350, waitMax: 1000, slideChance: 0.55 },
};

export type HeadPhase = 'hidden' | 'warn' | 'rise' | 'up' | 'hit' | 'drop';

export interface GalleryHead {
  id: HeadId;
  phase: HeadPhase;
  /** Tiempo en la fase (ms) y duración de la fase. */
  t: number;
  dur: number;
  /** Carril de salida y de llegada (índices de GALLERY.lanes) y posición actual (px). */
  fromLane: number;
  toLane: number;
  x: number;
  /** Aparición corta (aviso visual distinto). */
  short: boolean;
  /** Acertada: ya no vuelve a salir en este intento. */
  hit: boolean;
  appearances: number;
}

export interface Gallery {
  level: 1 | 2;
  heads: GalleryHead[];
  elapsed: number;
}

export function createGallery(level: 1 | 2, hitIds: readonly string[] = [], rng: () => number = Math.random): Gallery {
  const heads = HEAD_IDS.map((id, i) => ({
    id,
    phase: 'hidden' as HeadPhase,
    t: 0,
    // Escalonadas: la primera sale enseguida.
    dur: i === 0 ? 350 : 600 + i * 450 + rng() * 400,
    fromLane: i % GALLERY.lanes.length,
    toLane: i % GALLERY.lanes.length,
    x: GALLERY.lanes[i % GALLERY.lanes.length],
    short: false,
    hit: hitIds.includes(id),
    appearances: 0,
  }));
  return { level, heads, elapsed: 0 };
}

/** Fracción visible de la cabeza (0 = escondida, 1 = arriba del todo). */
export function headExposure(h: GalleryHead): number {
  const k = h.dur > 0 ? Math.min(1, h.t / h.dur) : 1;
  switch (h.phase) {
    case 'rise':
      return k;
    case 'up':
    case 'hit':
      return 1;
    case 'drop':
      return 1 - k;
    default:
      return 0;
  }
}

/** Se le puede acertar ahora (visible, no acertada, asomada lo suficiente). */
export function headHittable(h: GalleryHead): boolean {
  return !h.hit && (h.phase === 'rise' || h.phase === 'up' || h.phase === 'drop') && headExposure(h) >= GALLERY.minExposure;
}

const busyLanes = (g: Gallery, self: GalleryHead) =>
  new Set(g.heads.filter((o) => o !== self && o.phase !== 'hidden').flatMap((o) => [o.fromLane, o.toLane]));

/** Avanza la galería (tiempo de juego). */
export function stepGallery(g: Gallery, dtMs: number, rng: () => number = Math.random): void {
  const k = GALLERY_TUNING[g.level];
  g.elapsed += dtMs;
  for (const h of g.heads) {
    h.t += dtMs;
    if (h.phase === 'up' && h.fromLane !== h.toLane) {
      const p = Math.min(1, h.t / h.dur);
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      h.x = GALLERY.lanes[h.fromLane] + (GALLERY.lanes[h.toLane] - GALLERY.lanes[h.fromLane]) * e;
    }
    if (h.t < h.dur) continue;
    switch (h.phase) {
      case 'hidden': {
        if (h.hit) {
          h.t = 0;
          h.dur = Infinity;
          break;
        }
        const up = g.heads.filter((o) => o.phase !== 'hidden').length;
        const busy = busyLanes(g, h);
        const free = GALLERY.lanes.map((_, i) => i).filter((i) => !busy.has(i));
        if (up >= k.maxUp || !free.length) {
          h.t = 0;
          h.dur = 250;
          break;
        }
        const lane = free[Math.floor(rng() * free.length) % free.length];
        h.fromLane = h.toLane = lane;
        h.x = GALLERY.lanes[lane];
        h.short = k.shortChance > 0 && rng() < k.shortChance;
        h.phase = 'warn';
        h.t = 0;
        h.dur = k.warnMs;
        break;
      }
      case 'warn':
        h.phase = 'rise';
        h.t = 0;
        h.dur = k.riseMs;
        break;
      case 'rise': {
        h.phase = 'up';
        h.t = 0;
        h.appearances += 1;
        h.dur = h.short ? k.shortMin + (k.shortMax - k.shortMin) * rng() : k.upMin + (k.upMax - k.upMin) * rng();
        // Desplazamiento lateral por el mecanismo (nunca en una aparición corta).
        if (!h.short && rng() < k.slideChance) {
          const busy = busyLanes(g, h);
          const options = [h.fromLane - 1, h.fromLane + 1].filter((i) => i >= 0 && i < GALLERY.lanes.length && !busy.has(i));
          if (options.length) h.toLane = options[Math.floor(rng() * options.length) % options.length];
        }
        break;
      }
      case 'up':
      case 'hit':
        h.phase = 'drop';
        h.t = 0;
        h.dur = k.dropMs;
        h.fromLane = h.toLane;
        h.x = GALLERY.lanes[h.toLane];
        break;
      case 'drop':
        h.phase = 'hidden';
        h.t = 0;
        h.dur = h.hit ? Infinity : k.waitMin + (k.waitMax - k.waitMin) * rng();
        break;
    }
  }
}

/** Reacción al impacto: la cabeza se sacude un instante y se retira; no vuelve a salir. */
export function hitHead(h: GalleryHead): void {
  h.hit = true;
  h.phase = 'hit';
  h.t = 0;
  h.dur = 380;
}

/** Caja visible de una cabeza (px del lienzo) con el mostrador en `baseY`. */
export function headRect(h: GalleryHead, baseY: number): { x: number; y: number; w: number; h: number; scale: number } {
  const f = HEAD_FRAMES[h.id];
  const scale = GALLERY.displayH / f.h;
  const w = f.w * scale;
  const dh = GALLERY.displayH;
  const bottom = baseY + (1 - headExposure(h)) * dh;
  return { x: h.x - w / 2, y: bottom - dh, w, h: dh, scale };
}

/**
 * Toque (px del lienzo) → cabeza y zona alcanzadas. Lo que queda por debajo del mostrador no
 * cuenta; las cabezas escondidas o ya acertadas no tienen colisión. Si se solapan dos, la de
 * delante (la que más tiempo lleva arriba se dibuja detrás).
 */
export function galleryHit(g: Gallery, baseY: number, x: number, y: number): { head: GalleryHead; zone: HeadZone } | null {
  if (y >= baseY) return null;
  const order = g.heads.filter(headHittable).sort((a, b) => a.appearances - b.appearances || a.t - b.t);
  for (const h of order) {
    const r = headRect(h, baseY);
    const lx = (x - r.x) / r.w;
    const ly = (y - r.y) / r.h;
    const zone = headZone(HEAD_FRAMES[h.id], lx, ly, GALLERY.slop);
    if (zone) return { head: h, zone };
  }
  return null;
}
