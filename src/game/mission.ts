/**
 * Misión 1 «Last Order», organizada por fases:
 *   Fase 1 · carretera y almacén: helicóptero (intro) → carretera de servicio → curva de
 *            acceso → explanada → muelle → almacén (El Encargado).
 *   Fase 2 · camino forestal: de la puerta trasera del almacén a la entrada del pueblo (el oso).
 *
 * Tipos y consultas de la misión. Los datos viven separados:
 *   - data/fase1/          puntos y oleadas de la carretera y el almacén, poses de El Encargado;
 *   - data/fase2/          puntos y oleadas del bosque, poses de lobo, cazador y oso;
 *   - data/comun/          poses y animación de los enemigos A/B/C/D;
 *   - data/sequences.ts    carreras y secuencias entre puntos (las dos fases).
 * Los recursos gráficos siguen la misma división: public/assets/{comun,fase1,fase2}.
 * Sin dependencias de motor.
 */
import type { InfectedKind } from './config.ts';
import { FIRST_INFECTED, FASE1, type Fase1StageId } from './data/fase1/etapas.ts';
import { FASE2, type Fase2StageId } from './data/fase2/etapas.ts';
import type { ViewOverride } from './systems/perspective.ts';
import { DETOUR_STAGES, type DetourStageId } from './data/misiones/misiones.ts';
import type { SkinId, SkinSet } from './data/misiones/skins.ts';

/** Puntos activos: Fase 1 (carretera y almacén) y Fase 2 (camino forestal). */
export type RouteStageId = Fase1StageId | Fase2StageId;
export type { Fase1StageId, Fase2StageId };
/** 0.14 · también los desvíos de las misiones opcionales (nunca son punto de control). */
export type StageId = RouteStageId | DetourStageId;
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
  /** 0.16 · aspecto propio (solo cambia las poses; el comportamiento es el de `kind`). */
  skin?: SkinId;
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
  /** Fase de la misión (1 por defecto; 2 = camino forestal: tienda de nivel 2). */
  phase?: 1 | 2;
  /** 0.14 · luz del fondo (tinte): los desvíos reutilizan fondos de la ruta con otra luz. */
  tint?: number;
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
  /** 0.16 · aspectos de los infectados de la escena por tipo (desvíos con enemigos propios). */
  skins?: SkinSet;
  /** 0.16 · textura de las aves de la escena (murciélagos en el búnker); por defecto, cuervo. */
  birdTexture?: string;
  /** Suministro al despejar cada oleada. */
  waveSupply: { pistol: number; shotgun: number; heal: number };
  waves: MissionWave[];
}

export { FIRST_INFECTED };

/** Flujo activo: Fase 1 (cuatro puntos en la carretera y el almacén) y Fase 2 (seis en el bosque). */
export const STAGES: StageDef[] = [...FASE1, ...FASE2];
export { FASE1, FASE2 };

/** Las fases de la misión, en orden, con sus puntos. */
export const PHASES = [
  { id: 1, title: 'Fase 1 · Carretera y almacén', stages: FASE1 },
  { id: 2, title: 'Fase 2 · Camino forestal', stages: FASE2 },
] as const;

/** Fase a la que pertenece un punto (1 si no se conoce). */
export function phaseOf(id: StageId): 1 | 2 {
  if (FASE2.some((s) => s.id === id)) return 2;
  return DETOUR_STAGES.find((s) => s.id === id)?.phase === 2 ? 2 : 1;
}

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

/** 0.14 · ¿Es un punto de la ruta principal (no un desvío)? */
export function isMainStage(id: StageId): id is RouteStageId {
  return STAGES.some((s) => s.id === id);
}

export function getStage(id: StageId): StageDef {
  return STAGES.find((s) => s.id === id) ?? DETOUR_STAGES.find((s) => s.id === id) ?? STAGES[0];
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
