/**
 * Economía de Last Order (0.9): monedas por baja, dificultad y catálogo de «Armamento».
 * Sin dependencias de motor: lo usan la escena, la interfaz y las pruebas.
 *
 * Reglas:
 * - Cada baja real da pocas monedas (una sola vez por enemigo). Los enemigos de
 *   cinemática y la limpieza de escena no cuentan. La puntuación va aparte.
 * - La dificultad se elige al empezar y queda fija durante la partida (va en el
 *   punto de control). Las partidas anteriores a la 0.9 son «Normal».
 * - La Fase 1 abre la tienda de nivel 1: solo el kit inicial de punta hueca se
 *   puede comprar. Lo demás se ve con su precio y progreso, pero es de nivel 2
 *   (puntos seguros posteriores) y su precio supera el máximo de monedas que se
 *   puede reunir en las 13 oleadas, en la dificultad más rentable, con margen.
 * - Una compra valida nivel, requisitos, límite y saldo, y aplica todo de una vez.
 */
import type { InfectedKind } from '../config.ts';
import { FASE1 } from '../data/fase1/etapas.ts';
import {
  addGrenade,
  addSpecial,
  equipMod,
  GRENADE_MAX,
  addReserve,
  gunSpec,
  unlockGun,
  type Arsenal,
  type GunId,
  type RifleMod,
  type SpecialAmmo,
} from './weapons.ts';
import { noUpgrades, type RexUpgrade, type RexUpgrades } from './rex.ts';

export type Difficulty = 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['normal', 'hard'];

export const DIFFICULTY_INFO: Record<Difficulty, { label: string; text: string }> = {
  normal: { label: 'Normal', text: 'El ritmo de la Fase 1 tal cual.' },
  hard: { label: 'Difícil', text: 'Más rápidos y más daño. Lanzadores y Colosos dan más monedas.' },
};

/** Presión del combate según la dificultad. */
export const DIFFICULTY_TUNING: Record<Difficulty, { speed: number; damage: number; extraAlive: number }> = {
  normal: { speed: 1, damage: 1, extraAlive: 0 },
  hard: { speed: 1.12, damage: 1.25, extraAlive: 1 },
};

/** Monedas por baja. «elite» = Coloso jefe. */
export const COIN_REWARDS: Record<Difficulty, Partial<Record<InfectedKind | 'elite', number>>> = {
  normal: { walker: 1, runner: 1, thrower: 2, brute: 3, elite: 6, crow: 1, worker: 1, clerk: 1, foreman: 8, wolf: 1, hunter: 2, bear: 10 },
  hard: { walker: 1, runner: 1, thrower: 3, brute: 5, elite: 10, crow: 1, worker: 1, clerk: 1, foreman: 12, wolf: 1, hunter: 3, bear: 15 },
};

export function coinsFor(kind: InfectedKind, elite: boolean, difficulty: Difficulty): number {
  const table = COIN_REWARDS[difficulty] ?? COIN_REWARDS.normal;
  return (elite ? table.elite : table[kind]) ?? 1;
}

/** Máximo de monedas de unos puntos de la ruta (todas las bajas) en una dificultad. */
function maxCoins(stages: typeof FASE1, difficulty: Difficulty): number {
  let total = 0;
  for (const stage of stages) for (const wave of stage.waves) for (const s of wave.spawns) total += coinsFor(s.kind, !!s.elite, difficulty);
  return total;
}

/** Máximo de la carretera (las 13 oleadas de la propuesta 0.8, sin el almacén). */
export function phaseOneMaxCoins(difficulty: Difficulty): number {
  return maxCoins(FASE1.filter((s) => s.id !== 'warehouse'), difficulty);
}

/** Máximo de toda la Fase 1 con el almacén (0.9.1). Lo de nivel 2 sigue bloqueado hasta la Fase 2. */
export function phaseOneFullMaxCoins(difficulty: Difficulty): number {
  return maxCoins(FASE1, difficulty);
}

/** Máximo en la dificultad más rentable: lo que nunca debe alcanzar una compra de nivel 2. */
export function phaseOneCeiling(): number {
  return Math.max(...DIFFICULTIES.map(phaseOneMaxCoins));
}

/** Margen sobre ese máximo para los precios de nivel 2. */
export const PRICE_MARGIN = 1.2;

export type ItemId = 'hollow' | 'grenade' | 'explosiveKit' | 'piercingKit' | 'extMag' | 'compensator' | 'reloadKit' | 'mg' | 'mgMag' | RexUpgrade;
export type ItemIcon = 'mg' | 'grenade' | 'mag' | 'compensator' | 'reloadKit' | 'explosiveBox' | 'hollowBox' | 'piercingBox' | RexUpgrade;

