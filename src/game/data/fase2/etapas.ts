/**
 * Fase 2 · camino forestal (0.11): de la puerta trasera del almacén a la entrada del pueblo.
 * Seis fondos en orden (design/v0.11/bosque). Cada encuadre lleva su punto de fuga y su
 * horizonte medidos sobre el camino: los enemigos salen donde nace la pista y bajan por ella.
 *
 *  1. Salida del almacén · hormigón y pista de tierra · zombis conocidos.
 *  2. Curva del pinar     · cámara a un lado de la curva · primera manada de lobos.
 *  3. Cruce del arroyo    · cámara baja · zombis y cuervos.
 *  4. Subida al collado   · entre roca y murete · aparece el cazador.
 *  5. Descenso al pueblo  · vista abierta · manada con cazador y zombis.
 *  6. Entrada del pueblo  · tierra que pasa a adoquín · el oso y sus bandadas (solo aquí).
 *
 * Tipos: A caminante, B corredor, D lanzador, K cuervo, W lobo (en manada, ≥ 3), H cazador.
 */
import type { MissionSpawn, StageDef } from '../../mission.ts';

type S = MissionSpawn;
const A = (lane: number, delayMs: number): S => ({ kind: 'walker', lane, delayMs });
const B = (lane: number, delayMs: number): S => ({ kind: 'runner', lane, delayMs });
const D = (lane: number, delayMs: number): S => ({ kind: 'thrower', lane, delayMs });
const K = (lane: number, delayMs: number): S => ({ kind: 'crow', lane, delayMs });
const H = (lane: number, delayMs: number): S => ({ kind: 'hunter', lane, delayMs });

let packId = 0;
/**
 * Manada: entran juntos (separados unos cientos de ms, nunca como apariciones sueltas). Los
 * carriles se reparten a lo ancho del camino. Mínimo tres lobos.
 */
function W(n: number, delayMs: number, center = 0): S[] {
  const id = ++packId;
  // Repartidos por carriles alternos a lo ancho del camino (seis: ambos bordes y el centro).
  const lanes = [-0.55, 0.05, 0.6, -0.25, 0.35, -0.85];
  return Array.from({ length: Math.max(3, n) }, (_, i) => ({
    kind: 'wolf' as const,
    lane: Math.max(-1, Math.min(1, lanes[i % lanes.length] + center)),
    delayMs: i === 0 ? delayMs : 260 + (i % 2) * 140,
    pack: id,
  }));
}

/** Cobertura del bosque: el talud de la cuneta (del primer plano de cada fondo). */
const bank = (n: number) => ({ cover: `v11-forest-0${n}-cover`, coverName: 'Talud de la cuneta', coverFrame: { peek: 0.12, covered: 0.25 } });

const RAIN_FOG = { fog: 0x4a5866, fogAlpha: 0.45, rain: 3 } as const;

