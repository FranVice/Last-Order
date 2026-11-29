/**
 * Estado centralizado de las armas: arma activa, armas desbloqueadas, munición
 * (cargador + reserva), mejoras, recarga, cadencia, cambio de arma y arma
 * cuerpo a cuerpo (cuchillo / hacha) con su recuperación.
 * Sin dependencias de motor: lo usa la escena y lo prueban los tests.
 *
 * Reglas:
 * - Disparar gasta balas del cargador del arma activa (el fusil, una ráfaga de
 *   hasta 3). Sin balas: «vacío».
 * - Recargar tarda `reloadMs`; al completarse se transfieren las balas UNA vez:
 *   min(hueco del cargador, reserva). Durante la recarga no se dispara.
 * - La mejora de capacidad de la pistola sube el cargador (y se mantiene al recargar).
 * - Cambiar de arma cancela la recarga en curso sin transferir nada.
 * - El cuerpo a cuerpo no gasta munición; tras usarlo hay recuperación.
 * - `resetActions` limpia todo lo pendiente (muerte, reinicio, menú).
 */
import { GAME_CONFIG } from '../config.ts';

const WC = GAME_CONFIG.weapons;

export type GunId = 'pistol' | 'shotgun' | 'rifle';
export type MeleeId = 'knife' | 'axe';
export const GUNS: readonly GunId[] = ['pistol', 'shotgun', 'rifle'];

export interface GunState {
  mag: number;
  reserve: number;
}

export interface Upgrades {
  /** Pistola: cargador ampliado. */
  capacity: boolean;
  /** Pistola: disparos explosivos. */
  explosive: boolean;
}

export interface Arsenal {
  active: GunId;
  unlocked: Record<GunId, boolean>;
  upgrades: Upgrades;
  guns: Record<GunId, GunState>;
  melee: MeleeId;
  hasAxe: boolean;
  reload: { gun: GunId; endsAt: number } | null;
  nextFireAt: number;
  readyAt: number;
  meleeReadyAt: number;
  /** Balas que salieron en el último disparo (ráfaga del fusil). */
  lastRounds: number;
}

/** Lo que se guarda en un punto de control. */
export interface ArsenalSnapshot {
  active: GunId;
  unlocked: Record<GunId, boolean>;
  upgrades: Upgrades;
  guns: Record<GunId, GunState>;
  melee: MeleeId;
  hasAxe: boolean;
}

export type FireResult = 'fired' | 'empty' | 'cooldown' | 'reloading' | 'switching';

export function createArsenal(): Arsenal {
  return {
    active: 'pistol',
    unlocked: { pistol: true, shotgun: false, rifle: false },
    upgrades: { capacity: false, explosive: false },
    guns: {
      pistol: { mag: WC.pistol.magazine, reserve: WC.pistol.reserve },
      shotgun: { mag: 0, reserve: 0 },
      rifle: { mag: 0, reserve: 0 },
    },
    melee: 'knife',
    hasAxe: false,
    reload: null,
    nextFireAt: 0,
    readyAt: 0,
    meleeReadyAt: 0,
    lastRounds: 0,
  };
}

export const gunSpec = (id: GunId) => WC[id];

/** Capacidad del cargador del arma (con la mejora de capacidad si la tiene). */
export function magazineOf(a: Pick<Arsenal, 'upgrades'>, id: GunId): number {
  if (id === 'pistol') return a.upgrades.capacity ? WC.pistol.upgradedMagazine : WC.pistol.magazine;
  return WC[id].magazine;
}

