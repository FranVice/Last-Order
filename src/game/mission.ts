/**
 * Misión 1 «Carretera de servicio»: oleadas guionizadas (no aleatorias) para que
 * el ritmo y la enseñanza de cada arma sean siempre iguales.
 * Sin dependencias de motor.
 */
import type { InfectedKind } from './config.ts';

export interface MissionSpawn {
  kind: InfectedKind;
  /** Carril −1..1. */
  lane: number;
  /** Retardo desde la aparición anterior (ms). */
  delayMs: number;
  /** Distancia de aparición (m). Si falta, la de la posición actual. */
  distance?: number;
}

export interface MissionWave {
  spawns: MissionSpawn[];
  /** Consejo breve al empezar la oleada. */
  tip?: string;
}

/**
 * El primer infectado aparece exactamente donde estaba la silueta del último
 * fotograma de la introducción (pies en x≈300, y≈660 del lienzo).
 */
export const FIRST_INFECTED: MissionSpawn = { kind: 'walker', lane: -0.03, delayMs: 0, distance: 29.4 };

export const MISSION_1 = {
  id: 'm1',
  title: 'Carretera de servicio',
  /** Munición que se recoge al despejar cada oleada. */
  waveSupply: { pistol: 6, shotgun: 1 },
  completeText: 'La carretera hasta la caseta está despejada. La radio sigue en silencio.',
  waves: [
    {
      tip: 'Pistola equipada. Toca al infectado para disparar; a la cabeza hace más daño.',
      spawns: [FIRST_INFECTED],
    },
    {
      tip: 'Escopeta disponible: cambia de arma abajo a la izquierda. Rinde más de cerca.',
      spawns: [
        { kind: 'walker', lane: -0.55, delayMs: 700 },
        { kind: 'walker', lane: 0.5, delayMs: 2200 },
        { kind: 'walker', lane: -0.15, delayMs: 2000 },
        { kind: 'walker', lane: 0.65, delayMs: 1800 },
      ],
    },
    {
      tip: 'Vienen en grupo: un cartucho de escopeta puede alcanzar a varios.',
      spawns: [
        { kind: 'walker', lane: -0.18, delayMs: 600 },
        { kind: 'walker', lane: 0.0, delayMs: 220 },
        { kind: 'walker', lane: 0.18, delayMs: 220 },
        { kind: 'runner', lane: 0.55, delayMs: 3200 },
        { kind: 'walker', lane: -0.6, delayMs: 1600 },
      ],
    },
    {
      tip: 'Si alguno llega hasta ti, el cuchillo (abajo a la derecha) corta su embestida.',
      spawns: [
        { kind: 'thrower', lane: 0.45, delayMs: 600 },
        { kind: 'walker', lane: -0.4, delayMs: 1800 },
        { kind: 'runner', lane: 0.1, delayMs: 2200 },
        { kind: 'walker', lane: 0.7, delayMs: 1900 },
        { kind: 'walker', lane: -0.7, delayMs: 1500 },
      ],
    },
    {
      spawns: [
        { kind: 'brute', lane: 0.05, delayMs: 600 },
        { kind: 'runner', lane: -0.6, delayMs: 2000 },
        { kind: 'walker', lane: 0.55, delayMs: 1500 },
        { kind: 'runner', lane: 0.35, delayMs: 1700 },
        { kind: 'walker', lane: -0.25, delayMs: 1500 },
      ],
    },
    {
      tip: 'Última oleada antes de la caseta.',
      spawns: [
        { kind: 'brute', lane: -0.3, delayMs: 600 },
        { kind: 'thrower', lane: 0.6, delayMs: 900 },
        { kind: 'runner', lane: 0.2, delayMs: 1800 },
        { kind: 'walker', lane: -0.65, delayMs: 1200 },
        { kind: 'walker', lane: 0.4, delayMs: 1200 },
        { kind: 'runner', lane: -0.1, delayMs: 1500 },
        { kind: 'walker', lane: 0.7, delayMs: 1300 },
      ],
    },
  ] satisfies MissionWave[],
} as const;

export type Mission = typeof MISSION_1 | typeof MISSION_2;

/*
 * Misión 2 «Patio de la casa»: diez oleadas guionizadas. Cada una enseña o
 * combina algo: primero el infectado mayor, luego el saltador (ácido), los
 * cuervos (picado por turnos), carriles, bandadas y por fin todo junto.
 * Los cuervos entran por el lateral indicado (`lane` −1 izquierda / 1 derecha).
 */
