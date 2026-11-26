/**
 * Cobertura y cargador sin dependencias de motor.
 *
 * Controles (un pulgar): mantener pulsada la barrera = cubrirse; soltar = asomarse.
 * A cubierto no se dispara, los objetos lanzados rebotan en la barrera y el
 * cargador se recarga si se permanece el tiempo suficiente.
 */
import { GAME_CONFIG } from '../config.ts';

const C = GAME_CONFIG.cover;
const WPN = GAME_CONFIG.weapon;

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

export interface Magazine {
  rounds: number;
  /** Tiempo acumulado a cubierto para la recarga en curso (ms). */
  reloadMs: number;
}

export const fullMagazine = (): Magazine => ({ rounds: WPN.magazine, reloadMs: 0 });

/** Gasta una bala si hay. Devuelve false con el cargador vacío. */
export function spendRound(m: Magazine): boolean {
  if (m.rounds <= 0) return false;
  m.rounds -= 1;
  return true;
}

/**
 * Avanza la recarga: solo progresa mientras se está a cubierto del todo y se
 * pierde al asomarse antes de terminar. Devuelve true en el paso en que completa.
 */
export function stepReload(m: Magazine, cover: CoverState, dtMs: number): boolean {
  if (m.rounds >= WPN.magazine || cover.t < 1) {
    m.reloadMs = 0;
    return false;
  }
  m.reloadMs += dtMs;
  if (m.reloadMs >= WPN.reloadMs) {
    m.rounds = WPN.magazine;
    m.reloadMs = 0;
    return true;
  }
  return false;
}

/** Progreso de recarga 0..1 (para la interfaz). */
export const reloadProgress = (m: Magazine): number => Math.min(1, m.reloadMs / WPN.reloadMs);

/** Daño de un objeto lanzado al llegar: 0 si rebota en la barrera. */
export function projectileDamage(cover: CoverState): number {
  return isProtected(cover) ? 0 : GAME_CONFIG.projectile.damage;
}
