/**
 * Valores ajustables de Last Order. Todo lo que conviene retocar al probar en
 * el móvil vive aquí: velocidades, daño, vida, cadencia, gestos y escenas.
 * Este módulo no depende de Phaser (lo usan también las pruebas).
 */

export type InfectedKind = 'walker' | 'runner' | 'brute' | 'thrower' | 'spitter' | 'crow' | 'elder' | 'leaper' | 'sleeper' | 'boss';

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
    hurtGraceMs: 420,
  },

  /**
   * Gestos con un pulgar (también con ratón):
   * - toque corto = disparo en el punto tocado (se dispara al soltar);
   * - mantener sin moverse = cubrirse (soltar = asomarse);
   * - deslizar en horizontal = cambiar de cobertura (nunca dispara).
   */
  gesture: {
    /** A partir de este tiempo quieto, la pulsación es «mantener» (cobertura). */
    holdMs: 190,
    /** Movimiento máximo para que siga contando como toque (px del lienzo). */
    tapSlopPx: 26,
    /** Deslizamiento horizontal mínimo para cambiar de cobertura (px del lienzo). */
    swipePx: 70,
    /** El deslizamiento debe ser claramente más horizontal que vertical. */
    swipeRatio: 1.3,
  },

  /** Mirilla: aparece al asomarse; cansancio y heridas la desestabilizan (graduado). */
  aim: {
    /** Tiempo en aparecer al asomarse (ms). */
    showMs: 90,
    /** Oscilación máxima (px del lienzo) por cansancio y por heridas. */
    fatiguePx: 16,
    woundPx: 18,
    /** Cansancio que suma cada disparo y recuperación por segundo (a cubierto / asomado). */
    perShot: 0.09,
    recoverCovered: 0.9,
    recoverPeek: 0.18,
    /** Por debajo de esta vida empiezan a notarse las heridas. */
    woundFromHp: 65,
  },

  /** Posiciones laterales (coberturas) entre las que se desliza el jugador. */
  lanes: {
    /** Separación entre coberturas (m). */
    spacingM: 0.85,
    /** Separación en pantalla del aviso de ácido entre carriles (px del lienzo). */
    screenPx: 250,
    /** Duración del cambio de cobertura (ms). Durante el cambio no se dispara. */
    switchMs: 280,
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
      /** Empieza con 5; la mejora de capacidad lo sube a `upgradedMagazine`. */
      magazine: 5,
      upgradedMagazine: 9,
      /** Munición de reserva inicial y máxima. */
      reserve: 30,
      maxReserve: 60,
      fireCooldownMs: 230,
      reloadMs: 1050,
      damage: 1,
      headDamage: 3,
      /** Disparos explosivos (segunda mejora): radio en metros y daño de la onda. */
      explosiveRadiusM: 1.7,
      explosiveSplash: 1.4,
      /** Daño extra que añade la explosión al objetivo alcanzado. */
      explosiveDirect: 0.6,
    },
    rifle: {
      label: 'Fusil',
      magazine: 30,
      reserve: 60,
      maxReserve: 150,
      /** Ráfaga de 3 por toque: separación entre balas y pausa entre ráfagas. */
      burst: 3,
      burstGapMs: 80,
      fireCooldownMs: 330,
      reloadMs: 1500,
      damage: 1.3,
      headDamage: 3.4,
      /** Dispersión de cada bala de la ráfaga (px del lienzo). */
      spreadPx: 14,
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
      /** Objetivos por golpe. */
      targets: 1,
      /** Retardo desde la pulsación hasta el impacto (ms). */
      windupMs: 0,
    },
    axe: {
      label: 'Hacha',
      damage: 5,
      range: 3.0,
      knockback: 2.6,
      staggerMs: 1000,
      hitCooldownMs: 900,
      missRecoveryMs: 1100,
      /** Barrido: alcanza hasta dos infectados a su alcance. */
      targets: 2,
      windupMs: 170,
    },
  },

  /** Cobertura tras el objeto en primer plano de cada escena. */
  cover: {
    /** Zona táctil: desde esta Y del lienzo hacia abajo, pulsar = cubrirse al instante. */
    zoneTop: 1095,
    /** Borde superior de la cobertura asomado / a cubierto (Y del lienzo). */
    peekTop: 1108,
    coverTop: 690,
    /** Duración de la transición (ms). */
    transitionMs: 170,
    /** Fracción de la transición a partir de la cual los objetos ya rebotan en la cobertura. */
    safeAt: 0.6,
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
   * Turnos de ataque: solo un ataque anunciado (lanzamiento, ácido, salto,
   * picado, embestida del jefe) se prepara a la vez, con una pausa mínima
   * entre el final de uno y el aviso del siguiente.
   */
  director: {
    gapMs: 650,
    /** Separación mínima entre dos golpes cuerpo a cuerpo de infectados distintos (ms). */
    meleeSpacingMs: 700,
  },

  /** Globos de suministro: cada uno trae una mejora concreta (una sola vez). */
  balloon: {
    /** Tiempo que tarda en caer al suelo (ms). */
    fallMs: 7500,
    /** Holgura extra de la zona táctil del globo (px del lienzo). */
    slopPx: 40,
    /** Botiquín y munición del globo azul. */
    supplyHeal: 30,
    supplyPistol: 15,
    supplyShells: 4,
  },

  /** Saltador (patio) y el cadáver de la cama (dormitorio). */
  leaper: {
    /** Postura agachada antes del salto (ms): el aviso. */
    crouchMs: 900,
    /** Duración del salto hasta el jugador (ms). */
    leapMs: 480,
    /** Aturdido tras estrellarse contra la cobertura (ms): ventana para castigarlo. */
    stunMs: 1300,
    /** Carrera lateral entre saltos (ms). */
    scuttleMinMs: 1300,
    scuttleMaxMs: 2200,
    /** Distancia desde la que salta (m). */
    leapFrom: 6,
  },

  /** Infectado que escupe ácido. */
  spitter: {
    /** Escupitajo directo: lo detiene la cobertura. */
    spitDamage: 16,
    spitWindupMs: 950,
    spitFlightMs: 900,
    /** Bola en arco: cae en tu posición; la cobertura no protege, hay que cambiar de posición. */
    lobDamage: 24,
    lobWindupMs: 1050,
    lobFlightMs: 1350,
    /** Charco que deja la bola (ms) y daño por segundo si te quedas en él. */
    puddleMs: 2600,
    puddleDps: 12,
    cooldownMs: 2300,
    /** Distancia a la que se planta (m). */
    holdMin: 11,
    holdMax: 15,
  },

  /** Cuervos: aviso y picado (de uno en uno). */
  crow: {
    announceMs: 820,
    diveMs: 950,
    circleMinMs: 1800,
    circleMaxMs: 3000,
    height: 3.4,
  },

  /** Infectado mayor: retrocede tras un impacto y después de cada golpe, y vuelve a presionar. */
  elder: {
    retreatMs: 620,
    retreatSpeed: 1.6,
    /** Tras golpear se aparta este tiempo antes de volver. */
    backoffMs: 900,
  },

  /** Primer jefe: jugador de fútbol americano infectado. */
  boss: {
    name: 'El Defensa',
    hp: 64,
    /** Distancia desde la que prepara la embestida (m). */
    chargeFrom: 11,
    /** Aviso con el hombro bajado (ms): primeras embestidas, normal y con poca vida. */
    prepLearnMs: 1650,
    prepMs: 1150,
    prepEnragedMs: 900,
    /** Embestidas «de aprendizaje» con aviso largo. */
    learnCharges: 2,
    /** Duración de la carrera hasta el jugador (ms). */
    chargeMs: 560,
    damage: 30,
    /** Aturdido tras chocar contra la cobertura (ms) y daño extra mientras dura. */
    stunMs: 1500,
    stunBonus: 1.5,
    /** Retirada para tomar distancia (ms): la ventana para disparar o recargar. */
    retreatMs: 2900,
    retreatEnragedMs: 2300,
    retreatTo: 14,
    /** Por debajo de esta fracción de vida acelera. */
    enrageAt: 0.5,
    /** El casco reduce el daño a la cabeza (multiplica el daño de cabeza). */
    helmet: 0.75,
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
    maxAlive: 8,
    /** Máximo de lanzadores vivos a la vez. */
    maxThrowers: 2,
  },

  infected: {
    walker: { hp: 3, speed: 1.7, damage: 14, prepMs: 800, attackEvery: 1.4, knockback: 0.55, sway: 0.05, height: 1, score: 100 },
    runner: { hp: 2, speed: 3.4, damage: 9, prepMs: 600, attackEvery: 1.0, knockback: 0.9, sway: 0.12, height: 0.86, score: 150 },
    brute: { hp: 8, speed: 1.05, damage: 24, prepMs: 1000, attackEvery: 1.8, knockback: 0.22, sway: 0.03, height: 1.08, score: 300 },
    thrower: { hp: 3, speed: 1.6, damage: 12, prepMs: 800, attackEvery: 1.4, knockback: 0.5, sway: 0.04, height: 1.02, score: 250 },
    elder: { hp: 8, speed: 1.25, damage: 18, prepMs: 1050, attackEvery: 2.1, knockback: 0.45, sway: 0.06, height: 1.04, score: 260 },
    spitter: { hp: 4, speed: 1.5, damage: 12, prepMs: 850, attackEvery: 1.5, knockback: 0.6, sway: 0.05, height: 0.98, score: 240 },
    leaper: { hp: 5, speed: 2.6, damage: 20, prepMs: 900, attackEvery: 1.6, knockback: 0.7, sway: 0.1, height: 0.92, score: 260 },
    sleeper: { hp: 9, speed: 2.4, damage: 22, prepMs: 900, attackEvery: 1.6, knockback: 0.5, sway: 0.1, height: 0.94, score: 400 },
    crow: { hp: 2, speed: 3.2, damage: 9, prepMs: 820, attackEvery: 1.2, knockback: 0.8, sway: 0.15, height: 0.62, score: 160 },
    boss: { hp: 64, speed: 2.2, damage: 30, prepMs: 1150, attackEvery: 2.5, knockback: 0.1, sway: 0.02, height: 1.16, score: 3000 },
  } satisfies Record<InfectedKind, InfectedStats>,
} as const;

export type GameConfig = typeof GAME_CONFIG;
