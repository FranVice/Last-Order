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

export const PATIO_REWARD_SCORES = [900, 2200, 3900, 6000, 8500] as const;

const PATIO_LINEUPS: readonly InfectedKind[][] = [
  ['walker', 'elder', 'walker', 'elder'],
  ['walker', 'hopper', 'runner', 'walker', 'elder'],
  ['crow', 'walker', 'crow', 'elder', 'runner', 'crow'],
  ['walker', 'runner', 'hopper', 'crow', 'elder', 'walker', 'crow'],
  ['elder', 'runner', 'crow', 'crow', 'crow', 'hopper', 'walker', 'runner'],
  ['brute', 'walker', 'hopper', 'runner', 'crow', 'elder', 'crow', 'walker', 'runner'],
  ['elder', 'crow', 'runner', 'hopper', 'walker', 'crow', 'brute', 'elder', 'crow', 'runner'],
  ['runner', 'crow', 'elder', 'crow', 'crow', 'hopper', 'brute', 'runner', 'walker', 'elder', 'crow'],
  ['walker', 'hopper', 'crow', 'runner', 'elder', 'crow', 'brute', 'runner', 'elder', 'hopper', 'crow', 'runner'],
  ['brute', 'crow', 'crow', 'crow', 'elder', 'runner', 'hopper', 'walker', 'elder', 'brute', 'crow', 'runner', 'hopper', 'crow'],
];

const PATIO_TIPS: Record<number, string> = {
  0: 'Patio de la casa. Dispara a los globos antes de que toquen el suelo.',
  1: 'El saltador escupe ácido. Cúbrete al ver el aviso o dispara al proyectil verde.',
  2: '¡Cuervos infectados! Entran por los lados y atacan en picado.',
  4: 'Se acerca una bandada. Los ataques llegan escalonados.',
  9: 'Última oleada. Aguanta hasta que se despeje la entrada.',
};

export const MISSION_2 = {
  id: 'm2',
  title: 'Patio de la casa',
  waveSupply: { pistol: 12, shotgun: 3 },
  completeText: 'El patio queda en silencio. La puerta de la casa está entreabierta.',
  waves: PATIO_LINEUPS.map((lineup, wave): MissionWave => ({
    tip: PATIO_TIPS[wave],
    spawns: lineup.map((kind, i) => ({
      kind,
      lane: [-0.7, 0.63, -0.12, 0.3, -0.45][i % 5],
      distance: kind === 'crow' ? 24 + (i % 3) * 2 : undefined,
      delayMs: i === 0 ? 400 : kind === 'crow' ? Math.max(440, 940 - wave * 48) : Math.max(550, 1380 - wave * 94),
    })),
  })),
} as const;
