/**
 * El Encargado (0.10): ciclo del jefe del almacén y reglas de refuerzos. Sin
 * dependencias de motor (se prueba aislado).
 *
 * Ciclo: presentación → oculto → asomarse → incorporarse → preparar (aviso) → soltar
 * (la herramienta sale una vez) → completar el gesto → agacharse → oculto…
 */
export type ForemanPhase = 'intro' | 'hidden' | 'peek' | 'rise' | 'prep' | 'release' | 'follow' | 'crouch';

const NEXT: Record<ForemanPhase, ForemanPhase> = {
  intro: 'crouch',
  crouch: 'hidden',
  hidden: 'peek',
  peek: 'rise',
  rise: 'prep',
  prep: 'release',
  release: 'follow',
  follow: 'crouch',
};

export function foremanNext(phase: ForemanPhase): ForemanPhase {
  return NEXT[phase];
}

/** Fases en las que se le puede dañar (todas menos oculto tras el cajón). */
export function foremanExposed(phase: ForemanPhase): boolean {
  return phase !== 'hidden';
}

export type StaffKind = 'worker' | 'clerk';

/**
 * 0.11.1 · Tamaño de la tanda de empleados según el tiempo activo del encuentro (ms desde que
 * empieza el combate, congelado con la pausa): 1 antes del primer umbral, 2 antes del segundo,
 * 3 después. El tamaño se decide al emitir la tanda: si un umbral vence con el jefe a la vista,
 * se aplica en la siguiente.
 */
export function staffBatchSize(activeMs: number, thresholdsMs: readonly [number, number]): 1 | 2 | 3 {
  if (activeMs < thresholdsMs[0]) return 1;
  if (activeMs < thresholdsMs[1]) return 2;
  return 3;
}

/**
 * Reparto de una tanda por los accesos laterales: alterna operario/empleada y lados; el tercero
 * entra por el pasillo interior del lado con el que empezó la tanda. Si la tanda completa no cabe
 * bajo el máximo a la vez, null (se retrasa al siguiente momento válido, nunca se parte).
 */
export function planStaffBatch(
  summoned: number,
  size: number,
  aliveStaff: number,
  max: number,
  aisleLane: number,
  innerLane: number,
): { kind: StaffKind; lane: number }[] | null {
  if (aliveStaff + size > max) return null;
  const side = summoned % 2 === 0 ? -1 : 1;
  const lanes = [side * aisleLane, -side * aisleLane, side * innerLane];
  return Array.from({ length: size }, (_, i) => ({
    kind: (summoned + i) % 2 === 0 ? 'worker' : 'clerk',
    lane: lanes[i],
  }));
}
