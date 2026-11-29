/**
 * Globos de suministro del patio, sin dependencias de motor.
 *
 * - Cada umbral de puntos (conseguidos dentro del patio) crea un globo.
 * - Mientras la metralleta no esté desbloqueada, el globo es siempre la
 *   metralleta: si se deja caer, el siguiente hito la ofrece de nuevo.
 * - Después alterna potencia y munición (la potencia tiene un máximo).
 * - Un globo solo puede cobrarse una vez (`claim` devuelve null la segunda).
 */
import { GAME_CONFIG } from '../config.ts';

export type Reward = 'smg' | 'damage' | 'ammo';

const PC = GAME_CONFIG.patio;

export interface RewardTrack {
  /** Índice del próximo umbral. */
  index: number;
  last: Reward | null;
  /** Globo en el aire (o null): edad en ms y si ya se ha cobrado. */
  balloon: { reward: Reward; age: number; claimed: boolean } | null;
  claimed: Reward[];
  lost: Reward[];
}

export function createRewardTrack(): RewardTrack {
  return { index: 0, last: null, balloon: null, claimed: [], lost: [] };
}

/** Próximo umbral de puntos, o null si ya no quedan. */
export function nextThreshold(t: RewardTrack): number | null {
  return PC.rewardScores[t.index] ?? null;
}

export function chooseReward(t: RewardTrack, smgUnlocked: boolean, powerLevel: number): Reward {
  if (!smgUnlocked) return 'smg';
  if (powerLevel >= GAME_CONFIG.power.maxLevel) return 'ammo';
  return t.last === 'damage' ? 'ammo' : 'damage';
}

/** Si toca, crea el globo y avanza al siguiente umbral. Devuelve el globo nuevo. */
export function maybeSpawn(t: RewardTrack, score: number, smgUnlocked: boolean, powerLevel: number): Reward | null {
  if (t.balloon) return null;
  const need = nextThreshold(t);
  if (need === null || score < need) return null;
  const reward = chooseReward(t, smgUnlocked, powerLevel);
  t.balloon = { reward, age: 0, claimed: false };
  t.index += 1;
  return reward;
}

/** Avanza la caída. Devuelve el globo si acaba de tocar el suelo (perdido). */
export function stepBalloon(t: RewardTrack, ms: number): Reward | null {
  const b = t.balloon;
  if (!b) return null;
  b.age = Math.min(PC.balloonMs, b.age + ms);
  if (b.age < PC.balloonMs) return null;
  t.balloon = null;
  t.lost.push(b.reward);
  return b.reward;
}

/** Cobra el globo una sola vez. */
export function claim(t: RewardTrack): Reward | null {
  const b = t.balloon;
  if (!b || b.claimed) return null;
  b.claimed = true;
  t.balloon = null;
  t.last = b.reward;
  t.claimed.push(b.reward);
  return b.reward;
}

/** Progreso de la caída 0..1 con un inicio y un final suaves. */
export function fallProgress(ageMs: number): number {
  const k = Math.min(1, Math.max(0, ageMs / PC.balloonMs));
  // Desciende algo más rápido al principio y frena al acercarse al suelo.
  return 1 - Math.pow(1 - k, 1.35);
}
