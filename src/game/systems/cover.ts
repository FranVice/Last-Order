/**
 * Cobertura y cargador sin dependencias de motor.
 *
 * Controles (un pulgar): mantener pulsada la barrera = cubrirse; soltar = asomarse.
 * A cubierto no se dispara y los objetos lanzados rebotan en la barrera.
 * Cubrirse con el cargador incompleto inicia la recarga (ver weapons.ts).
 */
import { GAME_CONFIG } from '../config.ts';

const C = GAME_CONFIG.cover;

export interface CoverState {
  /** El jugador mantiene la cobertura pulsada. */
  held: boolean;
  /** Progreso de la transición: 0 = asomado, 1 = a cubierto. */
  t: number;
}

export function stepCover(state: CoverState, dtMs: number): void {
  const rate = dtMs / C.transitionMs;
  state.t = state.held ? Math.min(1, state.t + rate) : Math.max(0, state.t - rate);
}

/** Protegido de los objetos lanzados. */
export function isProtected(state: CoverState): boolean {
  return state.t >= C.safeAt;
}

/** Solo se dispara asomado del todo (o casi). */
export function canShootFromCover(state: CoverState): boolean {
  return !state.held && state.t <= 0.15;
}

/** Daño de un objeto lanzado al llegar: 0 si rebota en la barrera. */
export function projectileDamage(cover: CoverState, damage: number = GAME_CONFIG.projectile.damage): number {
  return isProtected(cover) ? 0 : damage;
}
