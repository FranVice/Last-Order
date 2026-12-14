/**
 * 0.16 · Aspectos propios de los infectados de cada misión opcional.
 *
 * Un aspecto NO es un enemigo nuevo: reutiliza la IA, las estadísticas, los tiempos de
 * animación y las monedas de su tipo base (caminante, corredor, coloso, lanzador, lobo,
 * cuervo) y solo cambia las poses. Así el equilibrio de la ruta no se toca y una partida
 * guardada no ve tipos que no conoce. Las poses salen de tools/v16_prepare_misiones.py
 * (SKIN_FRAMES) y se cargan como `sk_<aspecto>-<pose>`.
 */
import type { InfectedKind } from '../../config.ts';
import { SKIN_FRAMES, type SkinId } from './skinFrames.ts';

export type { SkinId };

/** Tipo base de cada aspecto (el que manda en comportamiento). */
export const SKIN_BASE: Record<SkinId, InfectedKind> = {
  amb_paciente: 'walker',
  amb_paramedico: 'runner',
  amb_conductor: 'brute',
  bk_soldado: 'walker',
  bk_corredor: 'runner',
  bk_sargento: 'brute',
  bk_lobo: 'wolf',
  cs_granjero: 'walker',
  cs_granjera: 'runner',
  cs_abuelo: 'brute',
  cs_perro: 'wolf',
  fm_farmaceutico: 'walker',
  fm_saqueador: 'runner',
  fm_cliente: 'thrower',
  fm_vigilante: 'brute',
};

/** Nombre en pantalla (avisos y diario). */
export const SKIN_NAMES: Record<SkinId, string> = {
  amb_paciente: 'paciente',
  amb_paramedico: 'paramédico',
  amb_conductor: 'el conductor',
  bk_soldado: 'soldado',
  bk_corredor: 'soldado sin casco',
  bk_sargento: 'el sargento',
  bk_lobo: 'lobo',
  cs_granjero: 'granjero',
  cs_granjera: 'granjera',
  cs_abuelo: 'el abuelo',
  cs_perro: 'perro de granja',
  fm_farmaceutico: 'farmacéutico',
  fm_saqueador: 'saqueador',
  fm_cliente: 'clienta',
  fm_vigilante: 'el vigilante',
};

/** Aspectos por tipo base en una escena (lo que no se nombra usa el aspecto común). */
export type SkinSet = Partial<Record<InfectedKind, SkinId>>;

/** Murciélago de conducto: sustituye al cuervo (misma IA de ave) en el búnker. */
export const BAT_TEXTURE = 'm16-murcielago';

export const SKIN_IDS = Object.keys(SKIN_FRAMES) as SkinId[];

export function skinKey(skin: SkinId, pose: string): string {
  return `sk_${skin}-${pose}`;
}

/** ¿El aspecto sirve para este tipo? (un aspecto de coloso no se pone a un corredor). */
export function skinFits(skin: SkinId, kind: InfectedKind): boolean {
  return SKIN_BASE[skin] === kind;
}

export function isSkin(id: unknown): id is SkinId {
  return typeof id === 'string' && id in SKIN_FRAMES;
}

/** Nombre de jefe (mayúscula inicial): «El sargento». */
export function bossName(skin: SkinId): string {
  const n = SKIN_NAMES[skin];
  return n.charAt(0).toUpperCase() + n.slice(1);
}