export interface ShopItem {
  id: ItemId;
  name: string;
  price: number;
  /** Qué hace, en una línea. */
  text: string;
  icon: ItemIcon;
  /** Nivel de tienda en el que se puede comprar (1 = Fase 1). */
  tier: 1 | 2;
  /** Compras máximas por partida. */
  limit: number;
  requires?: 'rifle' | 'mg';
  /** 0.14 · grupo de la tienda (Rex va en su propio apartado). */
  group?: 'rex';
}

/** Dónde se desbloquean las compras de nivel 2 (texto visible). */
export const TIER2_WHERE = 'Fase 2';

/** Catálogo. Precios finales: ver README (tabla de Armamento) y la prueba del invariante. */
export const CATALOG: readonly ShopItem[] = [
  { id: 'hollow', name: 'Kit de punta hueca', price: 75, icon: 'hollowBox', tier: 1, limit: 1, requires: 'rifle', text: '9 balas de fusil. Más daño al cuerpo de caminantes y corredores; nada extra contra el Coloso.' },
  { id: 'grenade', name: 'Granada', price: 180, icon: 'grenade', tier: 2, limit: 6, text: 'Una unidad (llevas dos como máximo). Onda que pierde fuerza hacia el borde.' },
  { id: 'explosiveKit', name: 'Kit explosivo', price: 210, icon: 'explosiveBox', tier: 2, limit: 3, requires: 'rifle', text: '6 balas de fusil con daño de área pequeño (menos que la granada).' },
  { id: 'piercingKit', name: 'Kit perforante', price: 230, icon: 'piercingBox', tier: 2, limit: 3, requires: 'rifle', text: '6 balas de fusil: el impacto alcanza a un segundo infectado alineado.' },
  { id: 'extMag', name: 'Cargador ampliado', price: 250, icon: 'mag', tier: 2, limit: 1, requires: 'rifle', text: 'Fusil de 50 a 65 balas; recarga algo más lenta.' },
  { id: 'compensator', name: 'Compensador', price: 280, icon: 'compensator', tier: 2, limit: 1, requires: 'rifle', text: 'Menos dispersión en la ráfaga del fusil.' },
  { id: 'reloadKit', name: 'Kit de recarga', price: 320, icon: 'reloadKit', tier: 2, limit: 1, requires: 'rifle', text: 'Recarga del fusil más rápida. Mejora permanente.' },
  { id: 'mg', name: 'Ametralladora', price: 380, icon: 'mg', tier: 2, limit: 1, text: 'Ráfagas de cinco, cargador de 40, mucho consumo y recarga lenta.' },
  { id: 'mgMag', name: 'Cargador de ametralladora', price: 480, icon: 'mag', tier: 2, limit: 1, requires: 'mg', text: 'Ametralladora de 40 a 55 balas por cargador.' },
  // 0.14 · Mejoras de Rex: caras y de nivel 2 (Fase 2). Ninguna es necesaria para ganar.
  { id: 'rexVest', name: 'Rex · Chaleco reforzado', price: 300, icon: 'rexVest', tier: 2, limit: 1, group: 'rex', text: 'Morder a un enemigo especial ya no le alarga la recuperación.' },
  { id: 'rexRecovery', name: 'Rex · Recuperación rápida', price: 360, icon: 'rexRecovery', tier: 2, limit: 1, group: 'rex', text: 'Recuperación de 30 s a 21 s.' },
  { id: 'rexTactical', name: 'Rex · Entrenamiento táctico', price: 420, icon: 'rexTactical', tier: 2, limit: 1, group: 'rex', text: 'Más daño a los especiales y distrae más tiempo a los jefes.' },
  { id: 'rexMulti', name: 'Rex · Ataque múltiple', price: 520, icon: 'rexMulti', tier: 2, limit: 1, group: 'rex', text: 'Cada intervención alcanza a dos enemigos seguidos.' },
];

/** 0.14 · Mejoras de Rex compradas (se guardan con el monedero: punto de control y paso de fase). */
export function rexUpgradesOf(wallet: Wallet): RexUpgrades {
  const up = noUpgrades();
  for (const k of Object.keys(up) as RexUpgrade[]) up[k] = (wallet.bought[k] ?? 0) > 0;
  return up;
}

export const itemById = (id: ItemId): ShopItem => CATALOG.find((i) => i.id === id)!;

/** Monedas y compras de la partida (se guardan con el punto de control). */
export interface Wallet {
  coins: number;
  /** Compras hechas en esta partida (para los límites, p. ej. un solo kit inicial). */
  bought: Partial<Record<ItemId, number>>;
}

export function emptyWallet(): Wallet {
  return { coins: 0, bought: {} };
}

export function restoreWallet(w: Partial<Wallet> | null | undefined): Wallet {
  const coins = Math.max(0, Math.floor(Number(w?.coins) || 0));
  const bought: Wallet['bought'] = {};
  for (const item of CATALOG) {
    const n = Math.max(0, Math.floor(Number(w?.bought?.[item.id]) || 0));
    if (n) bought[item.id] = Math.min(n, item.limit);
  }
  return { coins, bought };
}

