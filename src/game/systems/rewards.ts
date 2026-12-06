/**
 * Globos de suministro, sin dependencias de motor.
 *
 * Cada globo trae una recompensa concreta y reconocible (color y rótulo):
 * - amarillo «+ CARGADOR»: la pistola pasa de 15 a 20 balas por cargador;
 * - rojo «EXPLOSIVA»: los disparos de pistola estallan y alcanzan a los cercanos;
 * - azul «SUMINISTROS»: botiquín y munición.
 * Un globo solo puede cobrarse una vez; si toca el suelo, vuelve a ofrecerse
 * al empezar la siguiente oleada (las mejoras no se pierden para siempre).
 */
import { GAME_CONFIG } from '../config.ts';
import type { RewardId } from '../mission.ts';

export type Reward = RewardId;

const B = GAME_CONFIG.balloon;

export interface RewardTrack {
  /** Globo en el aire (o null): edad en ms y si ya se ha cobrado. */
  balloon: { reward: Reward; age: number; claimed: boolean } | null;
  claimed: Reward[];
  lost: Reward[];
  /** Mejoras pendientes de ofrecer de nuevo (se dejaron caer). */
  retry: Reward[];
}

export function createRewardTrack(claimed: Reward[] = []): RewardTrack {
  return { balloon: null, claimed: [...claimed], lost: [], retry: [] };
}

/** Lanza el globo si no se ha cobrado ya y no hay otro en el aire. */
export function offer(t: RewardTrack, reward: Reward): boolean {
  if (t.balloon || t.claimed.includes(reward)) return false;
  t.balloon = { reward, age: 0, claimed: false };
  t.retry = t.retry.filter((r) => r !== reward);
  return true;
}

/** Siguiente mejora pendiente de volver a ofrecer (perdida antes). */
export function pendingRetry(t: RewardTrack): Reward | null {
  return t.retry.find((r) => !t.claimed.includes(r)) ?? null;
}

/** Avanza la caída. Devuelve el globo si acaba de tocar el suelo (perdido). */
export function stepBalloon(t: RewardTrack, ms: number): Reward | null {
  const b = t.balloon;
  if (!b) return null;
  b.age = Math.min(B.fallMs, b.age + ms);
  if (b.age < B.fallMs) return null;
  t.balloon = null;
  t.lost.push(b.reward);
  if (b.reward !== 'supply') t.retry.push(b.reward);
  return b.reward;
}

/** Cobra el globo una sola vez. */
export function claim(t: RewardTrack): Reward | null {
  const b = t.balloon;
  if (!b || b.claimed || t.claimed.includes(b.reward)) return null;
  b.claimed = true;
  t.balloon = null;
  t.claimed.push(b.reward);
  return b.reward;
}

/** Progreso de la caída 0..1 con un inicio y un final suaves. */
export function fallProgress(ageMs: number): number {
  const k = Math.min(1, Math.max(0, ageMs / B.fallMs));
  // Desciende algo más rápido al principio y frena al acercarse al suelo.
  return 1 - Math.pow(1 - k, 1.35);
}
