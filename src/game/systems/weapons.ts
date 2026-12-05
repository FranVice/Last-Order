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

export type GunId = 'pistol' | 'shotgun' | 'rifle' | 'mg';
export type MeleeId = 'knife' | 'axe';
export const GUNS: readonly GunId[] = ['pistol', 'shotgun', 'rifle', 'mg'];
/** Munición del fusil: normal o de un kit de Armamento. */
export type AmmoType = 'normal' | 'hollow' | 'explosive' | 'piercing';
export type SpecialAmmo = Exclude<AmmoType, 'normal'>;
export const SPECIAL_AMMO: readonly SpecialAmmo[] = ['hollow', 'explosive', 'piercing'];
/** Mejoras equipables del fusil (dos huecos). */
export type RifleMod = 'extMag' | 'compensator' | 'reloadKit';
export const RIFLE_MODS: readonly RifleMod[] = ['extMag', 'compensator', 'reloadKit'];
export const MOD_SLOTS = 2;
export const GRENADE_MAX = WC.grenade.max;

export interface GunState {
  mag: number;
  reserve: number;
}

export interface Upgrades {
  /** Pistola: cargador ampliado. */
  capacity: boolean;
  /** Pistola: disparos explosivos. */
  explosive: boolean;
  /** Ametralladora: cargador de 55. */
  mgMag: boolean;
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
  /** Balas especiales del fusil y la que está seleccionada. */
  special: Record<SpecialAmmo, number>;
  ammoType: AmmoType;
  /** Granadas que se llevan (máximo GRENADE_MAX). */
  grenades: number;
  /** Mejoras del fusil compradas y equipadas (como mucho MOD_SLOTS). */
  mods: Record<RifleMod, boolean>;
  equipped: RifleMod[];
}

/** Lo que se guarda en un punto de control. */
export interface ArsenalSnapshot {
  active: GunId;
  unlocked: Record<GunId, boolean>;
  upgrades: Upgrades;
  guns: Record<GunId, GunState>;
  melee: MeleeId;
  hasAxe: boolean;
  special?: Record<SpecialAmmo, number>;
  ammoType?: AmmoType;
  grenades?: number;
  mods?: Record<RifleMod, boolean>;
  equipped?: RifleMod[];
}

export type FireResult = 'fired' | 'empty' | 'cooldown' | 'reloading' | 'switching';

export function createArsenal(): Arsenal {
  return {
    active: 'pistol',
    unlocked: { pistol: true, shotgun: false, rifle: false, mg: false },
    upgrades: { capacity: false, explosive: false, mgMag: false },
    guns: {
      pistol: { mag: WC.pistol.magazine, reserve: WC.pistol.reserve },
      shotgun: { mag: 0, reserve: 0 },
      rifle: { mag: 0, reserve: 0 },
      mg: { mag: 0, reserve: 0 },
    },
    melee: 'knife',
    hasAxe: false,
    reload: null,
    nextFireAt: 0,
    readyAt: 0,
    meleeReadyAt: 0,
    lastRounds: 0,
    special: { hollow: 0, explosive: 0, piercing: 0 },
    ammoType: 'normal',
    grenades: 0,
    mods: { extMag: false, compensator: false, reloadKit: false },
    equipped: [],
  };
}

export const gunSpec = (id: GunId) => WC[id];

/** Capacidad del cargador del arma (con la mejora de capacidad si la tiene). */
export function magazineOf(a: Pick<Arsenal, 'upgrades'> & Partial<Pick<Arsenal, 'equipped'>>, id: GunId): number {
  if (id === 'pistol') return a.upgrades.capacity ? WC.pistol.upgradedMagazine : WC.pistol.magazine;
  if (id === 'rifle') return a.equipped?.includes('extMag') ? WC.rifle.extMagMagazine : WC.rifle.magazine;
  if (id === 'mg') return a.upgrades.mgMag ? WC.mg.upgradedMagazine : WC.mg.magazine;
  return WC[id].magazine;
}

/** Duración de la recarga del arma (con las mejoras equipadas del fusil). */
export function reloadMsOf(a: Pick<Arsenal, 'equipped'>, id: GunId): number {
  let ms: number = WC[id].reloadMs;
  if (id === 'rifle') {
    if (a.equipped.includes('extMag')) ms *= WC.rifle.extMagReloadMult;
    if (a.equipped.includes('reloadKit')) ms *= WC.rifle.reloadKitMult;
  }
  return Math.round(ms);
}

/** Dispersión de la ráfaga (px del lienzo) del fusil o la ametralladora. */
export function burstSpreadOf(a: Pick<Arsenal, 'equipped'>, id: 'rifle' | 'mg'): number {
  if (id === 'mg') return WC.mg.spreadPx;
  return WC.rifle.spreadPx * (a.equipped.includes('compensator') ? WC.rifle.compensatorSpreadMult : 1);
}

/** Balas por toque y separación entre ellas. */
export function burstOf(id: GunId): { rounds: number; gapMs: number } {
  if (id === 'rifle') return { rounds: WC.rifle.burst, gapMs: WC.rifle.burstGapMs };
  if (id === 'mg') return { rounds: WC.mg.burst, gapMs: WC.mg.burstGapMs };
  return { rounds: 1, gapMs: 0 };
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
  const b = burstOf(a.active);
  const rounds = Math.min(b.rounds, g.mag);
  g.mag -= rounds;
  a.lastRounds = rounds;
  const burstTime = (rounds - 1) * b.gapMs;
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
  a.reload = { gun: a.active, endsAt: Math.max(now, a.readyAt) + reloadMsOf(a, a.active) };
  return true;
}

