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

export type SequenceId = 'T01' | 'T02' | 'T03' | 'T04' | 'T05' | 'T06' | 'T07' | 'T08' | 'T09' | 'T10' | 'T11' | 'T12';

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
  cue?: 'glass' | 'door' | 'roar' | 'breath' | 'crows';
}

export interface SequenceDef {
  id: SequenceId;
  from: RouteStageId;
  /** Punto de llegada; `null` = fin de fase (umbral del almacén, entrada del pueblo). */
  to: RouteStageId | null;
  /** Escena del Coloso antes de la carrera (solo T02). */
  colossus?: boolean;
  /** No sale sola al despejar el punto: la lanza el jugador (T05, «Entrar en el almacén»). */
  manual?: boolean;
  /** Cierra la misión: al terminar, resumen final (T12, entrada del pueblo). */
  end?: boolean;
  shots: RunShot[];
}

export const SEQUENCES: Record<SequenceId, SequenceDef> = {
  // T01: del coche, mirada a la barrera, carrera por el asfalto, llegada y descenso tras la cobertura.
  T01: {
    id: 'T01',
    from: 'car',
    to: 'container',
    shots: [
      { bg: 'v09-car-bg', toward: { x: 380, y: 560 }, zoom: [1.08, 1.14], ms: 650, bob: 0.2, rain: true, cue: 'breath', caption: 'Una barrera, más adelante. ¡Corre!' },
      { bg: 'v09-car-bg', toward: { x: 370, y: 548 }, zoom: [1.14, 1.8], ms: 1250, bob: 1, rain: true },
      { bg: 'v09-barrier-bg', toward: { x: 400, y: 578 }, zoom: [1.6, 1.08], ms: 1100, bob: 0.6, rain: true },
    ],
  },
  // T02: el Coloso llega a la barrera y la parte; la cámara retrocede; carrera hasta el furgón.
  T02: {
    id: 'T02',
    from: 'container',
    to: 'van',
    colossus: true,
    shots: [
      { bg: 'v09-barrier-bg', toward: { x: 380, y: 680 }, zoom: [1.08, 0.96], ms: 800, bob: 0.4, rain: true, cue: 'breath', caption: '¡Viene otro! ¡Al furgón!' },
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
  // T05 (0.9.1): con el fusil, del umbral al interior del almacén; la puerta se cierra detrás y algo aletea arriba.
  T05: {
    id: 'T05',
    from: 'wall',
    to: 'warehouse',
    manual: true,
    shots: [
      { bg: 'v08-warehouse', toward: { x: 346, y: 792 }, zoom: [1.08, 1.3], ms: 1500, bob: 0.7, tint: 0xbcd0ff, cue: 'breath', caption: 'Hacia dentro. Despacio.' },
      { bg: 'v08-warehouse', toward: { x: 346, y: 792 }, zoom: [1.3, 1.45], ms: 1300, bob: 0.25, tint: 0xa8bce8, cue: 'door', caption: 'La puerta se cierra a tu espalda.' },
      { bg: 'v08-warehouse', toward: { x: 346, y: 792 }, zoom: [1.45, 1.55], ms: 1700, bob: 0.1, tint: 0xbcd0ff, cue: 'crows', caption: 'Algo aletea entre las vigas…' },
    ],
  },
  // T06 (0.11): almacén despejado; por la puerta de atrás, al exterior. Empieza la Fase 2 (camino forestal).
  T06: {
    id: 'T06',
    from: 'warehouse',
    to: 'trail',
    shots: [
      { bg: 'v08-warehouse', toward: { x: 346, y: 792 }, zoom: [1.55, 1.25], ms: 1500, bob: 0.15, tint: 0xbcd0ff, cue: 'breath', caption: 'Silencio. Por la puerta de atrás, el bosque.' },
      { bg: 'v08-warehouse', toward: { x: 346, y: 792 }, zoom: [1.25, 1.9], ms: 1300, bob: 0.8, tint: 0xa8bce8, cue: 'door' },
      { bg: 'v11-forest-01', toward: { x: 425, y: 470 }, zoom: [1.5, 1.08], ms: 2000, bob: 0.3, rain: true, caption: 'Fase 2 · Camino forestal' },
    ],
  },
  // T07–T11 (0.11): carreras por la pista entre los seis puntos del bosque.
  T07: {
    id: 'T07',
    from: 'trail',
    to: 'pines',
    shots: [
      { bg: 'v11-forest-01', toward: { x: 425, y: 520 }, zoom: [1.08, 1.75], ms: 1300, bob: 1, rain: true, cue: 'breath', caption: 'Pista arriba, ¡corre!' },
      { bg: 'v11-forest-02', toward: { x: 420, y: 505 }, zoom: [1.6, 1.08], ms: 1100, bob: 0.6, rain: true },
    ],
  },
  T08: {
    id: 'T08',
    from: 'pines',
    to: 'stream',
    shots: [
      { bg: 'v11-forest-02', toward: { x: 430, y: 560 }, zoom: [1.08, 1.75], ms: 1300, bob: 1, rain: true, cue: 'breath', caption: 'Se oye agua. El arroyo.' },
      { bg: 'v11-forest-03', toward: { x: 470, y: 476 }, zoom: [1.6, 1.08], ms: 1100, bob: 0.6, rain: true, cue: 'crows' },
    ],
  },
  T09: {
    id: 'T09',
    from: 'stream',
    to: 'pass',
    shots: [
      { bg: 'v11-forest-03', toward: { x: 520, y: 540 }, zoom: [1.08, 1.75], ms: 1300, bob: 1, rain: true, cue: 'breath', caption: 'Cruza el pontón. Hacia el collado.' },
      { bg: 'v11-forest-04', toward: { x: 310, y: 430 }, zoom: [1.6, 1.08], ms: 1100, bob: 0.6, rain: true },
    ],
  },
  T10: {
    id: 'T10',
    from: 'pass',
    to: 'descent',
    shots: [
      { bg: 'v11-forest-04', toward: { x: 320, y: 500 }, zoom: [1.08, 1.75], ms: 1300, bob: 1, rain: true, cue: 'breath', caption: 'Arriba del todo… luces abajo.' },
      { bg: 'v11-forest-05', toward: { x: 380, y: 556 }, zoom: [1.6, 1.08], ms: 1300, bob: 0.5, rain: true },
    ],
  },
  T11: {
    id: 'T11',
    from: 'descent',
    to: 'village',
    shots: [
      { bg: 'v11-forest-05', toward: { x: 385, y: 640 }, zoom: [1.08, 1.75], ms: 1300, bob: 1, rain: true, cue: 'breath', caption: 'Cuesta abajo, hasta las primeras casas.' },
      { bg: 'v11-forest-06', toward: { x: 350, y: 506 }, zoom: [1.6, 1.08], ms: 1200, bob: 0.6, rain: true, cue: 'roar' },
    ],
  },
  // T12 (0.11): el oso cae; la cámara entra por la calle empedrada. Fin del camino forestal.
  T12: {
    id: 'T12',
    from: 'village',
    to: null,
    end: true,
    shots: [
      { bg: 'v11-forest-06', toward: { x: 345, y: 600 }, zoom: [1.08, 1.5], ms: 1900, bob: 0.5, rain: true, cue: 'breath', caption: 'Adoquines bajo la farola. El pueblo.' },
      { bg: 'v11-forest-06', toward: { x: 345, y: 580 }, zoom: [1.5, 2.1], ms: 2200, bob: 0.2, rain: true, tint: 0xffe2c0, caption: 'Fin del camino forestal' },
    ],
  },
};

/** Secuencia que sale sola de un punto al despejar su última oleada (no las que lanza el jugador). */
export function sequenceFrom(id: RouteStageId): SequenceDef | null {
  return Object.values(SEQUENCES).find((s) => s.from === id && !s.manual) ?? null;
}

/** Duración total de los planos de una secuencia (ms), sin la escena del Coloso. */
export function sequenceMs(def: SequenceDef): number {
  return def.shots.reduce((n, s) => n + s.ms, 0);
}

/** Escena del Coloso (T02): tiempos (ms desde que empieza) de cada momento. */
export const COLOSSUS_BEATS = {
  /** Sale de la niebla por el asfalto. */
  appear: 0,
  /** Llega a la barrera y alza los brazos. */
  grab: 1300,
  /** Parte la barrera de un golpe. */
  shove: 1900,
  /** Fin de la escena: empieza la huida. */
  end: 3300,
} as const;
