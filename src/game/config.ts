/**
 * Valores ajustables de Last Order. Todo lo que conviene retocar al probar en
 * el móvil vive aquí: velocidades, daño, vida, cadencia y oleadas.
 * Este módulo no depende de Phaser (lo usan también las pruebas).
 */

export type InfectedKind = 'walker' | 'runner' | 'brute' | 'thrower';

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

  /** Pistola: cargador y recarga (solo se recarga a cubierto). */
  weapon: {
    magazine: 8,
    /** Tiempo continuo a cubierto para recargar el cargador entero (ms). */
    reloadMs: 950,
  },

  /** Cobertura tras la barrera de hormigón. */
  cover: {
    /** Zona táctil: desde esta Y del lienzo hacia abajo, mantener pulsado = cubrirse. */
    zoneTop: 1090,
    /** Borde superior de la barrera asomado / a cubierto (Y del lienzo). */
    peekTop: 1150,
    coverTop: 690,
    /** Duración de la transición (ms). */
    transitionMs: 170,
    /** Fracción de la transición a partir de la cual los objetos ya rebotan en la barrera. */
    safeAt: 0.6,
  },

  /**
   * Avance entre coberturas. Tras despejar una oleada se puede avanzar a la
   * siguiente posición: más cerca de la instalación los infectados aparecen
   * antes (menos tiempo para reaccionar), pero se puntúa más y se recogen suministros.
   */
  advance: {
    positions: [
      { name: 'Barrera de hormigón', zoom: 1, spawnDistance: 46, scoreMult: 1, heal: 0, flip: false, tint: 0xffffff },
      { name: 'Quitamiedos', zoom: 1.16, spawnDistance: 39, scoreMult: 1.5, heal: 25, flip: true, tint: 0xd8d4cc },
      { name: 'Caseta', zoom: 1.33, spawnDistance: 32, scoreMult: 2, heal: 25, flip: false, tint: 0xf0d2a8 },
    ],
    /** Tiempo para decidir si avanzar al acabar una oleada (ms). */
    offerMs: 6000,
    /** Duración del desplazamiento (ms). */
    transitionMs: 1500,
    /** Deslizamiento hacia arriba desde la barrera para avanzar (px del lienzo). */
    swipePx: 90,
  },

  /** Fogonazo de embestida al recibir un golpe cuerpo a cuerpo. */
  lunge: {
    showMs: 420,
    /** Separación mínima entre fogonazos (ms) para que no canse. */
    minGapMs: 3500,
  },

  /** Objetos lanzados por el infectado lanzador. */
  projectile: {
    damage: 16,
    /** Tiempo de vuelo (ms) desde que suelta el objeto hasta que llega. */
    flightMs: 1250,
    /** Preparación visible antes de lanzar (ms): el aviso para cubrirse. */
    windupMs: 1000,
    /** Pausa entre lanzamientos (ms). */
    cooldownMs: 2600,
    /** Distancia (m) a la que se detiene para lanzar. */
    holdMin: 13,
    holdMax: 19,
    /** Se puede derribar en el aire de un disparo. */
    shootable: true,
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
    /** Máximo de lanzadores vivos a la vez. */
    maxThrowers: 2,
  },

  infected: {
    walker: { hp: 3, speed: 1.9, damage: 12, attackEvery: 1.25, knockback: 0.55, sway: 0.05, height: 1, score: 100 },
    runner: { hp: 2, speed: 3.9, damage: 8, attackEvery: 0.9, knockback: 0.9, sway: 0.12, height: 0.86, score: 150 },
    brute: { hp: 8, speed: 1.15, damage: 22, attackEvery: 1.6, knockback: 0.22, sway: 0.03, height: 1.08, score: 300 },
    thrower: { hp: 3, speed: 1.7, damage: 10, attackEvery: 1.3, knockback: 0.5, sway: 0.04, height: 1.02, score: 250 },
  } satisfies Record<InfectedKind, InfectedStats>,
} as const;

export type GameConfig = typeof GAME_CONFIG;
