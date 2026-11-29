/**
 * Plan de oleadas: cuántos infectados, de qué tipo, con qué cadencia y
 * velocidad. Determinista con una semilla para poder probarlo.
 */
import { GAME_CONFIG, type InfectedKind } from '../config.ts';

const W = GAME_CONFIG.waves;

export interface SpawnOrder {
  kind: InfectedKind;
  /** Carril de aparición en −1..1. */
  lane: number;
  /** Retardo desde la aparición anterior (ms). */
  delayMs: number;
}

export interface WavePlan {
  wave: number;
  speedMultiplier: number;
  spawns: SpawnOrder[];
}

/** Generador pseudoaleatorio pequeño (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function waveCount(wave: number): number {
  return W.baseCount + W.countPerWave * (wave - 1);
}

export function spawnInterval(wave: number): number {
  return Math.max(W.minIntervalMs, W.startIntervalMs * Math.pow(W.intervalDecay, wave - 1));
}

export function speedMultiplier(wave: number): number {
  return 1 + Math.min(W.maxSpeedBonus, W.speedPerWave * (wave - 1));
}

/**
 * Proporción de cada tipo según la oleada. La 1 solo trae caminantes; la 2
 * presenta a la corredora, la 3 al lanzador (obliga a cubrirse) y la 4 al bruto.
 */
export function kindShares(wave: number): Record<InfectedKind, number> {
  const runner = wave < 2 ? 0 : Math.min(0.32, 0.12 * (wave - 1));
  const thrower = wave < 3 ? 0 : Math.min(0.18, 0.07 * (wave - 2));
  const brute = wave < 4 ? 0 : Math.min(0.2, 0.08 * (wave - 3));
  return { walker: 1 - runner - thrower - brute, runner, thrower, brute, spitter: 0, crow: 0, elder: 0, leaper: 0, sleeper: 0, boss: 0 };
}

export function planWave(wave: number, seed = wave * 7919): WavePlan {
  const rng = makeRng(seed);
  const shares = kindShares(wave);
  const count = waveCount(wave);
  const interval = spawnInterval(wave);
  const spread = GAME_CONFIG.spawn.laneSpread;
  const spawns: SpawnOrder[] = [];

  // Se garantiza al menos un tipo nuevo cuando aparece por primera vez.
  const forced: InfectedKind[] = [];
  if (wave === 2) forced.push('runner');
  if (wave === 3) forced.push('thrower');
  if (wave === 4) forced.push('brute');

  let lastLane = 0;
  for (let i = 0; i < count; i++) {
    let kind: InfectedKind;
    const f = i >= 2 ? forced.shift() : undefined;
    if (f) kind = f;
    else {
      const r = rng();
      let acc = 0;
      kind = 'walker';
      for (const k of ['brute', 'thrower', 'runner'] as const) {
        acc += shares[k];
        if (r < acc) {
          kind = k;
          break;
        }
      }
    }
    // Carriles alternos para que no se tapen unos a otros.
    let lane = (rng() * 2 - 1) * spread;
    if (Math.abs(lane - lastLane) < 0.35) lane = lane > 0 ? lane - 0.6 : lane + 0.6;
    lane = Math.max(-spread, Math.min(spread, lane));
    lastLane = lane;
    const jitter = 0.75 + rng() * 0.5;
    spawns.push({ kind, lane, delayMs: i === 0 ? 600 : Math.round(interval * jitter) });
  }
  return { wave, speedMultiplier: speedMultiplier(wave), spawns };
}