/** Progreso de la recarga en curso, 0..1 (o null si no hay). */
export function reloadProgress(a: Arsenal, now: number): number | null {
  if (!a.reload) return null;
  const total = reloadMsOf(a, a.reload.gun);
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
export function bulletDamage(gun: 'pistol' | 'rifle' | 'mg', head: boolean): number {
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
    guns: { pistol: { ...a.guns.pistol }, shotgun: { ...a.guns.shotgun }, rifle: { ...a.guns.rifle }, mg: { ...a.guns.mg } },
    melee: a.melee,
    hasAxe: a.hasAxe,
    special: { ...a.special },
    ammoType: a.ammoType,
    grenades: a.grenades,
    mods: { ...a.mods },
    equipped: [...a.equipped],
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
  a.upgrades = { capacity: !!s.upgrades?.capacity, explosive: !!s.upgrades?.explosive, mgMag: !!s.upgrades?.mgMag && a.unlocked.mg };
  for (const k of SPECIAL_AMMO) a.special[k] = Math.max(0, Math.floor(Number(s.special?.[k]) || 0));
  a.grenades = Math.min(GRENADE_MAX, Math.max(0, Math.floor(Number(s.grenades) || 0)));
  for (const m of RIFLE_MODS) a.mods[m] = !!s.mods?.[m];
  a.equipped = (s.equipped ?? []).filter((m, i, all) => RIFLE_MODS.includes(m) && a.mods[m] && all.indexOf(m) === i).slice(0, MOD_SLOTS);
  a.ammoType = s.ammoType && s.ammoType !== 'normal' && a.special[s.ammoType] > 0 ? s.ammoType : 'normal';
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

// ---------- Armamento (0.9): munición especial, granadas y mejoras del fusil ----------

/** Añade balas especiales (y, si se pide, las selecciona). */
export function addSpecial(a: Arsenal, kind: SpecialAmmo, rounds: number, select = false): void {
  a.special[kind] += rounds;
  if (select) a.ammoType = kind;
}

/** Selecciona la munición del fusil (normal o un kit con balas). Devuelve la seleccionada. */
export function selectAmmo(a: Arsenal, kind: AmmoType): AmmoType {
  a.ammoType = kind === 'normal' || a.special[kind] > 0 ? kind : 'normal';
  return a.ammoType;
}

/** Siguiente munición disponible (normal → kits con balas → normal). */
export function nextAmmo(a: Arsenal): AmmoType {
  const list: AmmoType[] = ['normal', ...SPECIAL_AMMO.filter((k) => a.special[k] > 0)];
  return list[(list.indexOf(a.ammoType) + 1) % list.length] ?? 'normal';
}

/**
 * Munición de UNA bala del fusil que sale ahora: gasta una especial si está seleccionada
 * y queda; si se agota, pasa a normal. `switched` = acaba de agotarse (avisar).
 */
export function takeRound(a: Arsenal, gun: GunId): { type: AmmoType; switched: boolean } {
  if (gun !== 'rifle' || a.ammoType === 'normal') return { type: 'normal', switched: false };
  const kind = a.ammoType;
  if (a.special[kind] <= 0) {
    a.ammoType = 'normal';
    return { type: 'normal', switched: true };
  }
  a.special[kind] -= 1;
  const switched = a.special[kind] === 0;
  if (switched) a.ammoType = 'normal';
  return { type: kind, switched };
}

export function addGrenade(a: Arsenal, n: number): number {
  const before = a.grenades;
  a.grenades = Math.min(GRENADE_MAX, a.grenades + n);
  return a.grenades - before;
}

export function spendGrenade(a: Arsenal): boolean {
  if (a.grenades <= 0) return false;
  a.grenades -= 1;
  return true;
}

/** Equipa o quita una mejora del fusil (dos huecos). Ajusta el cargador si cambia la capacidad. */
export function equipMod(a: Arsenal, mod: RifleMod, on: boolean): boolean {
  if (on && (!a.mods[mod] || a.equipped.includes(mod) || a.equipped.length >= MOD_SLOTS)) return false;
  if (!on && !a.equipped.includes(mod)) return false;
  a.equipped = on ? [...a.equipped, mod] : a.equipped.filter((m) => m !== mod);
  const g = a.guns.rifle;
  g.mag = Math.min(g.mag, magazineOf(a, 'rifle'));
  return true;
}

/** Daño al cuerpo de una bala de punta hueca según el tipo de infectado (sin extra contra Colosos). */
export function hollowBodyDamage(base: number, kind: string, elite: boolean): number {
  return !elite && (kind === 'walker' || kind === 'runner') ? base * WC.special.hollowBodyMult : base;
}

/** Daño de la onda de la bala explosiva del fusil a `meters` del impacto. */
export function rifleSplashDamage(meters: number): number {
  const s = WC.special;
  if (meters > s.explosiveRadiusM) return 0;
  return s.explosiveSplash * (1 - 0.5 * (meters / s.explosiveRadiusM));
}

/** Daño de la granada a `meters` del centro: máximo en el centro, cae hasta el borde; 0 fuera. */
export function grenadeDamage(meters: number, brute = false): number {
  const g = WC.grenade;
  if (meters > g.radiusM) return 0;
  const d = g.centerDamage + (g.edgeDamage - g.centerDamage) * (meters / g.radiusM);
  return brute ? d * g.bruteFactor : d;
}
