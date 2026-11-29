/**
 * Clasificador de gestos de un pulgar, sin dependencias de motor.
 *
 * - Toque corto y quieto → `tap` al soltar (dispara en el punto donde se tocó).
 * - Mantener quieto más de `holdMs` → `hold` (cubrirse); al soltar → `release`.
 * - Deslizar en horizontal más de `swipePx` → `swipe` (cambiar de cobertura).
 *   Un gesto que ya es deslizamiento o cobertura nunca dispara al soltar.
 * - Empezar en la franja inferior (la cobertura) → `hold` inmediato.
 */
import { GAME_CONFIG } from '../config.ts';

const G = GAME_CONFIG.gesture;

export type GestureKind = 'pending' | 'hold' | 'swipe' | 'cancel';

export interface Gesture {
  id: number;
  x0: number;
  y0: number;
  t0: number;
  x: number;
  y: number;
  kind: GestureKind;
  /** Máximo desplazamiento desde el inicio (px). */
  moved: number;
}

export type GestureEvent =
  | { type: 'tap'; x: number; y: number }
  | { type: 'hold' }
  | { type: 'release' }
  | { type: 'swipe'; dir: -1 | 1 }
  | null;

export function beginGesture(id: number, x: number, y: number, t: number, coverZone: boolean): { g: Gesture; ev: GestureEvent } {
  const g: Gesture = { id, x0: x, y0: y, t0: t, x, y, kind: coverZone ? 'hold' : 'pending', moved: 0 };
  return { g, ev: coverZone ? { type: 'hold' } : null };
}

/** El dedo se mueve: puede convertirse en deslizamiento (también desde la cobertura). */
export function moveGesture(g: Gesture, x: number, y: number): GestureEvent {
  g.x = x;
  g.y = y;
  const dx = x - g.x0;
  const dy = y - g.y0;
  g.moved = Math.max(g.moved, Math.hypot(dx, dy));
  if (g.kind === 'swipe' || g.kind === 'cancel') return null;
  if (Math.abs(dx) >= G.swipePx && Math.abs(dx) >= Math.abs(dy) * G.swipeRatio) {
    g.kind = 'swipe';
    return { type: 'swipe', dir: dx < 0 ? -1 : 1 };
  }
  // Si se ha movido más de la holgura, ya no será toque ni cobertura (lo comprueban
  // `tickGesture` y `endGesture`), pero aún puede convertirse en deslizamiento.
  return null;
}

/** Paso de tiempo: un toque quieto que dura lo bastante pasa a ser «mantener». */
export function tickGesture(g: Gesture, t: number): GestureEvent {
  if (g.kind === 'pending' && t - g.t0 >= G.holdMs && g.moved <= G.tapSlopPx) {
    g.kind = 'hold';
    return { type: 'hold' };
  }
  return null;
}

/** Se levanta el dedo. */
export function endGesture(g: Gesture, t: number): GestureEvent {
  const kind = g.kind;
  g.kind = 'cancel';
  if (kind === 'hold') return { type: 'release' };
  if (kind === 'pending' && t - g.t0 < G.holdMs && g.moved <= G.tapSlopPx) return { type: 'tap', x: g.x0, y: g.y0 };
  return null;
}
