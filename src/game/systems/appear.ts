/**
 * Aparición de los infectados (0.9.1). Antes entraban al 55 % de opacidad y solo llegaban
 * al 100 % al acercarse: durante casi todo el avance parecían fantasmas. Ahora salen de la
 * niebla ya casi opacos y se completan en un momento, mientras caminan; la lejanía la da el
 * tinte de niebla. Sin dependencias de motor (se prueba aislada).
 */

/** Opacidad al aparecer. */
export const APPEAR_FROM = 0.8;
/** Duración del fundido hasta el 100 % (ms). */
export const APPEAR_MS = 450;
/** Fundido residual a la máxima distancia (la niebla de color hace el resto). */
export const FAR_FADE = 0.08;

/** Opacidad según el tiempo desde la aparición (ms) y la lejanía (0 cerca … 1 al fondo). */
export function appearAlpha(msSinceSpawn: number, far: number): number {
  const k = Math.min(1, Math.max(0, msSinceSpawn / APPEAR_MS));
  const eased = 1 - (1 - k) * (1 - k);
  const f = Math.min(1, Math.max(0, far));
  return (APPEAR_FROM + (1 - APPEAR_FROM) * eased) * (1 - FAR_FADE * f);
}
