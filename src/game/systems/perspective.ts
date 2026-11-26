/**
 * Proyección de cámara estenopeica sencilla: convierte la posición de un
 * infectado en la carretera (distancia y carril) en coordenadas y escala
 * del lienzo. Sin Phaser, para poder probarla aislada.
 */
import { GAME_CONFIG } from '../config.ts';

const V = GAME_CONFIG.view;
const FOCAL_PX = V.pxPerMeter * V.focal;
const CENTER_X = GAME_CONFIG.width / 2;

export interface Projection {
  /** Posición de los pies en el lienzo. */
  x: number;
  y: number;
  /** Píxeles por metro a esa distancia. */
  pxPerMeter: number;
}

/** Desplazamiento lateral máximo (m) a una distancia dada: se cierran hacia el jugador al acercarse. */
export function lateralLimit(distance: number): number {
  return Math.min(V.laneHalfWidth, 0.2 * distance + 0.05);
}

/** `lane` en −1..1; `distance` en metros delante de la cámara. */
export function project(distance: number, lane: number): Projection {
  const d = Math.max(0.35, distance);
  const pxPerMeter = FOCAL_PX / d;
  const lateral = lane * lateralLimit(d);
  // Al acercarse, el punto de convergencia pasa del punto de fuga al centro de la pantalla.
  const near = 1 - Math.min(1, d / 14);
  const anchorX = V.vanishX + (CENTER_X - V.vanishX) * near;
  return {
    x: anchorX + lateral * pxPerMeter,
    y: V.horizonY + V.cameraHeight * pxPerMeter,
    pxPerMeter,
  };
}

/**
 * Distancia del suelo bajo un punto del lienzo (para colocar el impacto de un
 * disparo fallido). Devuelve `null` por encima del horizonte.
 */
export function groundDistanceAt(y: number): number | null {
  const dy = y - V.horizonY;
  if (dy <= 2) return null;
  return (V.cameraHeight * FOCAL_PX) / dy;
}
