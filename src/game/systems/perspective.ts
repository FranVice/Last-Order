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
  /**
   * Objeto de cobertura en el suelo (coche, contenedor…): entre `near` y `far` metros ocupa los
   * laterales por debajo del borde (side −1) o por encima (side 1). El borde va de `edgeNear`
   * a `edgeFar` (objetos en diagonal). Los infectados lo rodean por el lado libre.
   */
  blocker?: Blocker;
}

export interface Blocker {
  edgeNear: number;
  edgeFar: number;
  near: number;
  far: number;
  side: -1 | 1;
}

const view: { vanishX: number; horizonY: number; laneHalfWidth: number; roadOffsetM: number; blocker: Blocker | null } = { vanishX: BASE.vanishX, horizonY: BASE.horizonY, laneHalfWidth: BASE.laneHalfWidth, roadOffsetM: 0, blocker: null };
let cameraX = 0;

const FOCAL_PX = BASE.pxPerMeter * BASE.focal;

/** Cambia el punto de fuga de la escena actual (sin argumentos: valores por defecto). */
export function setView(o: ViewOverride = {}): void {
  view.vanishX = o.vanishX ?? BASE.vanishX;
  view.horizonY = o.horizonY ?? BASE.horizonY;
  view.laneHalfWidth = o.laneHalfWidth ?? BASE.laneHalfWidth;
  view.roadOffsetM = o.roadOffsetM ?? 0;
  view.blocker = o.blocker ?? null;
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

/** Margen de entrada/salida (m) del rodeo: se apartan antes de llegar al objeto. */
const BLOCK_RAMP_FAR = 3;
const BLOCK_RAMP_NEAR = 0.4;

/** Peso 0..1 del objeto de cobertura a esa distancia (1 dentro de su tramo). */
export function blockerWeight(distance: number, b: Blocker | null = view.blocker): number {
  if (!b) return 0;
  if (distance > b.far) return Math.max(0, 1 - (distance - b.far) / BLOCK_RAMP_FAR);
  if (distance < b.near) return Math.max(0, 1 - (b.near - distance) / BLOCK_RAMP_NEAR);
  return 1;
}

/**
 * Lateral (m, sin cámara) de un cuerpo de media anchura `half`: si cae dentro del objeto de
 * cobertura, se desplaza al lado libre (gradualmente al acercarse al objeto).
 */
export function avoidLateral(distance: number, lateral: number, half: number, b: Blocker | null = view.blocker): number {
  const w = blockerWeight(distance, b);
  if (!b || w <= 0) return lateral;
  const k = Math.min(1, Math.max(0, (distance - b.near) / Math.max(0.01, b.far - b.near)));
  const edge = b.edgeNear + (b.edgeFar - b.edgeNear) * k;
  const limit = edge - b.side * half;
  const inside = b.side < 0 ? lateral < limit : lateral > limit;
  return inside ? lateral + (limit - lateral) * w : lateral;
}

/** `lane` en −1..1; `distance` en metros delante de la cámara. `half` > 0: cuerpo que rodea el objeto. */
export function project(distance: number, lane: number, half = 0): Projection {
  const d = Math.max(0.35, distance);
  const pxPerMeter = FOCAL_PX / d;
  let world = lane * lateralLimit(d) + view.roadOffsetM * roadWeight(d);
  if (half > 0) world = avoidLateral(d, world, half);
  const lateral = world - cameraX * parallaxFactor(d);
  // Al acercarse, el punto de convergencia pasa del punto de fuga al centro de la pantalla.
  const near = 1 - Math.min(1, d / 14);
  const anchorX = view.vanishX + (CENTER_X - view.vanishX) * near;
  return {
    x: anchorX + lateral * pxPerMeter,
    y: view.horizonY + BASE.cameraHeight * pxPerMeter,
    pxPerMeter,
  };
}

/** Margen (px del lienzo) que se deja entre la cabeza de una figura y el borde del encuadre. */
export const HEAD_MARGIN_PX = 64;

/**
 * Posición horizontal de los pies corregida para que la cabeza quede dentro del encuadre.
 * Al rodear el objeto de cobertura, una figura ancha y cercana (el Coloso junto al murete o
 * al coche) se salía por un lado y su cabeza quedaba fuera de la pantalla: no se le podía
 * apuntar justo cuando se acercaba a golpear. `headOffsetPx` = centro de la cabeza − pies.
 */
export function keepHeadInView(feetX: number, headOffsetPx: number, width: number = GAME_CONFIG.width, margin: number = HEAD_MARGIN_PX): number {
  const head = feetX + headOffsetPx;
  if (head < margin) return feetX + (margin - head);
  if (head > width - margin) return feetX - (head - (width - margin));
  return feetX;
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
