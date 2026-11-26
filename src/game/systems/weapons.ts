/**
 * Estado centralizado de las armas: arma activa, munición (cargador + reserva),
 * recarga, cadencia, cambio de arma y recuperación del cuchillo.
 * Sin dependencias de motor: lo usa la escena y lo prueban los tests.
 *
 * Reglas:
 * - Disparar gasta una bala del cargador del arma activa (sin balas: «vacío»).
 * - Recargar tarda `reloadMs`; al completarse se transfieren las balas UNA vez:
 *   min(hueco del cargador, reserva). Durante la recarga no se dispara.
 * - Cambiar de arma cancela la recarga en curso sin transferir nada y deja un
 *   breve tiempo de preparación (`switchMs`).
 * - El cuchillo no gasta munición; tras usarlo hay recuperación (más larga si falla).
 * - `resetActions` limpia todo lo pendiente (muerte, reinicio, menú).
 */
import { GAME_CONFIG } from '../config.ts';

const WC = GAME_CONFIG.weapons;

export type GunId = 'pistol' | 'shotgun';
export const GUNS: readonly GunId[] = ['pistol', 'shotgun'];

export interface GunState {
  mag: number;
  reserve: number;
}

export interface Arsenal {
  active: GunId;
  guns: Record<GunId, GunState>;
  reload: { gun: GunId; endsAt: number } | null;
  nextFireAt: number;
  readyAt: number;
  knifeReadyAt: number;
}

export type FireResult = 'fired' | 'empty' | 'cooldown' | 'reloading' | 'switching';

export function createArsenal(): Arsenal {
  return {
    active: 'pistol',
    guns: {
      pistol: { mag: WC.pistol.magazine, reserve: WC.pistol.reserve },
      shotgun: { mag: WC.shotgun.magazine, reserve: WC.shotgun.reserve },
    },
    reload: null,
    nextFireAt: 0,
    readyAt: 0,
    knifeReadyAt: 0,
  };
}

export const gunSpec = (id: GunId) => WC[id];

/** Intenta disparar el arma activa en `now` (ms). Gasta una bala si dispara. */
export function tryFire(a: Arsenal, now: number): FireResult {
  if (now < a.readyAt) return 'switching';
  if (a.reload) return 'reloading';
  if (now < a.nextFireAt) return 'cooldown';
  const g = a.guns[a.active];
  if (g.mag <= 0) {
    // El clic en vacío también tiene una pequeña cadencia para no saturar el sonido.
    a.nextFireAt = now + 180;
    return 'empty';
  }
  g.mag -= 1;
  a.nextFireAt = now + gunSpec(a.active).fireCooldownMs;
  return 'fired';
}

/** Puede recargarse el arma activa (no llena, con reserva y sin otra recarga en curso). */
export function canReload(a: Arsenal): boolean {
  const g = a.guns[a.active];
  return !a.reload && g.mag < gunSpec(a.active).magazine && g.reserve > 0;
}

/** Empieza a recargar el arma activa. Devuelve false si no procede. */
export function startReload(a: Arsenal, now: number): boolean {
  if (!canReload(a)) return false;
  a.reload = { gun: a.active, endsAt: Math.max(now, a.readyAt) + gunSpec(a.active).reloadMs };
  return true;
}

/** Progreso de la recarga en curso, 0..1 (o null si no hay). */
export function reloadProgress(a: Arsenal, now: number): number | null {
  if (!a.reload) return null;
  const total = gunSpec(a.reload.gun).reloadMs;
  return Math.min(1, Math.max(0, 1 - (a.reload.endsAt - now) / total));
}

/**
 * Avanza el estado. Si la recarga termina, transfiere las balas una sola vez
 * y devuelve el arma recargada.
 */
export function tickArsenal(a: Arsenal, now: number): GunId | null {
  if (!a.reload || now < a.reload.endsAt) return null;
  const id = a.reload.gun;
  const g = a.guns[id];
  const moved = Math.min(gunSpec(id).magazine - g.mag, g.reserve);
  g.mag += moved;
  g.reserve -= moved;
  a.reload = null;
  return id;
}

/** Cambia al arma indicada (o alterna). Cancela una recarga en curso sin transferir balas. */
export function switchGun(a: Arsenal, now: number, to?: GunId): GunId {
  const next = to ?? (a.active === 'pistol' ? 'shotgun' : 'pistol');
  if (next === a.active) return next;
  a.reload = null;
  a.active = next;
  a.readyAt = now + WC.switchMs;
  a.nextFireAt = Math.max(a.nextFireAt, a.readyAt);
  return next;
}

export function canKnife(a: Arsenal, now: number): boolean {
  return now >= a.knifeReadyAt;
}

/** Registra un ataque con cuchillo (acierto o fallo) y su recuperación. */
export function spendKnife(a: Arsenal, now: number, hit: boolean): void {
  a.knifeReadyAt = now + (hit ? WC.knife.hitCooldownMs : WC.knife.missRecoveryMs);
}

/** Añade munición de reserva respetando el máximo. Devuelve lo añadido. */
export function addReserve(a: Arsenal, id: GunId, amount: number): number {
  const g = a.guns[id];
  const room = Math.max(0, gunSpec(id).maxReserve - g.reserve);
  const add = Math.min(room, amount);
  g.reserve += add;
  return add;
}

/** Limpia acciones pendientes (recarga, cadencias, recuperación). */
export function resetActions(a: Arsenal): void {
  a.reload = null;
  a.nextFireAt = 0;
  a.readyAt = 0;
  a.knifeReadyAt = 0;
}

/** Factor de daño de la escopeta según la distancia del objetivo (m). */
export function shotgunFalloff(distance: number): number {
  const s = WC.shotgun;
  if (distance <= s.fullRange) return 1;
  if (distance >= s.falloffRange) return s.minFactor;
  const k = (distance - s.fullRange) / (s.falloffRange - s.fullRange);
  return 1 - k * (1 - s.minFactor);
}

/**
 * Puntos de impacto de los perdigones alrededor de (x, y): reparto uniforme en
 * un disco con un pequeño desorden (determinista si se pasa `rng`).
 */
export function pelletPoints(x: number, y: number, rng: () => number = Math.random): { x: number; y: number }[] {
  const s = WC.shotgun;
  const pts: { x: number; y: number }[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < s.pellets; i++) {
    const r = s.spreadPx * Math.sqrt((i + 0.5) / s.pellets) * (0.85 + rng() * 0.3);
    const ang = i * golden + rng() * 0.6;
    pts.push({ x: x + Math.cos(ang) * r, y: y + Math.sin(ang) * r * 0.8 });
  }
  return pts;
}

/** Infectado más cercano dentro del alcance del cuchillo, o null. */
export function knifeTarget<T extends { distance: number; alive: boolean }>(targets: readonly T[]): T | null {
  let best: T | null = null;
  for (const t of targets) {
    if (!t.alive || t.distance > WC.knife.range) continue;
    if (!best || t.distance < best.distance) best = t;
  }
  return best;
}
