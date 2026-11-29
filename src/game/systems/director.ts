/**
 * Turnos de ataque. Un solo ataque anunciado a la vez (lanzar, escupir, saltar,
 * picado, embestida del jefe) y una pausa mínima entre el final de uno y el
 * aviso del siguiente: el jugador nunca tiene que cubrirse y cambiar de
 * posición en el mismo instante. Los golpes cuerpo a cuerpo de infectados
 * distintos también se separan (cada golpe se ve y se nota por separado).
 * Sin dependencias de motor.
 */
import { GAME_CONFIG } from '../config.ts';

const D = GAME_CONFIG.director;

export interface Director {
  holder: number | null;
  /** No se concede otro turno antes de este instante. */
  freeAt: number;
  /** Último golpe cuerpo a cuerpo aplicado. */
  lastMeleeAt: number;
}

export function createDirector(): Director {
  return { holder: null, freeAt: 0, lastMeleeAt: -Infinity };
}

/** Pide el turno. Devuelve true si `id` lo tiene (o ya lo tenía). */
export function requestTurn(d: Director, id: number, now: number): boolean {
  if (d.holder === id) return true;
  if (d.holder !== null || now < d.freeAt) return false;
  d.holder = id;
  return true;
}

/** Devuelve el turno (al terminar el ataque o si el atacante muere). */
export function releaseTurn(d: Director, id: number, now: number, gapMs: number = D.gapMs): void {
  if (d.holder !== id) return;
  d.holder = null;
  d.freeAt = now + gapMs;
}

export function hasTurn(d: Director, id: number): boolean {
  return d.holder === id;
}

/** Puede aplicarse ya otro golpe cuerpo a cuerpo. */
export function meleeAllowed(d: Director, now: number): boolean {
  return now - d.lastMeleeAt >= D.meleeSpacingMs;
}

export function noteMelee(d: Director, now: number): void {
  d.lastMeleeAt = now;
}