export function copyWallet(w: Wallet): Wallet {
  return { coins: w.coins, bought: { ...w.bought } };
}

export type ItemStatus =
  | { kind: 'buy' }
  | { kind: 'short'; missing: number }
  | { kind: 'locked'; where: string }
  | { kind: 'needs'; what: 'rifle' | 'mg' }
  | { kind: 'full'; reason: string }
  | { kind: 'owned' };

/** Estado de compra de un artículo (lo muestra la interfaz y lo valida la compra). */
/** Lo que la compra necesita saber del arsenal (también lo tiene la interfaz). */
export interface OwnedLike {
  unlocked: { rifle: boolean; mg: boolean };
  grenades: number;
}

export function itemStatus(item: ShopItem, wallet: Wallet, a: OwnedLike, tier: number): ItemStatus {
  const bought = wallet.bought[item.id] ?? 0;
  if (item.tier > tier) return { kind: 'locked', where: TIER2_WHERE };
  if (item.requires === 'rifle' && !a.unlocked.rifle) return { kind: 'needs', what: 'rifle' };
  if (item.requires === 'mg' && !a.unlocked.mg) return { kind: 'needs', what: 'mg' };
  if (item.id === 'mg' && a.unlocked.mg) return { kind: 'owned' };
  if (item.id === 'grenade' && a.grenades >= GRENADE_MAX) return { kind: 'full', reason: `Llevas ${GRENADE_MAX}` };
  if (bought >= item.limit) return item.limit === 1 ? { kind: 'owned' } : { kind: 'full', reason: 'Límite de la partida' };
  if (wallet.coins < item.price) return { kind: 'short', missing: item.price - wallet.coins };
  return { kind: 'buy' };
}

export type PurchaseResult = { ok: true; item: ShopItem } | { ok: false; status: ItemStatus };

/**
 * Compra atómica: valida y, si procede, descuenta el saldo y aplica el artículo al
 * arsenal en el mismo paso. Si algo no cuadra no cambia nada.
 */
export function purchase(wallet: Wallet, a: Arsenal, id: ItemId, tier: number, now = 0): PurchaseResult {
  const item = itemById(id);
  const status = itemStatus(item, wallet, a, tier);
  if (status.kind !== 'buy') return { ok: false, status };
  wallet.coins -= item.price;
  wallet.bought[id] = (wallet.bought[id] ?? 0) + 1;
  applyItem(a, id, now);
  return { ok: true, item };
}

const MOD_OF: Partial<Record<ItemId, RifleMod>> = { extMag: 'extMag', compensator: 'compensator', reloadKit: 'reloadKit' };

/** Efecto de un artículo comprado en el arsenal. */
export function applyItem(a: Arsenal, id: ItemId, now = 0): void {
  if (id === 'hollow') addSpecial(a, 'hollow', 9, true);
  else if (id === 'explosiveKit') addSpecial(a, 'explosive', 6, true);
  else if (id === 'piercingKit') addSpecial(a, 'piercing', 6, true);
  else if (id === 'grenade') addGrenade(a, 1);
  else if (id === 'mg') unlockGun(a, 'mg', now, false);
  else if (id === 'mgMag') {
    a.upgrades.mgMag = true;
  } else {
    const mod = MOD_OF[id];
    if (mod) {
      a.mods[mod] = true;
      equipMod(a, mod, true);
    }
  }
}

/** Nivel de la tienda en la Fase 1 (sin modo de prueba). */
export const PHASE_ONE_TIER = 1;
/** Modo de prueba local: todo el catálogo disponible y saldo de sobra (solo con ?debug=1&tienda=prueba). */
export const TEST_TIER = 9;
export const TEST_COINS = 5000;

// ---------- Venta (0.13): balas especiales de reserva ----------

/**
 * Armería · Vender. Solo se vende munición que tiene precio de compra (los kits del fusil);
 * la munición normal y la del Bonus Track no tienen precio y no se venden. Se vende de la
 * reserva de balas especiales (no hay cargador aparte para ellas: la etiqueta especial va
 * por bala). Precio = 30 % del precio unitario de compra, calculado sobre el lote entero y
 * redondeado hacia abajo: nunca compensa comprar para vender (sin arbitraje).
 */
export const SELL_FRACTION = 0.3;
export const SELL_LOTS = [1, 10, 50, 100] as const;

/** Artículo del que sale cada munición especial (precio y balas por kit). */
const KIT_OF: Record<SpecialAmmo, { item: ItemId; rounds: number }> = {
  hollow: { item: 'hollow', rounds: 9 },
  explosive: { item: 'explosiveKit', rounds: 6 },
  piercing: { item: 'piercingKit', rounds: 6 },
};

