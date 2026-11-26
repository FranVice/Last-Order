/**
 * Valores ajustables de Last Order. Todo lo que conviene retocar al probar en
 * el móvil vive aquí: velocidades, daño, vida, cadencia y oleadas.
 * Este módulo no depende de Phaser (lo usan también las pruebas).
 */

export type InfectedKind = 'walker' | 'runner' | 'brute';

export interface InfectedStats {
  /** Puntos de vida (un disparo al cuerpo quita 1). */
  hp: number;
  /** Velocidad de avance en metros por segundo. */
  speed: number;
  /** Daño de cada golpe al jugador. */
  damage: number;
  /** Segundos entre golpes cuando ya está encima. */
  attackEvery: number;
  /** Retroceso (metros) al recibir un impacto. */
  knockback: number;
  /** Amplitud del vaivén lateral (unidades de carril). */
  sway: number;
  /** Altura relativa de la figura (1 = caminante). */
  height: number;
  /** Puntos al abatirlo. */
  score: number;
}

export const GAME_CONFIG = {
  /** Resolución lógica del lienzo (vertical). El escalado mantiene la proporción. */
  width: 720,
  height: 1280,

  /** Perspectiva: punto de fuga y suelo del encuadre (coordenadas del lienzo). */
  view: {
    vanishX: 292,
    horizonY: 552,
    /** Distancia focal: a `focal` metros la escala es 1. */
    focal: 6,
    /** Píxeles por metro a escala 1. */
    pxPerMeter: 190,
    /** Altura de los ojos de la cámara sobre el suelo (metros). */
    cameraHeight: 1.65,
    /** Media anchura de la carretera en unidades de carril (−1..1 → metros). */
    laneHalfWidth: 4,
  },

  player: {
    maxHp: 100,
    /** Tiempo mínimo entre disparos (ms). */
    fireCooldownMs: 210,
    /** Daño de un disparo al cuerpo / a la cabeza. */
    bodyDamage: 1,
    headDamage: 3,
    /** Holgura del área de impacto en píxeles (ayuda en pantallas táctiles). */
    touchSlopPx: 14,
    /** Invulnerabilidad breve tras recibir un golpe (ms) para no encadenar golpes en el mismo fotograma. */
    hurtGraceMs: 260,
  },

  spawn: {
    /** Distancia a la que aparecen (metros). */
    farDistance: 46,
    /** Distancia a la que golpean. */
    attackDistance: 1.9,
    /** Margen lateral de aparición (unidades de carril). */
    laneSpread: 0.85,
  },

  waves: {
    /** Pausa entre oleadas (ms). */
    breakMs: 2600,
    baseCount: 5,
    countPerWave: 2,
    /** Intervalo entre apariciones (ms): empieza en `startInterval` y baja hasta `minInterval`. */
    startIntervalMs: 2100,
    minIntervalMs: 650,
    intervalDecay: 0.86,
    /** Multiplicador de velocidad por oleada (se suma). */
    speedPerWave: 0.06,
    maxSpeedBonus: 0.6,
    /** Máximo de infectados vivos a la vez. */
    maxAlive: 9,
  },

  infected: {
    walker: { hp: 3, speed: 1.9, damage: 12, attackEvery: 1.25, knockback: 0.55, sway: 0.05, height: 1, score: 100 },
    runner: { hp: 2, speed: 3.9, damage: 8, attackEvery: 0.9, knockback: 0.9, sway: 0.12, height: 0.86, score: 150 },
    brute: { hp: 8, speed: 1.15, damage: 22, attackEvery: 1.6, knockback: 0.22, sway: 0.03, height: 1.08, score: 300 },
  } satisfies Record<InfectedKind, InfectedStats>,
} as const;

export type GameConfig = typeof GAME_CONFIG;
