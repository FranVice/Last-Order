/**
 * Valores ajustables de Last Order. Todo lo que conviene retocar al probar en
 * el móvil vive aquí: velocidades, daño, vida, cadencia, gestos y escenas.
 * Este módulo no depende de Phaser (lo usan también las pruebas).
 */

export type InfectedKind = 'walker' | 'runner' | 'brute' | 'thrower' | 'crow' | 'worker' | 'clerk' | 'foreman' | 'wolf' | 'hunter' | 'bear';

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

  /**
   * 0.13 · franja superior reservada al HUD (salud, monedas y barra del jefe), en px del lienzo.
   * Nada que haya que ver o tocar (cuervos, sus avisos, el aviso del oso) se dibuja por encima
   * de esta línea; la barra del jefe vive dentro de la franja y nunca tapa el escenario.
   */
  hud: {
    reserveTop: 280,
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
      /** Empieza con 15; la mejora de capacidad lo sube a `upgradedMagazine`. */
      magazine: 15,
      upgradedMagazine: 20,
      /** Munición de reserva inicial y máxima. */
      reserve: 45,
      maxReserve: 90,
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
      magazine: 50,
      reserve: 100,
      maxReserve: 250,
      /** Ráfaga de 3 por toque: separación entre balas y pausa entre ráfagas. */
      burst: 3,
      burstGapMs: 80,
      fireCooldownMs: 330,
      reloadMs: 1500,
      damage: 1.3,
      headDamage: 3.4,
      /** Dispersión de cada bala de la ráfaga (px del lienzo). */
      spreadPx: 14,
      /** Mejoras equipables (Armamento): dos huecos. */
      extMagMagazine: 65,
      extMagReloadMult: 1.25,
      compensatorSpreadMult: 0.4,
      reloadKitMult: 0.65,
    },
    /** Ametralladora (Armamento, tienda posterior): ráfagas largas, mucho consumo, recarga lenta. */
    mg: {
      label: 'Ametralladora',
      magazine: 40,
      upgradedMagazine: 55,
      reserve: 80,
      maxReserve: 220,
      burst: 5,
      burstGapMs: 70,
      fireCooldownMs: 420,
      reloadMs: 2700,
      damage: 1.1,
      headDamage: 2.8,
      spreadPx: 24,
    },
    /** Munición especial del fusil (kits de Armamento). Cada bala aplica como máximo un efecto. */
    special: {
      /** Punta hueca: multiplica el daño al cuerpo de caminantes y corredores (no al Coloso). */
      hollowBodyMult: 2,
      /** Explosiva: daño de área pequeño alrededor del impacto (m y daño en el centro). */
      explosiveRadiusM: 1.2,
      explosiveSplash: 1.0,
      /** Perforante: fracción del daño al segundo infectado alineado y tolerancia lateral (px). */
      pierceFactor: 0.6,
      pierceSlopPx: 26,
    },
    /** Granada: radio (m), daño en el centro y en el borde, tiempo de vuelo y fracción contra Colosos. */
    grenade: {
      radiusM: 2.8,
      centerDamage: 7,
      edgeDamage: 1.2,
      flightMs: 650,
      bruteFactor: 0.45,
      max: 2,
    },
    shotgun: {
      label: 'Escopeta',
      magazine: 10,
      reserve: 20,
      maxReserve: 40,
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
      /** Daño a colosos; a los infectados normales los abate en `hits` golpes. */
      damage: 2,
      hits: 3,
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
      hits: 2,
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

  /** Cuervos: aviso y picado (de uno en uno). */
  crow: {
    announceMs: 820,
    diveMs: 950,
    circleMinMs: 1800,
    circleMaxMs: 3000,
    height: 3.4,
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

  /**
   * 0.10 · El Encargado (jefe del almacén, oleada 17). Se esconde tras su cajón a media
   * distancia, se asoma, prepara el gesto (aviso), lanza una herramienta y vuelve a agacharse.
   * Solo recibe daño a la vista. Mientras está oculto salen empleados por los pasillos.
   */
  foreman: {
    name: 'El Encargado',
    /** Distancia del cajón (m) y carril (−1..1): a un lado, centro de pantalla despejado. */
    distance: 9.5,
    lane: 0.5,
    /** Al asomarse se aparta del cajón hacia el centro (m). */
    peekOffsetM: 0.55,
    /** Presentación (alerta con la llave) antes del primer ciclo (ms). */
    introMs: 1700,
    /** Oculto tras el cajón (ms, aleatorio entre ambos). */
    hiddenMinMs: 2600,
    hiddenMaxMs: 3400,
    peekMs: 700,
    riseMs: 260,
    /** Aviso antes de soltar: nunca baja de `prepEnragedMs`. */
    prepMs: 900,
    prepEnragedMs: 700,
    releaseMs: 180,
    followMs: 420,
    crouchMs: 300,
    /** Con esta fracción de vida acorta el aviso y la espera oculto. */
    enrageAt: 0.4,
    hitMs: 220,
    /**
     * Empleados (0.11.1): como mucho una tanda por cada vez que se esconde. Sale de uno en uno
     * el primer tercio del combate previsto (`expectedMs`), de dos en dos el segundo y de tres en
     * tres después (umbrales en ms de combate activo). Entradas separadas `batchGapMs` para que
     * se lean las siluetas; como mucho `maxStaff` a la vez (si no cabe la tanda, espera).
     */
    expectedMs: 42000,
    batchAtMs: [14000, 28000] as const,
    batchGapMs: 380,
    maxStaff: 4,
    staffDistance: 8.5,
    staffLane: 0.92,
    staffInnerLane: 0.55,
    /** Tamaño real del cajón (m). */
    crateW: 1.15,
    crateH: 1.05,
  },

  /**
   * 0.11 · camino forestal. Lobos en manada (≥ 3), zombi cazador con fallo deliberado y el
   * oso infectado, solo en la entrada del pueblo.
   */
  wolf: {
    /** Tramo final de la embestida: a partir de esta fracción de la preparación, salto. */
    leapAt: 0.55,
    /** Pose de aterrizaje (contacto: el daño entra aquí, una vez). */
    landMs: 260,
    /** Mínimo de lobos por manada. */
    packMin: 3,
    /** Se agazapa y salta desde aquí (m): de más lejos que un infectado (se le ve venir). */
    attackDistance: 3.2,
    /** Hasta dónde llega el salto (m, solo visual): se echa encima de la cámara. */
    leapTo: 1.7,
  },
  hunter: {
    /** Distancia a la que se planta (m). */
    holdMin: 11,
    holdMax: 15,
    /** Arma alzada (aviso) antes del disparo (ms). */
    aimMs: 1050,
    /** Pose de disparo (fogonazo) y de recuperación (ms). */
    fireMs: 220,
    recoverMs: 650,
    /** Pausa entre disparos (ms). */
    cooldownMs: 2300,
    /** Vuelo del perdigón hasta el jugador (ms) y daño si no te cubres. */
    flightMs: 360,
    damage: 15,
    /** Un fallo deliberado por cada bloque de tantos disparos. */
    block: 3,
  },
  bear: {
    name: 'El Oso',
    /**
     * Vida: calibrada con el daño real de las armas (pistola 1 cuerpo / 3 cabeza, fusil ráfaga
     * de 3 × 1,3–3,4, escopeta 8 perdigones de cerca). Con la pistola son ~60 impactos y con
     * el fusil ~15 ráfagas: varios ciclos de aproximación y retirada.
     */
    hp: 110,
    /** Fracción del daño de la escopeta (los perdigones apenas atraviesan el pelaje). */
    shotgunFactor: 0.45,
    /** Daño a la cabeza (el cráneo es duro). */
    headFactor: 0.8,
    /** Aparece al fondo (m) y golpea desde aquí. */
    enterDistance: 17,
    swipeDistance: 2.6,
    /** Velocidad de aproximación y de retirada (m/s). */
    approachSpeed: 2.6,
    retreatSpeed: 3.2,
    /** Hasta dónde se retira (m). */
    retreatTo: 15,
    introMs: 1500,
    /**
     * Pata alzada (aviso) antes del zarpazo (ms) y con poca vida. 0.13.2: 0 = sin aviso, ataca en
     * cuanto se arrima (sin indicador, sin tinte rojo ni sonido previo). Solo libra quien ya
     * está a cubierto.
     */
    raiseMs: 0,
    raiseEnragedMs: 0,
    swipeMs: 360,
    /** Apoyo tras el zarpazo (ms): ventana para castigarle de cerca. */
    supportMs: 1100,
    /**
     * 0.13 · dos zarpazos independientes por acercamiento: aviso → zarpazo 1 → apoyo corto
     * (`betweenSwipesMs`) → aviso completo → zarpazo 2 → apoyo → retirada → recuperación.
     * Cada uno se esquiva por separado (cubrirse) y aplica daño una sola vez.
     */
    swipesPerVisit: 2,
    betweenSwipesMs: 700,
    /** Fracción de la vida máxima del jugador que quita cada zarpazo conectado. */
    swipeFraction: 0.5,
    enrageAt: 0.4,
    /** Cuervos por bandada al retirarse (y el máximo de cuervos a la vez). */
    flock: 3,
    maxCrows: 4,
    hitMs: 160,
  },

  /** Coloso final de la fase (oleada 13): jefe con barra, mucha más vida que un coloso normal. */
  colossus: {
    name: 'El Coloso',
    /** Vida ×2,5 la de un coloso normal (12 → 30): diez veces la de un caminante. */
    hpMult: 2.5,
    sizeMult: 1.18,
    /**
     * 0.13 · golpe del Coloso jefe ×2 el de un coloso normal (24 → 48; antes ×1,25 = 30: 1,6
     * veces el daño anterior). Dos golpes seguidos dejan al jugador al borde; tres matan.
     */
    damageMult: 2,
    /** Golpes contra la barrera de hormigón hasta romperla (intacta → agrietada → destruida). */
    barrierHits: 3,
    /**
     * Tramo final: con esta fracción de vida o menos avanza más rápido. El aviso del golpe
     * (preparación) no se acorta: ningún ataque es inevitable.
     */
    finalStretchAt: 0.35,
    /** 0.13.2 · sin aviso del golpe (ni sonido, ni tinte, ni aviso de la barrera). */
    warn: false,
    finalSpeedMult: 1.35,
    /**
     * 0.11.1 · Furia de los colosos (normales y jefe): tras `rageAfterMs` de encuentro activo
     * (desde que aparece; se congela con la pausa) se detiene, ruge y se tiñe (`rageTellMs`) y
     * después avanza `rageSpeedMult` veces más rápido. Golpe y aviso no cambian de ritmo.
     */
    rageAfterMs: 9000,
    rageTellMs: 900,
    rageSpeedMult: 2.2,
  },

  spawn: {
    /** Distancia a la que aparecen (metros). */
    farDistance: 30,
    /** Distancia a la que golpean. */
    attackDistance: 1.9,
  },

  /**
   * 0.14 · Rex, pastor belga malinois con chaleco táctico: compañero permanente. Espera
   * abajo a un lado y nunca tapa objetivos ni bloquea disparos. Interviene solo (con
   * `autoThreshold` amenazas cerca) o con la orden del botón de huella (tecla H). Una
   * intervención abate a un infectado normal, hiere a uno especial y solo distrae a un jefe
   * (nunca lo elimina). Recuperación compartida entre el ataque automático y el manual.
   */
  rex: {
    /** Recuperación tras cada intervención (ms). */
    cooldownMs: 30000,
    /** Con la mejora «Recuperación rápida». */
    fastCooldownMs: 21000,
    /** Ataque automático activado por defecto (se puede quitar en Opciones). */
    autoDefault: true,
    /** Amenazas cercanas que lanzan el ataque automático. */
    autoThreshold: 4,
    /** «Cercana»: a esta distancia o menos (m). */
    nearM: 12,
    /** Alcance máximo de una orden manual (m). */
    rangeM: 22,
    /** Duración de cada estado de la intervención (ms). La mordida cae al empezar ATTACK + impactAtMs. */
    alertMs: 260,
    runMs: 520,
    jumpMs: 260,
    attackMs: 420,
    impactAtMs: 140,
    returnMs: 560,
    /** Pose de descanso tras volver (ms) antes de quedar en guardia con la recuperación en marcha. */
    restMs: 2600,
    /** Daño a un enemigo especial (fracción de su vida máxima) sin y con «Entrenamiento táctico». */
    specialFraction: 0.35,
    tacticalSpecialFraction: 0.55,
    /** Distracción de un jefe compatible (ms) sin y con «Entrenamiento táctico». */
    bossDistractMs: 1800,
    tacticalBossDistractMs: 2800,
    /** Sin «Chaleco reforzado», morder a un especial alarga la recuperación (contragolpe). */
    bruisedExtraMs: 6000,
    /** «Ataque múltiple»: objetivos por intervención. */
    multiTargets: 2,
    /** Tamaño de Rex en reposo (fracción del ancho del lienzo). */
    restWidth: 0.2,
  },

  /**
   * 0.14 · Comandante Vega (radio del centro de operaciones). Ventana discreta arriba con
   * subtítulos; nunca detiene el combate. Cola con prioridad, cadencia y deduplicación.
   */
  radio: {
    /** Tiempo mínimo entre dos mensajes normales (ms). Los críticos solo esperan a `criticalGapMs`. */
    gapMs: 2600,
    criticalGapMs: 600,
    /** Un mismo aviso (misma clave) no se repite antes de este tiempo (ms). */
    dedupeMs: 22000,
    /** Mensajes en espera como máximo (se descartan los de menor prioridad). */
    maxQueue: 4,
    /** Un mensaje en espera caduca a los… (ms). Los de misión no caducan. */
    staleMs: 9000,
    /** Duración en pantalla: base + por carácter (ms), con tope. */
    baseMs: 2200,
    perCharMs: 42,
    maxMs: 7500,
    /** Munición: aviso cuando la reserva del arma activa baja de… */
    lowReserve: 10,
  },

  /** 0.14 · Misiones narrativas opcionales (desvíos). */
  sideMissions: {
    /** Tiempo para decidir (ms): sin respuesta, se sigue la ruta (rechazo implícito, sin castigo). */
    decideMs: 20000,
    /**
     * 0.15 · «Señal de emergencia» (ambulancia). Recompensa moderada (una sola vez, nunca
     * duplicada) y escolta de los dos sanitarios en la evacuación.
     */
    ambulancia: {
      reward: { coins: 60, pistol: 15, shotgun: 4, heal: 25 },
      /** Vida de cada sanitario durante la evacuación. */
      allyHp: 60,
      /** Daño por segundo de cada infectado que alcanza a un sanitario. */
      allyDps: 14,
      /** Contacto: diferencia de distancia (m) y de carril (−1..1) para considerar que lo alcanza. */
      contactM: 1.3,
      contactLane: 0.38,
      /** Lo que tardan los sanitarios en llegar al punto seguro andando sin parar (ms). */
      escortMs: 22000,
    },
    /**
     * 0.16 · «Rescate de supervivientes» (casa): madre e hijo bajan la ladera hasta ti. El niño
     * aguanta algo menos y el camino es más corto que la evacuación de la ambulancia.
     */
    casa: {
      reward: { coins: 75, pistol: 15, shotgun: 4, heal: 30 },
      allyHp: 55,
      escortMs: 20000,
    },
  },

  waves: {
    /** Máximo de infectados vivos a la vez. */
    maxAlive: 8,
    /** Máximo de lanzadores vivos a la vez. */
    maxThrowers: 2,
  },

  infected: {
    walker: { hp: 3, speed: 1.7, damage: 14, prepMs: 800, attackEvery: 1.4, knockback: 0.55, sway: 0.05, height: 1, score: 100 },
    runner: { hp: 2, speed: 3.4, damage: 9, prepMs: 600, attackEvery: 1.0, knockback: 0.9, sway: 0.22, height: 0.86, score: 150 },
    // 0.13.2 · sin aviso: golpea en cuanto se arrima (prepMs mínimo; ni tinte, ni panel, ni sonido).
    brute: { hp: 12, speed: 1.0, damage: 24, prepMs: 1, attackEvery: 1.9, knockback: 0.2, sway: 0.03, height: 1.08, score: 300 },
    thrower: { hp: 3, speed: 1.6, damage: 12, prepMs: 800, attackEvery: 1.4, knockback: 0.5, sway: 0.04, height: 1.02, score: 250 },
    crow: { hp: 2, speed: 3.2, damage: 9, prepMs: 820, attackEvery: 1.2, knockback: 0.8, sway: 0.15, height: 0.62, score: 160 },
    // 0.10 · almacén: empleados zombi (operario y empleada) y El Encargado.
    worker: { hp: 3, speed: 1.9, damage: 14, prepMs: 800, attackEvery: 1.4, knockback: 0.55, sway: 0.05, height: 1.02, score: 120 },
    clerk: { hp: 3, speed: 2.1, damage: 12, prepMs: 750, attackEvery: 1.3, knockback: 0.6, sway: 0.06, height: 0.97, score: 120 },
    foreman: { hp: 42, speed: 0, damage: 0, prepMs: 850, attackEvery: 0, knockback: 0, sway: 0, height: 1.1, score: 2500 },
    // 0.11 · bosque: lobo (rápido, embestida muy veloz), cazador (dispara) y el oso (jefe).
    wolf: { hp: 2.5, speed: 6.2, damage: 12, prepMs: 520, attackEvery: 1.2, knockback: 0.55, sway: 0.12, height: 0.5, score: 140 },
    hunter: { hp: 4, speed: 1.4, damage: 12, prepMs: 800, attackEvery: 1.4, knockback: 0.35, sway: 0.03, height: 1.0, score: 200 },
    bear: { hp: 110, speed: 2.6, damage: 50, prepMs: 1150, attackEvery: 0, knockback: 0, sway: 0, height: 1.0, score: 4000 },
  } satisfies Record<InfectedKind, InfectedStats>,
} as const;

export type GameConfig = typeof GAME_CONFIG;
