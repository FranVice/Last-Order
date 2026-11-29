/**
 * Valores ajustables de Last Order. Todo lo que conviene retocar al probar en
 * el móvil vive aquí: velocidades, daño, vida, cadencia y oleadas.
 * Este módulo no depende de Phaser (lo usan también las pruebas).
 */

export type InfectedKind = 'walker' | 'runner' | 'brute' | 'thrower' | 'hopper' | 'crow' | 'elder';

export interface InfectedStats {
  /** Puntos de vida (un disparo al cuerpo quita 1). */
  hp: number;
  /** Velocidad de avance en metros por segundo. */
  speed: number;
  /** Daño de cada golpe al jugador. */
  damage: number;
  /** Preparación visible de la embestida antes del golpe (ms): margen para responder. */
  prepMs: number;
  /** Recuperación tras un golpe antes de volver a preparar otro (s). */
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
    // Calibrado con el panel 4 de la introducción: el horizonte pasa por la cabeza
    // de la silueta (la carretera se pierde antes tras un cambio de rasante).
    vanishX: 305,
    horizonY: 596,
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
    /** Holgura del área de impacto en píxeles (ayuda en pantallas táctiles). */
    touchSlopPx: 14,
    /** Invulnerabilidad breve tras recibir un golpe (ms): varios golpes nunca caen en el mismo fotograma. */
    hurtGraceMs: 340,
  },

  /**
   * Armas. Todo ajustable: daño, alcance, cadencia, recarga y recuperación.
   * Cambiar de arma a mitad de una recarga la cancela sin transferir balas.
   */
  weapons: {
    /** Tiempo para tener lista el arma tras cambiar (ms). */
    switchMs: 280,
    pistol: {
      label: 'Pistola',
      magazine: 8,
      /** Munición de reserva inicial y máxima. */
      reserve: 32,
      maxReserve: 64,
      fireCooldownMs: 210,
      reloadMs: 1100,
      damage: 1,
      headDamage: 3,
    },
    smg: {
      label: 'Metralleta',
      magazine: 24,
      reserve: 48,
      maxReserve: 96,
      fireCooldownMs: 110,
      reloadMs: 1450,
      damage: 1,
      headDamage: 2.5,
    },
    shotgun: {
      label: 'Escopeta',
      magazine: 5,
      reserve: 10,
      maxReserve: 20,
      fireCooldownMs: 850,
      /** Recarga completa (se cargan todos los cartuchos que quepan de una vez). */
      reloadMs: 1900,
      /** Perdigones por cartucho y radio de dispersión en pantalla (px del lienzo). */
      pellets: 8,
      spreadPx: 92,
      pelletDamage: 1,
      headPelletDamage: 2,
      /** Daño completo hasta `fullRange` m; baja hasta `minFactor` a `falloffRange` m. */
      fullRange: 6,
      falloffRange: 22,
      minFactor: 0.2,
    },
    knife: {
      label: 'Cuchillo',
      damage: 2,
      /** Alcance cuerpo a cuerpo (m). */
      range: 3.4,
      /** Retroceso (m) y tambaleo (ms) del infectado al acertar. */
      knockback: 1.5,
      staggerMs: 650,
      /** Recuperación tras acertar / tras fallar (ms). */
      hitCooldownMs: 380,
      missRecoveryMs: 800,
    },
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
      { name: 'Barrera de hormigón', zoom: 1, spawnDistance: 30, scoreMult: 1, heal: 0, flip: false, tint: 0xffffff },
      { name: 'Quitamiedos', zoom: 1.14, spawnDistance: 26, scoreMult: 1.5, heal: 25, flip: true, tint: 0xd8d4cc },
      { name: 'Caseta', zoom: 1.28, spawnDistance: 22, scoreMult: 2, heal: 25, flip: false, tint: 0xf0d2a8 },
    ],
    /** Tiempo para decidir si avanzar al acabar una oleada (ms). */
    offerMs: 6000,
    /** Duración del desplazamiento (ms). */
    transitionMs: 1500,
    /** Deslizamiento hacia arriba desde la barrera para avanzar (px del lienzo). */
    swipePx: 90,
    /** Suministros al llegar a una cobertura nueva. */
    pistolAmmo: 16,
    shells: 4,
  },

  /**
   * Ataque físico en primera persona (lámina «Embestida»): preparación tenue,
   * golpe al bajar la vida y retirada de vuelta a la vista normal.
   */
  lunge: {
    /** Opacidad máxima del panel de preparación (debe dejar ver al infectado y el aviso). */
    prepAlpha: 0.2,
    /** Duración del fotograma del golpe y de la retirada (ms). */
    hitMs: 230,
    recoverMs: 420,
  },

  /**
   * Mejora de potencia (globo rojo): multiplica el daño real de cada impacto.
   * Nivel 0 = sin mejora. Pistola contra infectado mayor (6 PV): 6 → 4 → 3 disparos.
   */
  power: {
    maxLevel: 3,
    /** Daño de balas (pistola, metralleta) por nivel: ×(1 + bullet·nivel). */
    bullet: 0.5,
    /** Daño de cada perdigón por nivel. */
    pellet: 0.25,
  },

  /** Patio de la casa: globos de suministro, descansos, cuervos y saltadores. */
  patio: {
    /** Puntos (dentro del patio) que hacen aparecer cada globo. */
    rewardScores: [600, 1600, 3200, 5500, 8500],
    /** Tiempo que tarda el globo en caer al suelo (ms). */
    balloonMs: 6000,
    /** Holgura extra de la zona táctil del globo (px del lienzo). */
    balloonSlopPx: 40,
    /** Descanso entre oleadas (ms): margen para recargar. */
    breakMs: 3400,
    /** Salud al despejar cada oleada. */
    waveHeal: 10,
    supply: { pistol: 10, shotgun: 2, smg: 24 },
    /** Distancia de aparición a pie: los pies quedan junto a la fachada. */
    spawnDistance: 25,
    maxAlive: 8,
    maxCrows: 4,
    maxHoppers: 1,
    crow: {
      /** Aviso visible (graznido y anillo) antes del picado (ms). */
      announceMs: 820,
      /** Duración del picado hasta el jugador (ms). */
      diveMs: 950,
      /** Pausa mínima entre el final de un picado y el aviso del siguiente (ms). */
      gapMs: 700,
      /** Vuelo en círculos entre picados (ms). */
      circleMinMs: 1600,
      circleMaxMs: 2600,
      /** Altura de vuelo (m): por encima de los infectados de suelo. */
      height: 3.4,
    },
    hopper: {
      /** Escupitajos antes de lanzarse al cuerpo a cuerpo. */
      spits: 2,
      acidDamage: 18,
      acidFlightMs: 1050,
    },
    elder: {
      /** Retrocede tras un impacto y luego vuelve a presionar. */
      retreatMs: 620,
      retreatSpeed: 1.6,
    },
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
    farDistance: 30,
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
    hopper: { hp: 4, speed: 2.2, damage: 14, prepMs: 700, attackEvery: 1.4, knockback: 0.7, sway: 0.1, height: 0.92, score: 220 },
    crow: { hp: 2, speed: 3.2, damage: 9, prepMs: 820, attackEvery: 1.2, knockback: 0.8, sway: 0.15, height: 0.62, score: 160 },
    elder: { hp: 6, speed: 1.15, damage: 18, prepMs: 1050, attackEvery: 1.7, knockback: 0.4, sway: 0.06, height: 1.04, score: 230 },
    walker: { hp: 3, speed: 1.7, damage: 14, prepMs: 800, attackEvery: 1.4, knockback: 0.55, sway: 0.05, height: 1, score: 100 },
    runner: { hp: 2, speed: 3.4, damage: 9, prepMs: 560, attackEvery: 1.0, knockback: 0.9, sway: 0.12, height: 0.86, score: 150 },
    brute: { hp: 8, speed: 1.05, damage: 24, prepMs: 1000, attackEvery: 1.8, knockback: 0.22, sway: 0.03, height: 1.08, score: 300 },
    thrower: { hp: 3, speed: 1.6, damage: 12, prepMs: 800, attackEvery: 1.4, knockback: 0.5, sway: 0.04, height: 1.02, score: 250 },
  } satisfies Record<InfectedKind, InfectedStats>,
} as const;

export type GameConfig = typeof GAME_CONFIG;