/** Intenta disparar el arma activa en `now` (ms). Gasta balas si dispara. */
export function tryFire(a: Arsenal, now: number): FireResult {
  if (now < a.readyAt) return 'switching';
  if (a.reload) return 'reloading';
  if (now < a.nextFireAt) return 'cooldown';
  const g = a.guns[a.active];
  if (g.mag <= 0) {
    // El clic en vacío también tiene una pequeña cadencia para no saturar el sonido.
    a.nextFireAt = now + 180;
    a.lastRounds = 0;
    return 'empty';
  }
  const rounds = a.active === 'rifle' ? Math.min(WC.rifle.burst, g.mag) : 1;
  g.mag -= rounds;
  a.lastRounds = rounds;
  const burstTime = a.active === 'rifle' ? (rounds - 1) * WC.rifle.burstGapMs : 0;
  a.nextFireAt = now + burstTime + gunSpec(a.active).fireCooldownMs;
  return 'fired';
}

/** Puede recargarse el arma activa (no llena, con reserva y sin otra recarga en curso). */
export function canReload(a: Arsenal): boolean {
  const g = a.guns[a.active];
  return !a.reload && g.mag < magazineOf(a, a.active) && g.reserve > 0;
}

/** Cargador por debajo de un tercio (o vacío) y con reserva: momento de recargar. */
export function lowAmmo(a: Arsenal): boolean {
  const g = a.guns[a.active];
  return !a.reload && g.reserve > 0 && g.mag <= Math.max(1, Math.floor(magazineOf(a, a.active) / 3));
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
  const moved = Math.max(0, Math.min(magazineOf(a, id) - g.mag, g.reserve));
  g.mag += moved;
  g.reserve -= moved;
  a.reload = null;
  return id;
}

export function unlockedGuns(a: Arsenal): GunId[] {
  return GUNS.filter((g) => a.unlocked[g]);
}

export function nextGun(a: Arsenal): GunId {
  const list = unlockedGuns(a);
  return list[(list.indexOf(a.active) + 1) % list.length] ?? 'pistol';
}

/** Cambia al arma indicada (o a la siguiente). Cancela una recarga en curso sin transferir balas. */
export function switchGun(a: Arsenal, now: number, to?: GunId): GunId {
  const next = to ?? nextGun(a);
  if (!a.unlocked[next]) return a.active;
  if (next === a.active) return next;
  a.reload = null;
  a.active = next;
  a.readyAt = now + WC.switchMs;
  a.nextFireAt = Math.max(a.nextFireAt, a.readyAt);
  return next;
}

/** Desbloquea un arma (con su munición inicial). Devuelve false si ya lo estaba. */
export function unlockGun(a: Arsenal, id: GunId, now: number, equip = true): boolean {
  if (a.unlocked[id]) return false;
  a.unlocked[id] = true;
  a.guns[id] = { mag: magazineOf(a, id), reserve: WC[id].reserve };
  if (equip) switchGun(a, now, id);
  return true;
}

/** Mejora de capacidad: el cargador crece y se llena con las balas extra. Una sola vez. */
export function upgradeCapacity(a: Arsenal): boolean {
  if (a.upgrades.capacity) return false;
  a.upgrades.capacity = true;
  const g = a.guns.pistol;
  g.mag = Math.min(WC.pistol.upgradedMagazine, g.mag + (WC.pistol.upgradedMagazine - WC.pistol.magazine));
  return true;
}

/** Disparos explosivos para la pistola. Una sola vez. */
export function upgradeExplosive(a: Arsenal): boolean {
  if (a.upgrades.explosive) return false;
  a.upgrades.explosive = true;
  return true;
}

/** Daño real de una bala de pistola o de fusil. */
export function bulletDamage(gun: 'pistol' | 'rifle', head: boolean): number {
  const spec = WC[gun];
  return head ? spec.headDamage : spec.damage;
}

/** Daño de un perdigón (antes de la caída por distancia). */
export function pelletDamage(head: boolean): number {
  const s = WC.shotgun;
  return head ? s.headPelletDamage : s.pelletDamage;
}

/** Daño de la onda explosiva a otro infectado a `meters` del impacto (0 fuera del radio). */
export function splashDamage(meters: number): number {
  const p = WC.pistol;
  if (meters > p.explosiveRadiusM) return 0;
  return p.explosiveSplash * (1 - 0.5 * (meters / p.explosiveRadiusM));
}

