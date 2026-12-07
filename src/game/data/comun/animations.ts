/**
 * Animación por estados de los enemigos A/B/C/D (0.8). Poses recortadas de la
 * lámina (tools/prepare_v08_enemies.py) y tiempos por estado. Todo por tiempo
 * (ms), nunca por fotogramas: igual a 30 o a 120 FPS.
 *
 * Estados: reposo/preparación (ready), avance (ciclo de pasos), anticipación del
 * golpe (ready + aviso), ataque (pose de golpe; el daño se aplica una sola vez, al
 * entrar en la pose), impacto (reacción breve) y caída (se mantiene visible antes
 * de retirar al enemigo). Sin dependencias de motor.
 */

export type AnimKind = 'walker' | 'runner' | 'brute' | 'thrower' | 'worker' | 'clerk' | 'wolf' | 'hunter';

export interface AnimDef {
  /** Ciclo de avance: poses en orden y duración de un ciclo completo (ms). */
  walk: { poses: readonly string[]; cycleMs: number };
  /** Reposo / anticipación. */
  ready: string;
  /** Pose de golpe y cuánto se ve (ms). */
  attack: string;
  attackMs: number;
  /** Reacción al impacto; `null` = reacción procedural (retroceso y destello). */
  hit: string | null;
  hitMs: number;
  /** Caída: tiempo visible en el suelo y fundido final (ms). */
  fall: string;
  fallHoldMs: number;
  fadeMs: number;
  /** Fundido cruzado entre poses (ms): suaviza el cambio sin deformar. */
  blendMs: number;
  /** Lanzador: recoger, preparar y lanzar. */
  pickup?: string;
  windup?: string;
  throw?: string;
  /** Lanzador: tras soltar el objeto, pose de lanzamiento (ms) y recogida del siguiente (ms). */
  throwMs?: number;
  pickupMs?: number;
  /** Lobo: pose del salto en el tramo final de la embestida (desde `leapAt` de la preparación). */
  leap?: string;
  leapAt?: number;
}

/** Empleados zombi del almacén (0.10): dos pasos alternos, embestida y caída (sin pose de impacto). */
const STAFF: AnimDef = {
  walk: { poses: ['stepL', 'stepR'], cycleMs: 900 },
  ready: 'idle',
  attack: 'attack',
  attackMs: 300,
  hit: null,
  hitMs: 180,
  fall: 'fall',
  fallHoldMs: 1100,
  fadeMs: 450,
  blendMs: 90,
};
export const ANIMS: Record<AnimKind, AnimDef> = {
  // A · caminante: pasos arrastrados, lentos.
  walker: {
    walk: { poses: ['stepL', 'idle', 'stepR', 'idle'], cycleMs: 1250 },
    ready: 'idle',
    attack: 'attack',
    attackMs: 320,
    hit: 'hit',
    hitMs: 240,
    fall: 'fall',
    fallHoldMs: 1100,
    fadeMs: 450,
    blendMs: 110,
  },
  // B · corredor: zancadas rápidas (el desplazamiento lateral lo da su vaivén amplio).
  runner: {
    walk: { poses: ['stepL', 'stepR'], cycleMs: 470 },
    ready: 'idle',
    attack: 'attack',
    attackMs: 240,
    hit: 'hit',
    hitMs: 200,
    fall: 'fall',
    fallHoldMs: 1000,
    fadeMs: 420,
    blendMs: 70,
  },
  // C · coloso: pasos pesados.
  brute: {
    walk: { poses: ['stepL', 'idle', 'stepR', 'idle'], cycleMs: 1500 },
    ready: 'idle',
    attack: 'attack',
    attackMs: 420,
    hit: 'hit',
    hitMs: 170,
    fall: 'fall',
    fallHoldMs: 1400,
    fadeMs: 520,
    blendMs: 130,
  },
  // D · lanzador: avanza con el objeto, se planta, recoge, prepara y lanza.
  thrower: {
    walk: { poses: ['approach', 'idle'], cycleMs: 1100 },
    ready: 'idle',
    attack: 'approach',
    attackMs: 300,
    hit: null,
    hitMs: 180,
    fall: 'fall',
    fallHoldMs: 1100,
    fadeMs: 450,
    blendMs: 110,
    pickup: 'pickup',
    windup: 'windup',
    throw: 'throw',
    throwMs: 420,
    pickupMs: 650,
  },
  // Empleados del almacén (0.10).
  worker: STAFF,
  clerk: STAFF,
  // 0.11 · lobo: alterna las dos zancadas; embestida = preparación (agazapado) → salto → aterrizaje.
  // El daño entra al aterrizar (pose de contacto), una sola vez.
  wolf: {
    walk: { poses: ['run1', 'run2'], cycleMs: 380 },
    ready: 'prep',
    attack: 'land',
    attackMs: 260,
    hit: null,
    hitMs: 160,
    fall: 'fall',
    fallHoldMs: 1100,
    fadeMs: 450,
    blendMs: 60,
    leap: 'jump',
    leapAt: 0.55,
  },
  // 0.11 · cazador: paso y espera al avanzar; se planta, alza el arma (aviso), dispara
  // (fogonazo: el disparo sale en esta pose) y se recupera.
  hunter: {
    walk: { poses: ['step', 'wait'], cycleMs: 1300 },
    ready: 'wait',
    attack: 'raise',
    attackMs: 300,
    hit: null,
    hitMs: 180,
    fall: 'fall',
    fallHoldMs: 1200,
    fadeMs: 450,
    blendMs: 90,
    pickup: 'recover',
    windup: 'raise',
    throw: 'fire',
    throwMs: 220,
    pickupMs: 650,
  },
};


/** Pose del ciclo de avance para un tiempo de ciclo `t` (ms). */
export function walkPose(def: AnimDef, t: number): string {
  const n = def.walk.poses.length;
  const k = ((t % def.walk.cycleMs) + def.walk.cycleMs) % def.walk.cycleMs;
  return def.walk.poses[Math.min(n - 1, Math.floor((k / def.walk.cycleMs) * n))];
}

/** Clave de textura de una pose. */
export function poseKey(kind: AnimKind, pose: string): string {
  const v = kind === 'worker' || kind === 'clerk' ? 'v10' : kind === 'wolf' || kind === 'hunter' ? 'v11' : 'v08';
  return `${v}-${kind}-${pose}`;
}
