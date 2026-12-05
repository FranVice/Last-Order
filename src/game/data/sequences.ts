/**
 * Carreras y secuencias cinematográficas entre puntos (design/v0.8/GUION_TRANSICIONES.md).
 * No hay vídeos ni fotogramas intermedios en el paquete: se componen con los fondos
 * de cada punto, movimiento de cámara (avance hacia el punto de destino, balanceo de
 * la carrera, retroceso), parallax, lluvia, pasos, respiración y cambios de luz.
 *
 * Durante una secuencia no hay apariciones ni daño, la entrada no dispara ni cambia de
 * cobertura y la vida, la munición y las mejoras se conservan. Se puede saltar: al
 * saltar se aplican igualmente todos sus efectos (punto de control, escena, recompensa).
 * Sin dependencias de motor.
 */
import type { RouteStageId } from '../mission.ts';

export type SequenceId = 'T01' | 'T02' | 'T03' | 'T04';

export interface RunShot {
  /** Fondo que se ve en este plano (clave de textura). */
  bg: string;
  /** Punto del lienzo hacia el que se avanza (la cámara se acerca a él). */
  toward: { x: number; y: number };
  /**
   * Zoom al empezar y al terminar el plano (1 = imagen completa). El plano de llegada
   * termina en el encuadre de juego del punto (su punto de fuga y su escala de fondo),
   * así el paso a jugar no salta. Un plano que continúa la capa anterior (escena del
   * Coloso) parte de donde estaba y solo usa el zoom final.
   */
  zoom: [number, number];
  ms: number;
  /** Balanceo de la carrera (0 = quieto). */
  bob: number;
  /** Tinte de luz del plano (cambios de luz: frío exterior, ámbar tienda, azul almacén). */
  tint?: number;
  /** Lluvia visible en el plano. */
  rain?: boolean;
  /** Rótulo breve que acompaña al plano (subtítulo). */
  caption?: string;
  /** Suceso al empezar el plano. */
  cue?: 'glass' | 'door' | 'roar' | 'breath';
}

export interface SequenceDef {
  id: SequenceId;
  from: RouteStageId;
  /** Punto de llegada; `null` = fin de fase (umbral del almacén). */
  to: RouteStageId | null;
  /** Escena del Coloso antes de la carrera (solo T02). */
  colossus?: boolean;
  shots: RunShot[];
}

export const SEQUENCES: Record<SequenceId, SequenceDef> = {
  // T01: del coche, mirada al contenedor, carrera por el asfalto, llegada y descenso tras la cobertura.
  T01: {
    id: 'T01',
    from: 'car',
    to: 'container',
    shots: [
      { bg: 'v08-car-bg', toward: { x: 430, y: 600 }, zoom: [1, 1.08], ms: 650, bob: 0.2, rain: true, cue: 'breath', caption: 'El contenedor, más adelante. ¡Corre!' },
      { bg: 'v08-car-bg', toward: { x: 392, y: 597 }, zoom: [1.08, 1.75], ms: 1250, bob: 1, rain: true },
      { bg: 'v08-container-bg', toward: { x: 552, y: 628 }, zoom: [1.6, 1.14], ms: 1100, bob: 0.6, rain: true },
    ],
  },
  // T02: el Coloso agarra y desplaza el contenedor; la cámara retrocede; carrera hasta el furgón.
  T02: {
    id: 'T02',
    from: 'container',
    to: 'van',
    colossus: true,
    shots: [
      { bg: 'v08-container-clean', toward: { x: 360, y: 700 }, zoom: [1.14, 0.96], ms: 800, bob: 0.4, rain: true, cue: 'breath', caption: '¡Viene otro! ¡Al furgón!' },
      { bg: 'v08-van-bg', toward: { x: 526, y: 597 }, zoom: [1.8, 1.25], ms: 1050, bob: 1, rain: true, cue: 'roar' },
      { bg: 'v08-van-bg', toward: { x: 526, y: 597 }, zoom: [1.25, 1.14], ms: 900, bob: 0.5, rain: true },
    ],
  },
  // T03: del furgón a la tienda visible al fondo; llegada al murete.
  T03: {
    id: 'T03',
    from: 'van',
    to: 'wall',
    shots: [
      { bg: 'v08-van-bg', toward: { x: 600, y: 590 }, zoom: [1, 1.1], ms: 600, bob: 0.2, rain: true, cue: 'breath', caption: 'La tienda. Hasta el murete, ¡ya!' },
      { bg: 'v08-van-bg', toward: { x: 540, y: 597 }, zoom: [1.1, 1.8], ms: 1150, bob: 1, rain: true },
      { bg: 'v08-wall-bg', toward: { x: 170, y: 597 }, zoom: [1.6, 1.14], ms: 1100, bob: 0.6, rain: true },
    ],
  },
  // T04: carrera al escaparate, el cristal se rompe, interior de la tienda, puerta trasera y almacén.
  T04: {
    id: 'T04',
    from: 'wall',
    to: null,
    shots: [
      { bg: 'v08-wall-bg', toward: { x: 560, y: 520 }, zoom: [1, 1.9], ms: 1300, bob: 1, rain: true, cue: 'breath', caption: '¡Al escaparate!' },
      { bg: 'v08-shop', toward: { x: 360, y: 640 }, zoom: [1.35, 1.05], ms: 1300, bob: 0.9, tint: 0xffe2b8, cue: 'glass' },
      { bg: 'v08-shop', toward: { x: 470, y: 660 }, zoom: [1.05, 1.55], ms: 1300, bob: 0.8, tint: 0xffd9a8, caption: 'La puerta trasera…' },
      { bg: 'v08-warehouse', toward: { x: 470, y: 640 }, zoom: [1.3, 1.08], ms: 2200, bob: 0.15, tint: 0xbcd0ff, cue: 'door', caption: 'El almacén. Grande, oscuro y en silencio.' },
    ],
  },
};

/** Secuencia que sale de un punto (al despejar su última oleada). */
export function sequenceFrom(id: RouteStageId): SequenceDef | null {
  return Object.values(SEQUENCES).find((s) => s.from === id) ?? null;
}

/** Duración total de los planos de una secuencia (ms), sin la escena del Coloso. */
export function sequenceMs(def: SequenceDef): number {
  return def.shots.reduce((n, s) => n + s.ms, 0);
}

/** Escena del Coloso (T02): tiempos (ms desde que empieza) de cada momento. */
export const COLOSSUS_BEATS = {
  /** Sale de la niebla junto al contenedor. */
  appear: 0,
  /** Agarra el lateral. */
  grab: 1300,
  /** Inclina y desplaza el contenedor. */
  shove: 1900,
  /** Fin de la escena: empieza la huida. */
  end: 3300,
} as const;
