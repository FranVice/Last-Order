/**
 * Mirilla: estabilidad graduada según el cansancio (disparos seguidos, tiempo
 * asomado) y las heridas (poca vida). La oscilación desplaza el punto real
 * del disparo, pero nunca tanto como para impedir apuntar.
 * Sin dependencias de motor.
 */
import { GAME_CONFIG } from '../config.ts';

const A = GAME_CONFIG.aim;

export interface AimState {
  /** 0..1 */
  fatigue: number;
}

export function createAim(): AimState {
  return { fatigue: 0 };
}

export function addShotFatigue(s: AimState, rounds = 1): void {
  s.fatigue = Math.min(1, s.fatigue + A.perShot * rounds);
}

export function recoverAim(s: AimState, dtMs: number, covered: boolean): void {
  const rate = covered ? A.recoverCovered : A.recoverPeek;
  s.fatigue = Math.max(0, s.fatigue - (rate * dtMs) / 1000);
}

/** Factor de heridas 0..1 según la vida. */
export function woundFactor(hp: number): number {
  if (hp >= A.woundFromHp) return 0;
  return Math.min(1, (A.woundFromHp - hp) / A.woundFromHp);
}

/** Amplitud total de la oscilación (px del lienzo). */
export function swayAmplitude(s: AimState, hp: number): number {
  return s.fatigue * A.fatiguePx + woundFactor(hp) * A.woundPx;
}

/** Desplazamiento de la mirilla en el instante `t` (ms): curva suave tipo Lissajous. */
export function swayOffset(s: AimState, hp: number, t: number): { x: number; y: number } {
  const amp = swayAmplitude(s, hp);
  if (amp <= 0.01) return { x: 0, y: 0 };
  const k = t / 1000;
  return {
    x: amp * (0.7 * Math.sin(k * 1.9) + 0.3 * Math.sin(k * 4.3 + 1.1)),
    y: amp * (0.6 * Math.sin(k * 2.6 + 0.6) + 0.4 * Math.sin(k * 5.1)),
  };
}