type S = MissionSpawn;
const w = (lane: number, delayMs: number): S => ({ kind: 'walker', lane, delayMs });
const el = (lane: number, delayMs: number): S => ({ kind: 'elder', lane, delayMs });
const ru = (lane: number, delayMs: number): S => ({ kind: 'runner', lane, delayMs });
const ho = (lane: number, delayMs: number): S => ({ kind: 'hopper', lane, delayMs });
const br = (lane: number, delayMs: number): S => ({ kind: 'brute', lane, delayMs });
const cr = (side: -1 | 1, delayMs: number): S => ({ kind: 'crow', lane: side, delayMs });

export const PATIO_WAVES: MissionWave[] = [
  {
    tip: 'Patio de la casa. El infectado mayor aguanta varios disparos y retrocede al recibirlos.',
    spawns: [w(-0.45, 500), el(0.35, 2400), w(0.65, 3600), w(-0.15, 3000)],
  },
  {
    tip: 'Saltador: cuando el anillo verde se llena, escupe ácido. Cúbrete o revienta el proyectil de un disparo.',
    spawns: [w(-0.6, 500), ho(0.45, 1800), w(0.6, 4200), el(-0.3, 3200), w(0.1, 2600)],
  },
  {
    tip: 'Cuervos: entran por los lados y graznan antes de lanzarse en picado. Dispárales o córtalos con el cuchillo.',
    spawns: [w(0.3, 500), cr(-1, 2200), w(-0.5, 3000), cr(1, 3600), el(0.5, 2400), cr(-1, 3200)],
  },
  {
    tip: 'El saltador se queda en su carril mientras los de suelo avanzan por el otro.',
    spawns: [ho(-0.62, 500), w(0.5, 1500), ru(0.62, 2400), w(0.25, 2000), el(-0.1, 2300), cr(1, 2400), ho(0.6, 2600)],
  },
  {
    tip: 'Se acerca una bandada: atacan de uno en uno, con un graznido antes de cada picado.',
    spawns: [w(-0.4, 500), el(0.4, 1800), cr(-1, 2600), cr(1, 700), cr(-1, 700), cr(1, 700), ru(0.2, 2600), w(-0.6, 1800)],
  },
  {
    tip: 'Un bruto con corredores. El saltador cubre su avance con ácido.',
    spawns: [br(0.0, 500), ru(-0.6, 1700), ru(0.6, 1200), ho(0.5, 1800), w(-0.3, 1700), ru(0.2, 1500), cr(1, 1800), el(-0.5, 1600)],
  },
  {
    tip: 'Atacan por la izquierda y luego por la derecha. Aprovecha las pausas para recargar.',
    spawns: [
      w(-0.72, 500), ru(-0.6, 900), el(-0.5, 1100),
      w(0.72, 5200), ho(0.62, 900), ru(0.5, 1000),
      cr(-1, 5000), cr(1, 800), br(0.0, 1200),
    ],
  },
  {
    tip: 'Cuervos y suelo a la vez: elige qué amenaza va primero.',
    spawns: [cr(-1, 500), w(0.3, 1100), cr(1, 1500), ru(-0.4, 1200), cr(-1, 1500), el(0.5, 1300), ho(-0.6, 1400), cr(1, 1400), ru(0.2, 1200), w(-0.2, 1200)],
  },
  {
    tip: 'Más presión. Todo lo que has visto, combinado.',
    spawns: [br(-0.2, 500), ru(0.5, 1100), cr(1, 1100), cr(-1, 900), ho(0.6, 1200), el(-0.5, 1100), ru(-0.1, 1000), cr(1, 1200), w(0.4, 1000), ru(-0.6, 1000), el(0.2, 1100), cr(-1, 1000)],
  },
  {
    tip: 'Última oleada. Aguanta hasta despejar la entrada de la casa.',
    spawns: [
      br(0.3, 500), el(-0.5, 1000), cr(-1, 1000), cr(1, 600), cr(-1, 600), ho(-0.6, 1100), ru(0.5, 900),
      ru(-0.2, 900), br(-0.4, 1300), cr(1, 1000), el(0.5, 900), w(0.0, 900), ho(0.6, 1000), cr(-1, 900), ru(0.3, 800), cr(1, 900),
    ],
  },
];

export const MISSION_2 = {
  id: 'm2',
  title: 'Patio de la casa',
  completeText: 'El patio queda en silencio. La puerta de la casa está entreabierta y dentro hay una luz encendida.',
  waveSupply: { pistol: 10, shotgun: 2 },
  waves: PATIO_WAVES,
} as const;
