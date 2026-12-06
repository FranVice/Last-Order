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
 * Siguiente empleado que sale por un pasillo lateral, o null si ya hay bastantes a la vez.
 * Alterna operario/empleada y pasillo izquierdo/derecho.
 */
export function nextStaff(summoned: number, aliveStaff: number, max: number, aisleLane: number): { kind: StaffKind; lane: number } | null {
  if (aliveStaff >= max) return null;
  return { kind: summoned % 2 === 0 ? 'worker' : 'clerk', lane: (summoned % 2 === 0 ? -1 : 1) * aisleLane };
}
