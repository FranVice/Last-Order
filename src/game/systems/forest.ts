/**
 * 0.11 · camino forestal: reglas del cazador (fallo deliberado) y del oso (ciclo y daño).
 * Sin dependencias de motor (se prueban aislados).
 */

// ---------- Cazador ----------

/**
 * Cuenta de disparos de un cazador. En cada bloque de `block` disparos, exactamente uno
 * (elegido al azar al empezar el bloque) es un fallo deliberado: ese proyectil no puede
 * dañar. La cuenta es por instancia: un cazador nuevo (o un reintento) empieza de cero.
 */
export interface MissPlan {
  fired: number;
  missAt: number;
  misses: number;
}

export function createMissPlan(block = 3, rand: () => number = Math.random): MissPlan {
  return { fired: 0, missAt: Math.floor(rand() * block) % block, misses: 0 };
}

/** ¿El disparo que va a salir es el fallo del bloque? Avanza la cuenta. */
export function nextShotMisses(p: MissPlan, block = 3, rand: () => number = Math.random): boolean {
  const i = p.fired % block;
  if (i === 0 && p.fired > 0) p.missAt = Math.floor(rand() * block) % block;
  const miss = i === p.missAt;
  p.fired += 1;
  if (miss) p.misses += 1;
  return miss;
}

// ---------- Oso ----------

/**
 * Ciclo del oso: presentación → aproximación → pata alzada (aviso) → zarpazo (contacto,
 * daño una vez) → apoyo (recuperación) → retirada → giro → aproximación… La vida no se
 * recupera entre retiradas.
 */
export type BearPhase = 'intro' | 'approach' | 'raise' | 'swipe' | 'support' | 'retreat' | 'turn';

const NEXT: Record<BearPhase, BearPhase> = {
  intro: 'approach',
  approach: 'raise',
  raise: 'swipe',
  swipe: 'support',
  support: 'retreat',
  retreat: 'turn',
  turn: 'approach',
};

export function bearNext(phase: BearPhase): BearPhase {
  return NEXT[phase];
}

/**
 * 0.13 · tras el apoyo de un zarpazo: si aún le quedan zarpazos en este acercamiento vuelve
 * a alzar la pata (nuevo aviso completo, golpe independiente); si no, se retira.
 */
export function bearAfterSupport(visitSwipes: number, perVisit: number): BearPhase {
  return visitSwipes < perVisit ? 'raise' : 'retreat';
}

/**
 * Daño de un zarpazo conectado: una fracción fija de la vida máxima del jugador (por
 * defecto la mitad: dos zarpazos matan desde vida completa sin curación). No depende de
 * la dificultad. Cubierto, 0 (la cobertura lo detiene).
 */
export function bearSwipeDamage(playerMaxHp: number, covered: boolean, fraction = 0.5): number {
  return covered ? 0 : playerMaxHp * fraction;
}

/** Daño que recibe el oso: la escopeta y la cabeza, reducidos. */
export function bearDamageTaken(damage: number, head: boolean, shotgun: boolean, k: { headFactor: number; shotgunFactor: number }): number {
  let d = damage;
  if (head) d *= k.headFactor;
  if (shotgun) d *= k.shotgunFactor;
  return d;
}

/**
 * Impactos necesarios para abatirlo con un arma (estimación para calibrar la vida):
 * `perShot` = daño medio por disparo contando cuerpo y cabeza.
 */
export function shotsToKill(hp: number, perShot: number): number {
  return Math.ceil(hp / perShot);
}