// ---------- Cuerpo a cuerpo ----------

export const meleeSpec = (a: Pick<Arsenal, 'melee'>) => WC[a.melee];

export function canMelee(a: Arsenal, now: number): boolean {
  return now >= a.meleeReadyAt;
}

/** Registra un ataque cuerpo a cuerpo (acierto o fallo) y su recuperación. */
export function spendMelee(a: Arsenal, now: number, hit: boolean): void {
  const s = meleeSpec(a);
  a.meleeReadyAt = now + s.windupMs + (hit ? s.hitCooldownMs : s.missRecoveryMs);
}

/** Alterna cuchillo / hacha (si se tiene el hacha). */
export function swapMelee(a: Arsenal): MeleeId {
  if (!a.hasAxe) return a.melee;
  a.melee = a.melee === 'knife' ? 'axe' : 'knife';
  return a.melee;
}

export function giveAxe(a: Arsenal): boolean {
  if (a.hasAxe) return false;
  a.hasAxe = true;
  a.melee = 'axe';
  return true;
}

/** Añade munición de reserva respetando el máximo. Devuelve lo añadido. */
export function addReserve(a: Arsenal, id: GunId, amount: number): number {
  if (!a.unlocked[id]) return 0;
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
  a.meleeReadyAt = 0;
}

export function snapshotArsenal(a: Arsenal): ArsenalSnapshot {
  return {
    active: a.active,
    unlocked: { ...a.unlocked },
    upgrades: { ...a.upgrades },
    guns: { pistol: { ...a.guns.pistol }, shotgun: { ...a.guns.shotgun }, rifle: { ...a.guns.rifle } },
    melee: a.melee,
    hasAxe: a.hasAxe,
  };
}

/** Recrea un arsenal desde un punto de control (valores fuera de rango se corrigen). */
export function restoreArsenal(s: Partial<ArsenalSnapshot> | null | undefined): Arsenal {
  const a = createArsenal();
  if (!s) return a;
  for (const id of GUNS) {
    a.unlocked[id] = id === 'pistol' || !!s.unlocked?.[id];
    const g = s.guns?.[id];
    if (g && a.unlocked[id]) a.guns[id] = { mag: Math.max(0, g.mag | 0), reserve: Math.max(0, g.reserve | 0) };
  }
  a.upgrades = { capacity: !!s.upgrades?.capacity, explosive: !!s.upgrades?.explosive };
  for (const id of GUNS) a.guns[id].mag = Math.min(a.guns[id].mag, magazineOf(a, id));
  a.hasAxe = !!s.hasAxe;
  a.melee = a.hasAxe && s.melee === 'axe' ? 'axe' : 'knife';
  a.active = s.active && a.unlocked[s.active] ? s.active : 'pistol';
  return a;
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

/**
 * Objetivos del cuerpo a cuerpo: prioriza la embestida más avanzada y, a
 * igualdad, el más cercano. Devuelve hasta `count` objetivos a su alcance.
 */
export function meleeTargets<T extends { distance: number; alive: boolean }>(
  targets: readonly T[],
  range: number,
  count: number,
  urgency: (target: T) => number = () => 0,
): T[] {
  return targets
    .filter((t) => t.alive && t.distance <= range)
    .map((t) => ({ t, u: urgency(t) }))
    .sort((a, b) => b.u - a.u || a.t.distance - b.t.distance)
    .slice(0, count)
    .map((x) => x.t);
}

/** Compatibilidad: el objetivo prioritario del cuchillo. */
export function knifeTarget<T extends { distance: number; alive: boolean }>(
  targets: readonly T[],
  urgency: (target: T) => number = () => 0,
): T | null {
  return meleeTargets(targets, WC.knife.range, 1, urgency)[0] ?? null;
}