/** Precio unitario de compra de una bala especial (precio del kit / balas del kit). */
export function unitBuyPrice(kind: SpecialAmmo): number {
  const k = KIT_OF[kind];
  return itemById(k.item).price / k.rounds;
}

/** Lo que se cobra por vender `n` balas (lote entero, hacia abajo). */
export function sellQuote(kind: SpecialAmmo, n: number): number {
  if (!Number.isInteger(n) || n <= 0) return 0;
  return Math.floor(n * unitBuyPrice(kind) * SELL_FRACTION + 1e-9);
}

export type SellStatus =
  | { kind: 'sell'; price: number }
  | { kind: 'short'; have: number }
  | { kind: 'zero' }
  | { kind: 'invalid' };

/** ¿Se pueden vender `n` balas de `kind` ahora? (lo muestra la interfaz y lo valida la venta). */
export function sellStatus(a: Pick<Arsenal, 'special'>, kind: SpecialAmmo, n: number): SellStatus {
  if (!(kind in KIT_OF) || !Number.isInteger(n) || n <= 0) return { kind: 'invalid' };
  const have = a.special[kind] ?? 0;
  if (n > have) return { kind: 'short', have };
  const price = sellQuote(kind, n);
  if (price <= 0) return { kind: 'zero' };
  return { kind: 'sell', price };
}

export type SaleResult = { ok: true; kind: SpecialAmmo; n: number; price: number } | { ok: false; status: SellStatus };

/** Venta atómica: valida y, si procede, quita las balas y suma el saldo en el mismo paso. */
export function sell(wallet: Wallet, a: Arsenal, kind: SpecialAmmo, n: number): SaleResult {
  const status = sellStatus(a, kind, n);
  if (status.kind !== 'sell') return { ok: false, status };
  a.special[kind] -= n;
  if (a.special[kind] <= 0 && a.ammoType === kind) a.ammoType = 'normal';
  wallet.coins += status.price;
  return { ok: true, kind, n, price: status.price };
}

/**
 * 0.13.1 · Munición normal (reserva) por lotes. Precio por cada 10 balas; el lote se cobra
 * redondeado hacia arriba. Barata frente a los kits especiales (la punta hueca sale a ~8,3 por
 * bala) y frente a lo que da una baja (1 moneda): reponer no debe comerse el ahorro para armas.
 * Se compra solo lo que cabe en la reserva (hasta su máximo); la munición normal no se vende.
 */
export const AMMO_PRICE_PER_10: Record<GunId, number> = { pistol: 2, shotgun: 5, rifle: 3, mg: 3 };
export const AMMO_LOTS = [10, 50, 100] as const;

export function ammoQuote(id: GunId, n: number): number {
  if (!Number.isInteger(n) || n <= 0) return 0;
  return Math.ceil((n * AMMO_PRICE_PER_10[id]) / 10 - 1e-9);
}

type AmmoLike = { unlocked: Record<GunId, boolean>; guns: Record<GunId, { reserve: number }> };

/** Hueco que queda en la reserva de un arma. */
export function reserveRoom(a: AmmoLike, id: GunId): number {
  return Math.max(0, gunSpec(id).maxReserve - (a.guns[id]?.reserve ?? 0));
}

export type AmmoStatus =
  | { kind: 'buy'; n: number; price: number }
  | { kind: 'locked' }
  | { kind: 'full' }
  | { kind: 'short'; missing: number; n: number; price: number }
  | { kind: 'invalid' };

/** ¿Se puede comprar un lote de `n` balas de `id`? Si no cabe entero, se ajusta al hueco. */
export function ammoStatus(wallet: Wallet, a: AmmoLike, id: GunId, n: number): AmmoStatus {
  if (!(id in AMMO_PRICE_PER_10) || !Number.isInteger(n) || n <= 0) return { kind: 'invalid' };
  if (!a.unlocked[id]) return { kind: 'locked' };
  const fit = Math.min(n, reserveRoom(a, id));
  if (fit <= 0) return { kind: 'full' };
  const price = ammoQuote(id, fit);
  if (wallet.coins < price) return { kind: 'short', missing: price - wallet.coins, n: fit, price };
  return { kind: 'buy', n: fit, price };
}

export type AmmoResult = { ok: true; id: GunId; n: number; price: number } | { ok: false; status: AmmoStatus };

/** Compra atómica de munición: valida, cobra y añade a la reserva en el mismo paso. */
export function buyAmmo(wallet: Wallet, a: Arsenal, id: GunId, n: number): AmmoResult {
  const status = ammoStatus(wallet, a, id, n);
  if (status.kind !== 'buy') return { ok: false, status };
  const added = addReserve(a, id, status.n);
  const price = ammoQuote(id, added);
  wallet.coins -= price;
  return { ok: true, id, n: added, price };
}