export const FASE2: StageDef[] = [
  {
    id: 'trail',
    phase: 2,
    title: 'Salida del almacén',
    intro: 'Detrás del almacén, el hormigón se acaba. Empieza la pista de tierra hacia el monte.',
    bg: 'v11-forest-01',
    cover: 'v09-barrier-cover',
    coverName: 'Barrera del muelle',
    coverFrame: { peek: 0.12, covered: 0.25 },
    view: { vanishX: 425, horizonY: 470, laneHalfWidth: 2.2, roadOffsetM: -0.25 },
    path: { shift: 0, spread: 0.6 },
    lanes: 3,
    spawnDistance: 20,
    ...RAIN_FOG,
    bgScale: 1.08,
    glow: { x: 30, y: 255, s: 1.3, a: 0.32 },
    maxAlive: 6,
    waveSupply: { pistol: 15, shotgun: 3, heal: 10 },
    waves: [
      {
        banner: 'Camino forestal',
        tip: 'Fase 2. Bajan por la pista de tierra: aprovecha que se amontonan al salir del bosque.',
        spawns: [A(-0.3, 900), A(0.3, 1200), B(0.0, 1500), A(-0.5, 1300), D(0.5, 1800), B(-0.2, 1400), A(0.4, 1300)],
      },
      {
        spawns: [B(-0.4, 800), A(0.2, 1100), B(0.5, 1200), D(-0.5, 1500), A(0.0, 1100), B(0.3, 1200), A(-0.3, 1100), B(0.0, 1200)],
      },
    ],
  },
  {
    id: 'pines',
    phase: 2,
    title: 'Curva del pinar',
    intro: 'La pista se cierra entre pinos. Algo aúlla monte arriba.',
    bg: 'v11-forest-02',
    ...bank(2),
    view: { vanishX: 420, horizonY: 505, laneHalfWidth: 2.6, roadOffsetM: -0.2 },
    path: { shift: 0, spread: 0.65 },
    lanes: 3,
    spawnDistance: 20,
    ...RAIN_FOG,
    bgScale: 1.08,
    maxAlive: 6,
    waveSupply: { pistol: 15, shotgun: 3, heal: 12 },
    waves: [
      {
        banner: 'La manada',
        tip: 'Lobos: llegan en manada y muy rápido. Cuando se agazapan, saltan: dispara antes o cúbrete.',
        spawns: [A(-0.2, 900), B(0.3, 1300), ...W(3, 2400)],
      },
      {
        spawns: [...W(3, 1200, -0.1), A(0.4, 2600), B(-0.4, 1200), ...W(3, 2600, 0.1), A(0.0, 1500)],
      },
    ],
  },
  {
    id: 'stream',
    phase: 2,
    title: 'Cruce del arroyo',
    intro: 'El agua baja crecida bajo el pontón. Cuervos en las ramas.',
    bg: 'v11-forest-03',
    ...bank(3),
    view: { vanishX: 470, horizonY: 476, laneHalfWidth: 3.0, roadOffsetM: -0.4 },
    path: { shift: -0.05, spread: 0.65 },
    lanes: 3,
    spawnDistance: 20,
    ...RAIN_FOG,
    bgScale: 1.08,
    maxAlive: 6,
    waveSupply: { pistol: 15, shotgun: 3, heal: 12 },
    waves: [
      {
        tip: 'Cuervos sobre el arroyo: cuando graznan se lanzan. Dispárales en el picado o cúbrete.',
        spawns: [A(-0.3, 900), K(-1, 1200), B(0.3, 1300), A(0.0, 1200), K(1, 1500), D(0.5, 1600), B(-0.5, 1200), A(0.3, 1100)],
      },
      {
        spawns: [B(0.2, 800), K(1, 1000), A(-0.4, 1100), D(-0.5, 1400), K(-1, 1300), B(0.5, 1100), A(0.0, 1100), K(1, 1400), B(-0.2, 1100), A(0.4, 1100)],
      },
    ],
  },
  {
    id: 'pass',
    phase: 2,
    title: 'Subida al collado',
    intro: 'La pista sube entre la roca y un murete. Un disparo resuena en el valle.',
    bg: 'v11-forest-04',
    ...bank(4),
    view: { vanishX: 310, horizonY: 430, laneHalfWidth: 3.0, roadOffsetM: 0.25 },
    path: { shift: 0.05, spread: 0.6 },
    lanes: 3,
    spawnDistance: 20,
    ...RAIN_FOG,
    bgScale: 1.08,
    maxAlive: 9,
    waveSupply: { pistol: 16, shotgun: 3, heal: 14 },
    waves: [
      {
        banner: 'El cazador',
        tip: 'El cazador se planta y alza la escopeta: cúbrete cuando apunte. De cada tres disparos, uno siempre falla.',
        spawns: [H(0.35, 900), A(-0.4, 2200), B(0.0, 1600), A(0.5, 1500)],
      },
      {
        // 0.11.1: en los últimos tramos, manadas de exactamente seis.
        spawns: [H(-0.4, 800), A(0.3, 1500), ...W(6, 2200), B(-0.2, 2000), H(0.45, 2200), A(0.0, 1400)],
      },
    ],
  },
  {
    id: 'descent',
    phase: 2,
    title: 'Descenso al pueblo',
    intro: 'Abajo, entre olivos, las luces del pueblo. La campana del campanario no suena.',
    bg: 'v11-forest-05',
    ...bank(5),
    view: { vanishX: 380, horizonY: 556, laneHalfWidth: 2.4, roadOffsetM: 0 },
    path: { shift: 0, spread: 0.6 },
    lanes: 3,
    spawnDistance: 20,
    ...RAIN_FOG,
    bgScale: 1.08,
    glow: { x: 455, y: 480, s: 0.9, a: 0.3 },
    maxAlive: 9,
    waveSupply: { pistol: 16, shotgun: 3, heal: 14 },
    waves: [
      {
        spawns: [A(-0.3, 900), ...W(6, 1800), D(0.5, 2400), B(-0.4, 1300), A(0.2, 1200)],
      },
      {
        spawns: [H(0.4, 800), B(-0.3, 1200), A(0.0, 1600), D(-0.5, 1500), B(0.4, 1200), ...W(6, 2600)],
      },
    ],
  },
  {
    id: 'village',
    phase: 2,
    title: 'Entrada del pueblo',
    intro: 'La tierra se vuelve adoquín. Bajo la farola, el camino entre las casas.',
    bg: 'v11-forest-06',
    ...bank(6),
    view: { vanishX: 350, horizonY: 506, laneHalfWidth: 2.4, roadOffsetM: 0 },
    path: { shift: 0, spread: 0.6 },
    lanes: 3,
    spawnDistance: 19,
    ...RAIN_FOG,
    bgScale: 1.08,
    glow: { x: 288, y: 352, s: 1.3, a: 0.36 },
    maxAlive: 7,
    waveSupply: { pistol: 18, shotgun: 4, heal: 20 },
    waves: [
      {
        tip: 'Algo grande rompe ramas detrás de las casas. Recarga y prepárate.',
        spawns: [A(-0.3, 900), K(-1, 1100), B(0.3, 1200), A(0.0, 1200), K(1, 1300), B(-0.4, 1100), A(0.4, 1100)],
      },
      {
        // El oso: punto de control justo antes. Sus bandadas las pide él al retirarse.
        banner: 'El Oso',
        boss: true,
        tip: 'Cuando alce la pata, cúbrete: cada zarpazo quita media vida. Dispárale cuando se retire; las bandadas llegan con él.',
        spawns: [{ kind: 'bear', lane: 0, delayMs: 900 }],
      },
    ],
  },
];

/** Puntos del bosque (Fase 2). */
export type Fase2StageId = 'trail' | 'pines' | 'stream' | 'pass' | 'descent' | 'village';
