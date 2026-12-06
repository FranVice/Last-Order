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
import { ROUTE } from '../data/route.ts';
import {
  addGrenade,
  addSpecial,
  equipMod,
  GRENADE_MAX,
  unlockGun,
  type Arsenal,
  type RifleMod,
} from './weapons.ts';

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
  normal: { walker: 1, runner: 1, thrower: 2, brute: 3, elite: 6, spitter: 2, elder: 2, leaper: 2, sleeper: 3, crow: 1, boss: 6, worker: 1, clerk: 1, foreman: 8, wolf: 1, hunter: 2, bear: 10 },
  hard: { walker: 1, runner: 1, thrower: 3, brute: 5, elite: 10, spitter: 3, elder: 3, leaper: 3, sleeper: 4, crow: 1, boss: 10, worker: 1, clerk: 1, foreman: 12, wolf: 1, hunter: 3, bear: 15 },
};

export function coinsFor(kind: InfectedKind, elite: boolean, difficulty: Difficulty): number {
  const table = COIN_REWARDS[difficulty] ?? COIN_REWARDS.normal;
  return (elite ? table.elite : table[kind]) ?? 1;
}

/** Máximo de monedas de unos puntos de la ruta (todas las bajas) en una dificultad. */
function maxCoins(stages: typeof ROUTE, difficulty: Difficulty): number {
  let total = 0;
  for (const stage of stages) for (const wave of stage.waves) for (const s of wave.spawns) total += coinsFor(s.kind, !!s.elite, difficulty);
  return total;
}

/** Máximo de la carretera (las 13 oleadas de la propuesta 0.8, sin el almacén). */
export function phaseOneMaxCoins(difficulty: Difficulty): number {
  return maxCoins(ROUTE.filter((s) => s.id !== 'warehouse'), difficulty);
}

/** Máximo de toda la Fase 1 con el almacén (0.9.1). Lo de nivel 2 sigue bloqueado hasta la Fase 2. */
export function phaseOneFullMaxCoins(difficulty: Difficulty): number {
  return maxCoins(ROUTE, difficulty);
}

/** Máximo en la dificultad más rentable: lo que nunca debe alcanzar una compra de nivel 2. */
export function phaseOneCeiling(): number {
  return Math.max(...DIFFICULTIES.map(phaseOneMaxCoins));
}

/** Margen sobre ese máximo para los precios de nivel 2. */
export const PRICE_MARGIN = 1.2;

export type ItemId = 'hollow' | 'grenade' | 'explosiveKit' | 'piercingKit' | 'extMag' | 'compensator' | 'reloadKit' | 'mg' | 'mgMag';
export type ItemIcon = 'mg' | 'grenade' | 'mag' | 'compensator' | 'reloadKit' | 'explosiveBox' | 'hollowBox' | 'piercingBox';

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
];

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
