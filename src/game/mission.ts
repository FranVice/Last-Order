/**
 * Misión 1 «Last Order»: un recorrido guionizado por escenas.
 *   helicóptero (intro) → carretera de servicio → salón → dormitorio → patio → jefe.
 * Cada escena tiene su fondo, su cobertura, su encuadre y sus oleadas. Las
 * oleadas no son aleatorias: el ritmo y la enseñanza de cada mecánica son
 * siempre iguales. Sin dependencias de motor.
 */
import type { InfectedKind } from './config.ts';

export type StageId = 'road' | 'salon' | 'bedroom' | 'patio';
export type RewardId = 'capacity' | 'explosive' | 'supply';

export interface MissionSpawn {
  kind: InfectedKind;
  /** Carril −1..1 (cuervos: lado de entrada). */
  lane: number;
  /** Retardo desde la aparición anterior (ms). */
  delayMs: number;
  /** Distancia de aparición (m). Si falta, la de la escena. */
  distance?: number;
}

export interface MissionWave {
  spawns: MissionSpawn[];
  /** Consejo breve al empezar la oleada. */
  tip?: string;
  /** Globo de suministro que aparece al empezar la oleada (una sola vez por partida). */
  balloon?: RewardId;
  /** Arma o equipo que se recoge al empezar la oleada. */
  grant?: 'shotgun' | 'axe';
  /** Oleada del jefe: punto de control justo antes. */
  boss?: boolean;
  /** Título del aviso de oleada. */
  banner?: string;
}

export interface StageDef {
  id: StageId;
  title: string;
  /** Texto de la tarjeta de transición al entrar. */
  intro: string;
  bg: string;
  cover: string;
  coverName: string;
  /** Encuadre: punto de fuga (interiores centrados). */
  view?: { vanishX?: number; horizonY?: number; laneHalfWidth?: number };
  /** Número de coberturas laterales entre las que deslizarse. */
  lanes: number;
  spawnDistance: number;
  /** Tono de la niebla y si llueve dentro. */
  fog: number;
  fogAlpha: number;
  rain: number;
  /** Escala del fondo (margen para el desplazamiento lateral). */
  bgScale: number;
  /** Suministro al despejar cada oleada. */
  waveSupply: { pistol: number; shotgun: number; heal: number };
  waves: MissionWave[];
}

/**
 * El primer infectado aparece exactamente donde estaba la silueta del último
 * fotograma de la introducción (pies en x≈300, y≈660 del lienzo).
 */
export const FIRST_INFECTED: MissionSpawn = { kind: 'walker', lane: -0.03, delayMs: 0, distance: 29.4 };

type S = MissionSpawn;
const w = (lane: number, delayMs: number, distance?: number): S => ({ kind: 'walker', lane, delayMs, distance });
const ru = (lane: number, delayMs: number): S => ({ kind: 'runner', lane, delayMs });
const th = (lane: number, delayMs: number): S => ({ kind: 'thrower', lane, delayMs });
const el = (lane: number, delayMs: number, distance?: number): S => ({ kind: 'elder', lane, delayMs, distance });
const le = (lane: number, delayMs: number): S => ({ kind: 'leaper', lane, delayMs });
const sp = (lane: number, delayMs: number): S => ({ kind: 'spitter', lane, delayMs });
const cr = (side: -1 | 1, delayMs: number): S => ({ kind: 'crow', lane: side, delayMs });

