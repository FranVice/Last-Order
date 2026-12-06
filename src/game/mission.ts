/**
 * Misión 1 «Last Order» · Fase 1 (0.8): de la carretera al umbral del almacén.
 *   helicóptero (intro) → coche abandonado → contenedor → furgón volcado →
 *   murete frente a la tienda → escaparate → tienda → umbral del almacén.
 *
 * Tipos y consultas de la misión. Los datos viven separados:
 *   - data/route.ts        puntos de cobertura y sus 13 oleadas (flujo activo);
 *   - data/sequences.ts    carreras y secuencias cinematográficas entre puntos;
 *   - data/animations.ts   poses y tiempos de animación de los enemigos;
 *   - data/legacyStages.ts escenas de la 0.7 (casa rural), fuera del flujo activo.
 * Sin dependencias de motor.
 */
import type { InfectedKind } from './config.ts';
import { FIRST_INFECTED, ROUTE } from './data/route.ts';
import { FOREST, type ForestStageId } from './data/forest.ts';
import { LEGACY_STAGES } from './data/legacyStages.ts';
import type { ViewOverride } from './systems/perspective.ts';

/** Puntos activos: Fase 1 (carretera y almacén) y Fase 2 (camino forestal, 0.11). */
export type RouteStageId = 'car' | 'container' | 'van' | 'wall' | 'warehouse' | ForestStageId;
/** Escenas de la 0.7, archivadas (se conservan para reutilizarlas). */
export type LegacyStageId = 'road' | 'salon' | 'bedroom' | 'patio';
export type StageId = RouteStageId | LegacyStageId;
export type RewardId = 'capacity' | 'explosive' | 'supply';

export interface MissionSpawn {
  kind: InfectedKind;
  /** Carril −1..1 (cuervos: lado de entrada). */
  lane: number;
  /** Retardo desde la aparición anterior (ms). */
  delayMs: number;
  /** Distancia de aparición (m). Si falta, la de la escena. */
  distance?: number;
  /** Jefe final de la fase (Coloso): mucha más vida, barra de jefe y presentación propia. */
  elite?: boolean;
  /** Manada (lobos): los miembros de una misma manada entran juntos aunque haya muchos vivos. */
  pack?: number;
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
  /** Suceso guionizado al despejar la oleada (no cuenta para despejarla). */
  event?: 'colossus';
}

export interface StageDef {
  id: StageId;
  /** Fase de la misión (1 por defecto; 2 = camino forestal: tienda de nivel 2). */
  phase?: 1 | 2;
  title: string;
  /** Texto de la tarjeta de transición al entrar. */
  intro: string;
  bg: string;
  cover: string;
  coverName: string;
  /** Capa de oclusión: el objeto de cobertura recortado, en su sitio del fondo (px del lienzo). */
  occluder?: { key: string; x: number; y: number };
  /**
   * Encuadre a cubierto (0.8): la cámara se acerca al objeto real del fondo. (x, y) es un punto
   * del borde superior del objeto en coordenadas del fondo; queda centrado a la altura `screenY`.
   */
  coverView?: { x: number; y: number; zoom: number; screenY: number };
  /**
   * Cobertura en primer plano (0.9.1: capó, barrera): fracción de la pantalla que ocupa,
   * asomado (disparando) y a cubierto. Sin `coverView` ni capa de oclusión: el escenario
   * queda despejado y la cobertura no tapa a los infectados.
   */
  coverFrame?: { peek: number; covered: number };
  /** Encuadre: punto de fuga (interiores centrados). */
  view?: ViewOverride;
  /** Reparto de los carriles de aparición sobre el asfalto libre: carril = carril·spread + shift. */
  path?: { shift: number; spread: number };
  /** Número de coberturas laterales entre las que deslizarse. */
  lanes: number;
  spawnDistance: number;
  /** Tono de la niebla y si llueve dentro. */
  fog: number;
  fogAlpha: number;
  rain: number;
  /** Escala del fondo (margen para el desplazamiento lateral). */
  bgScale: number;
  /** Luz ámbar (farola, escaparate): posición, tamaño e intensidad. */
  glow?: { x: number; y: number; s: number; a: number };
  /** Máximo de infectados vivos a la vez en este punto. */
  maxAlive?: number;
  /** Suministro al despejar cada oleada. */
  waveSupply: { pistol: number; shotgun: number; heal: number };
  waves: MissionWave[];
}

export { FIRST_INFECTED };

/** Flujo activo: Fase 1 (cuatro puntos en la carretera y el almacén) y Fase 2 (seis en el bosque). */
export const STAGES: StageDef[] = [...ROUTE, ...FOREST];
export { FOREST };
/** Escenas archivadas de la 0.7 (no se usan en el flujo activo). */
export { LEGACY_STAGES };

export const MISSION = {
  id: 'm1',
  title: 'Misión 1 · Fases 1 y 2 · De la carretera a la entrada del pueblo',
  completeText: 'El oso queda tendido en el barro, a las puertas del pueblo. Sobre los tejados ya no graznan los cuervos. Bajo la farola empieza el adoquín: la radio pide seguir hacia la plaza.',
  /** Destino siguiente de la ruta (almacén → bosque → pueblo → autopista → ciudad). */
  next: 'Pueblo',
} as const;

export function isRouteStage(id: unknown): id is RouteStageId {
  return typeof id === 'string' && STAGES.some((s) => s.id === id);
}

export function stageIndex(id: StageId): number {
  return STAGES.findIndex((s) => s.id === id);
}

export function getStage(id: StageId): StageDef {
  return STAGES.find((s) => s.id === id) ?? LEGACY_STAGES.find((s) => s.id === id) ?? STAGES[0];
}

export function nextStage(id: StageId): StageDef | null {
  const i = stageIndex(id);
  return i < 0 ? null : STAGES[i + 1] ?? null;
}

/** Oleada global (1..TOTAL_WAVES) de la oleada `wave` (índice 0) del punto `id`. */
export function globalWave(id: StageId, wave: number): number {
  let n = 0;
  for (const s of STAGES) {
    if (s.id === id) return n + wave + 1;
    n += s.waves.length;
  }
  return wave + 1;
}

/** Índice de la oleada del jefe en el flujo activo (−1: la Fase 1 no tiene jefe). */
export const BOSS_WAVE = STAGES.flatMap((s) => s.waves).findIndex((wv) => wv.boss);

/** Total de oleadas del flujo activo (13 en la Fase 1). */
export const TOTAL_WAVES = STAGES.reduce((n, s) => n + s.waves.length, 0);
