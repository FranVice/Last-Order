/**
 * Reglas de combate sin dependencias de motor: qué recibe el disparo, si es
 * a la cabeza, cuánto daño hace y cómo se aplica el daño al jugador.
 */
import { GAME_CONFIG } from '../config.ts';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Target {
  id: number;
  /** Distancia en metros: menor = más cerca (se dibuja encima). */
  distance: number;
  /** Caja del cuerpo en pantalla. */
  body: Box;
  /** Caja de la cabeza en pantalla. */
  head: Box;
  alive: boolean;
}

export interface ShotResult {
  targetId: number;
  headshot: boolean;
  damage: number;
}

const inside = (b: Box, x: number, y: number, slop: number) =>
  x >= b.x - slop && x <= b.x + b.w + slop && y >= b.y - slop && y <= b.y + b.h + slop;

/**
 * Resuelve un disparo en (x, y). Si hay varios infectados bajo el punto,
 * recibe el impacto el más cercano, que es el que se ve delante.
 * La cabeza no tiene holgura extra: el disparo preciso se premia.
 */
export function resolveShot(targets: readonly Target[], x: number, y: number, slop = GAME_CONFIG.player.touchSlopPx): ShotResult | null {
  let best: Target | null = null;
  for (const t of targets) {
    if (!t.alive) continue;
    if (!inside(t.body, x, y, slop) && !inside(t.head, x, y, slop)) continue;
    if (!best || t.distance < best.distance) best = t;
  }
  if (!best) return null;
  const headshot = inside(best.head, x, y, 0);
  const p = GAME_CONFIG.player;
  return { targetId: best.id, headshot, damage: headshot ? p.headDamage : p.bodyDamage };
}

export interface PlayerState {
  hp: number;
  lastHurtAt: number;
}

/** Aplica un golpe respetando la invulnerabilidad breve. Devuelve el daño aplicado. */
export function hurtPlayer(state: PlayerState, damage: number, now: number): number {
  if (state.hp <= 0) return 0;
  if (now - state.lastHurtAt < GAME_CONFIG.player.hurtGraceMs) return 0;
  const applied = Math.min(state.hp, damage);
  state.hp -= applied;
  state.lastHurtAt = now;
  return applied;
}

/** Puede disparar si ha pasado la cadencia mínima. */
export function canFire(lastShotAt: number, now: number): boolean {
  return now - lastShotAt >= GAME_CONFIG.player.fireCooldownMs;
}