export const STAGES: StageDef[] = [
  {
    id: 'road',
    title: 'Carretera de servicio',
    intro: 'La carretera de servicio. La radio calla.',
    bg: 'bg',
    cover: 'cover',
    coverName: 'Barrera de hormigón',
    lanes: 3,
    spawnDistance: 28,
    fog: 0x6f7880,
    fogAlpha: 0.7,
    rain: 2,
    bgScale: 1.22,
    waveSupply: { pistol: 8, shotgun: 2, heal: 0 },
    waves: [
      {
        tip: 'Toca al infectado para disparar. A la cabeza hace más daño.',
        spawns: [FIRST_INFECTED],
      },
      {
        tip: 'Cinco balas por cargador. Cuando se vacíe, pulsa para recargar (o mantén pulsado para cubrirte: recarga a cubierto).',
        spawns: [w(-0.5, 900), w(0.45, 2300), w(-0.1, 2400)],
      },
      {
        tip: 'Desliza a un lado para cambiar de cobertura. Si alguien prepara un lanzamiento, mantén pulsado para cubrirte.',
        balloon: 'capacity',
        spawns: [th(0.45, 900), w(-0.45, 2400), w(0.2, 2600), ru(-0.6, 2400)],
      },
      {
        tip: 'Escopeta en la caseta: cambia de arma abajo a la izquierda. Rinde de cerca y alcanza a varios.',
        grant: 'shotgun',
        spawns: [w(-0.2, 800), w(0.0, 260), w(0.2, 260), ru(0.55, 2600), w(-0.6, 1500), th(-0.5, 1800), ru(0.3, 1600)],
      },
    ],
  },
  {
    id: 'salon',
    title: 'Salón de la casa rural',
    intro: 'La casa rural. La luz sigue encendida y la chimenea aún humea.',
    bg: 'bg-salon',
    cover: 'cover-sofa',
    coverName: 'Sofá volcado',
    view: { vanishX: 360, horizonY: 610, laneHalfWidth: 2.2 },
    lanes: 2,
    spawnDistance: 8.8,
    fog: 0x3a3028,
    fogAlpha: 0.12,
    rain: 0,
    bgScale: 1.2,
    waveSupply: { pistol: 10, shotgun: 2, heal: 15 },
    waves: [
      {
        banner: 'Dos infectados mayores',
        grant: 'axe',
        tip: 'Dos infectados mayores: aguantan más, se acercan y retroceden. Apunta a la cabeza y recarga cuando se aparten.',
        spawns: [el(-0.45, 900, 8.6), el(0.5, 1500, 9.2)],
      },
    ],
  },
  {
    id: 'bedroom',
    title: 'Dormitorio',
    intro: 'El dormitorio del fondo. Hay alguien en la cama.',
    bg: 'bg-bedroom',
    cover: 'cover-nightstand',
    coverName: 'Mesita de noche',
    view: { vanishX: 360, horizonY: 610, laneHalfWidth: 2.4 },
    lanes: 1,
    spawnDistance: 6.5,
    fog: 0x262c38,
    fogAlpha: 0.1,
    rain: 0,
    bgScale: 1.08,
    waveSupply: { pistol: 10, shotgun: 2, heal: 20 },
    waves: [
      {
        banner: 'No está muerto',
        tip: 'Cuando se agache, va a saltar: mantén pulsado para cubrirte tras la mesita.',
        spawns: [{ kind: 'sleeper', lane: 0, delayMs: 0, distance: 6.2 }],
      },
    ],
  },
  {
    id: 'patio',
    title: 'Patio trasero',
    intro: 'El patio trasero. Llueve sobre la piedra y algo golpea el portón.',
    bg: 'bg-patio',
    cover: 'cover-wall',
    coverName: 'Murete de piedra',
    lanes: 3,
    spawnDistance: 22,
    fog: 0x55667e,
    fogAlpha: 0.5,
    rain: 3,
    bgScale: 1.22,
    waveSupply: { pistol: 10, shotgun: 2, heal: 10 },
    waves: [
      {
        tip: 'Globo de suministro: dispárale. Después prueba los disparos explosivos contra el grupo.',
        balloon: 'explosive',
        spawns: [w(-0.3, 1200), w(-0.1, 300), w(0.15, 300), w(0.5, 1800), w(-0.6, 1600)],
      },
      {
        banner: 'Saltadores',
        tip: 'Saltador: se agacha antes de saltar. Cúbrete justo entonces y dispárale cuando caiga aturdido.',
        spawns: [le(0.3, 900), w(-0.5, 2200), w(0.6, 2600), le(-0.4, 3600)],
      },
      {
        banner: 'Escupen ácido',
        tip: 'Escupidor: el escupitajo directo (anillo verde) lo para la cobertura. Si marca el suelo bajo ti, desliza a otra posición.',
        spawns: [sp(0.45, 900), w(-0.4, 2600), w(0.1, 2600), sp(-0.55, 4200)],
      },
      {
        banner: 'Todo a la vez',
        tip: 'Saltadores, ácido y cuervos. Uno ataca cada vez: atiende al aviso.',
        balloon: 'supply',
        spawns: [le(-0.4, 900), sp(0.55, 1800), w(0.1, 1800), cr(-1, 2000), w(-0.6, 2000), le(0.4, 2600), cr(1, 2400), ru(0.2, 1800), w(-0.2, 1600)],
      },
      {
        boss: true,
        banner: 'El Defensa',
        tip: 'Embiste con el hombro. Cúbrete cuando lo baje; dispárale y recarga mientras retrocede.',
        spawns: [{ kind: 'boss', lane: 0, delayMs: 600, distance: 21 }],
      },
    ],
  },
];

export const MISSION = {
  id: 'm1',
  title: 'Misión 1 · La casa de la montaña',
  completeText: 'El Defensa ya no se levanta. Con el fusil al hombro, sales por el portón del patio: la radio vuelve a sonar entre la estática.',
} as const;

export function stageIndex(id: StageId): number {
  return STAGES.findIndex((s) => s.id === id);
}

export function getStage(id: StageId): StageDef {
  return STAGES[stageIndex(id)] ?? STAGES[0];
}

export function nextStage(id: StageId): StageDef | null {
  return STAGES[stageIndex(id) + 1] ?? null;
}

/** Índice de la oleada del jefe en el patio. */
export const BOSS_WAVE = getStage('patio').waves.findIndex((wv) => wv.boss);

/** Total de oleadas de la misión (para el resumen). */
export const TOTAL_WAVES = STAGES.reduce((n, s) => n + s.waves.length, 0);
