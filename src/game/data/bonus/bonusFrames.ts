/**
 * 0.13 · Bonus Track «Dead Man's Carnival»: geometría del arte preparado con
 * tools/v13_prepare_bonus.py (public/assets/bonus). Coordenadas normalizadas 0..1 del sprite
 * salvo donde se indica px del lienzo (720×1280).
 */

/** Rueda estática del fondo (soporte): centro y radio del canto, px del lienzo. */
export const BONUS_WHEEL = { x: 510, y: 538, r: 170 } as const;
/** Borde superior del mostrador en el fondo (px del lienzo). */
export const BONUS_COUNTER_Y = 765;

/** Poses del feriante (lienzo común 440×380, pies abajo, cabeza centrada en x = 0,5). */
export const FERIANTE = { w: 440, h: 380, poses: 8 } as const;
/**
 * Poses clave (no es una secuencia lineal): reposo, mira a un lado, invita con la mano,
 * señala, celebra, se burla y abre las manos (despedida / vuelta al reposo).
 */
export const FERIANTE_POSE = {
  rest: 1,
  restAlt: 2,
  look: 3,
  invite: 4,
  point: 5,
  celebrate: 6,
  mock: 7,
  open: 8,
} as const;
export type FeriantePose = keyof typeof FERIANTE_POSE;

/** Cabezas de feria: el elenco previsto con el arte de la referencia nueva. */
export type HeadId = 'policia' | 'oficinista' | 'banquero' | 'sanitario' | 'payaso';
export const HEAD_IDS: readonly HeadId[] = ['policia', 'oficinista', 'banquero', 'sanitario', 'payaso'];

export interface HeadFrame {
  /** Tamaño del recorte (px). */
  w: number;
  h: number;
  label: string;
  /** Diana de la frente: centro y radio de impacto (fracción del ancho). */
  forehead: { x: number; y: number; r: number };
  /** Accesorio (gorra, sombrero, gorro): rectángulo; null si no lleva. */
  accessory: { x: number; y: number; w: number; h: number } | null;
  /** Resto de la cabeza: elipse (centro y semiejes, fracciones de ancho / alto). */
  head: { x: number; y: number; rx: number; ry: number };
}

/**
 * Cajas medidas sobre los recortes. La diana se localiza en la herramienta (mancha roja de
 * la frente); su radio de impacto es algo mayor que el dibujo para que se pueda acertar con
 * el dedo, pero sigue siendo la zona más pequeña.
 */
export const HEAD_FRAMES: Record<HeadId, HeadFrame> = {
  policia: {
    w: 206, h: 300, label: 'Policía',
    forehead: { x: 0.519, y: 0.301, r: 0.075 },
    accessory: { x: 0.02, y: 0.0, w: 0.96, h: 0.265 },
    head: { x: 0.5, y: 0.46, rx: 0.36, ry: 0.27 },
  },
  oficinista: {
    w: 186, h: 300, label: 'Oficinista',
    forehead: { x: 0.485, y: 0.166, r: 0.08 },
    accessory: null,
    head: { x: 0.5, y: 0.37, rx: 0.4, ry: 0.3 },
  },
  banquero: {
    w: 218, h: 300, label: 'Banquero',
    forehead: { x: 0.487, y: 0.132, r: 0.072 },
    accessory: null,
    head: { x: 0.5, y: 0.36, rx: 0.4, ry: 0.32 },
  },
  sanitario: {
    w: 247, h: 300, label: 'Sanitario',
    forehead: { x: 0.395, y: 0.134, r: 0.066 },
    accessory: { x: 0.12, y: 0.0, w: 0.66, h: 0.105 },
    head: { x: 0.42, y: 0.37, rx: 0.3, ry: 0.27 },
  },
  payaso: {
    w: 244, h: 300, label: 'Payaso',
    forehead: { x: 0.613, y: 0.129, r: 0.066 },
    accessory: { x: 0.06, y: 0.0, w: 0.9, h: 0.105 },
    head: { x: 0.56, y: 0.38, rx: 0.32, ry: 0.27 },
  },
};
