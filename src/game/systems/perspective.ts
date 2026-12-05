/**
 * Proyección de cámara estenopeica sencilla: convierte la posición de un
 * infectado (distancia y carril) en coordenadas y escala del lienzo.
 * Sin Phaser, para poder probarla aislada.
 *
 * Cada escena puede mover el punto de fuga (interiores centrados) y la cámara
 * se desplaza en horizontal al cambiar de cobertura. Lo cercano «te sigue»
 * (a menos de ~3 m no se desplaza): quien te ataca sigue delante de ti.
 */
import { GAME_CONFIG } from '../config.ts';

const BASE = GAME_CONFIG.view;
const CENTER_X = GAME_CONFIG.width / 2;

export interface ViewOverride {
  vanishX?: number;
  horizonY?: number;
  laneHalfWidth?: number;
  /**
   * Desplazamiento lateral del camino (m) respecto a la cámara: en los puntos de la 0.8
   * el objeto de cobertura está a un lado y el asfalto libre al otro. Se aplica a media
   * y larga distancia y se anula al acercarse (quien ataca acaba delante del jugador).
   */
  roadOffsetM?: number;
}

const view: { vanishX: number; horizonY: number; laneHalfWidth: number; roadOffsetM: number } = { vanishX: BASE.vanishX, horizonY: BASE.horizonY, laneHalfWidth: BASE.laneHalfWidth, roadOffsetM: 0 };
let cameraX = 0;

const FOCAL_PX = BASE.pxPerMeter * BASE.focal;

/** Cambia el punto de fuga de la escena actual (sin argumentos: valores por defecto). */
export function setView(o: ViewOverride = {}): void {
  view.vanishX = o.vanishX ?? BASE.vanishX;
  view.horizonY = o.horizonY ?? BASE.horizonY;
  view.laneHalfWidth = o.laneHalfWidth ?? BASE.laneHalfWidth;
  view.roadOffsetM = o.roadOffsetM ?? 0;
}

/** Peso del desplazamiento del camino a una distancia: 0 a menos de 2,5 m, 1 a partir de 6,5 m. */
export function roadWeight(distance: number): number {
  return Math.min(1, Math.max(0, (distance - 2.5) / 4));
}

export function currentView(): Readonly<typeof view> {
  return view;
}

/** Desplazamiento lateral de la cámara en metros (posición de cobertura). */
export function setCameraX(m: number): void {
  cameraX = m;
}

export function getCameraX(): number {
  return cameraX;
}

/** Cuánto afecta el desplazamiento de cámara a algo a esa distancia (0 cerca, 1 lejos). */
export function parallaxFactor(distance: number): number {
  return Math.min(1, Math.max(0, (distance - 3) / 6));
}

export interface Projection {
  /** Posición de los pies en el lienzo. */
  x: number;
  y: number;
  /** Píxeles por metro a esa distancia. */
  pxPerMeter: number;
}

/** Desplazamiento lateral máximo (m) a una distancia dada: se cierran hacia el jugador al acercarse. */
export function lateralLimit(distance: number): number {
  return Math.min(view.laneHalfWidth, 0.2 * distance + 0.05);
}

/** `lane` en −1..1; `distance` en metros delante de la cámara. */
export function project(distance: number, lane: number): Projection {
  const d = Math.max(0.35, distance);
  const pxPerMeter = FOCAL_PX / d;
  const lateral = lane * lateralLimit(d) + view.roadOffsetM * roadWeight(d) - cameraX * parallaxFactor(d);
  // Al acercarse, el punto de convergencia pasa del punto de fuga al centro de la pantalla.
  const near = 1 - Math.min(1, d / 14);
  const anchorX = view.vanishX + (CENTER_X - view.vanishX) * near;
  return {
    x: anchorX + lateral * pxPerMeter,
    y: view.horizonY + BASE.cameraHeight * pxPerMeter,
    pxPerMeter,
  };
}

/**
 * Distancia del suelo bajo un punto del lienzo (para colocar el impacto de un
 * disparo fallido). Devuelve `null` por encima del horizonte.
 */
export function groundDistanceAt(y: number): number | null {
  const dy = y - view.horizonY;
  if (dy <= 2) return null;
  return (BASE.cameraHeight * FOCAL_PX) / dy;
}
